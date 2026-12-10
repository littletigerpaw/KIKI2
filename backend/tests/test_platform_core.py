"""Platform core: accounts, businesses, modules, sites, publishing, and above all
that businesses can never see each other's data."""

import uuid

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import select, text
from sqlalchemy.exc import DBAPIError

from app.config import Settings
from app.db import SessionLocal, use_tenant
from app.models import Business, Site
from tests.conftest import auth

MAYA = auth("maya@boutique.com")
LEO = auth("leo@luna-restaurant.com")


def create(client: TestClient, headers: dict, name: str, slug: str, industry: str) -> dict:
    response = client.post("/businesses", json={"name": name, "slug": slug, "industry": industry}, headers=headers)
    assert response.status_code == 201, response.text
    return response.json()


# ---------- Basics ----------

def test_health(client: TestClient) -> None:
    assert client.get("/health").json() == {"status": "ok"}


def test_sign_in_is_required(client: TestClient) -> None:
    assert client.get("/me").status_code == 401
    assert client.get("/me", headers={"Authorization": "Bearer dev:not-an-email"}).status_code == 401


def test_dev_sign_in_is_refused_in_production() -> None:
    with pytest.raises(ValueError, match="not allowed"):
        Settings(app_env="production", auth_mode="dev")


# ---------- Creating a business ----------

def test_new_business_gets_owner_modules_address_and_site(client: TestClient) -> None:
    shop = create(client, MAYA, "Maya's Boutique", "mayas-boutique", "beauty")

    assert shop["role"] == "owner"
    assert {m["module"] for m in shop["modules"] if m["enabled"]} == {"products", "bookings", "gift_cards", "reviews", "waivers", "reminders", "loyalty"}
    assert shop["domains"] == [
        {"hostname": "mayas-boutique.kiki.localhost", "kind": "subdomain", "verified": True, "is_primary": True}
    ]
    sites = client.get(f"/businesses/{shop['id']}/sites", headers=MAYA).json()
    assert len(sites) == 1 and sites[0]["design"]["version"] == 1

    me = client.get("/me", headers=MAYA).json()
    assert [(b["name"], b["role"], b["address"]) for b in me["businesses"]] == [
        ("Maya's Boutique", "owner", "mayas-boutique.kiki.localhost")
    ]


def test_each_industry_starts_with_the_right_modules(client: TestClient) -> None:
    restaurant = create(client, LEO, "Osteria Luna", "osteria-luna", "restaurant")
    agency = create(client, LEO, "Harbor Homes", "harbor-homes", "real_estate")
    on = lambda b: {m["module"] for m in b["modules"] if m["enabled"]}  # noqa: E731
    assert on(restaurant) == {"menu", "reservations", "gift_cards", "reviews", "reminders", "loyalty"}
    assert on(agency) == {"listings"}  # real estate doesn't sell gift cards


def test_addresses_must_be_unique_and_not_reserved(client: TestClient) -> None:
    create(client, MAYA, "Maya's Boutique", "mayas-boutique", "retail")
    taken = client.post("/businesses", json={"name": "Copycat", "slug": "mayas-boutique", "industry": "retail"}, headers=LEO)
    assert taken.status_code == 409
    reserved = client.post("/businesses", json={"name": "Sneaky", "slug": "admin", "industry": "retail"}, headers=LEO)
    assert reserved.status_code == 422
    bad = client.post("/businesses", json={"name": "Bad", "slug": "Has Spaces!", "industry": "retail"}, headers=LEO)
    assert bad.status_code == 422


def test_owner_can_switch_modules(client: TestClient) -> None:
    shop = create(client, MAYA, "Maya's Boutique", "mayas-boutique", "retail")
    modules = client.put(f"/businesses/{shop['id']}/modules", json={"enabled": ["products", "events"]}, headers=MAYA).json()
    assert {m["module"] for m in modules if m["enabled"]} == {"products", "events"}


# ---------- Tenant isolation through the API ----------

def test_other_users_cannot_see_or_change_a_business(client: TestClient) -> None:
    shop = create(client, MAYA, "Maya's Boutique", "mayas-boutique", "retail")
    sid = client.get(f"/businesses/{shop['id']}/sites", headers=MAYA).json()[0]["id"]

    # Leo is not a member: everything looks like it doesn't exist (404), so nothing leaks.
    assert client.get(f"/businesses/{shop['id']}", headers=LEO).status_code == 404
    assert client.get(f"/businesses/{shop['id']}/sites", headers=LEO).status_code == 404
    assert client.get(f"/businesses/{shop['id']}/sites/{sid}", headers=LEO).status_code == 404
    assert client.put(f"/businesses/{shop['id']}/modules", json={"enabled": []}, headers=LEO).status_code == 404
    assert client.post(f"/businesses/{shop['id']}/sites/{sid}/publish", headers=LEO).status_code == 404
    assert client.get("/me", headers=LEO).json()["businesses"] == []


def test_a_site_id_from_another_business_is_not_found(client: TestClient) -> None:
    shop = create(client, MAYA, "Maya's Boutique", "mayas-boutique", "retail")
    luna = create(client, LEO, "Osteria Luna", "osteria-luna", "restaurant")
    maya_site = client.get(f"/businesses/{shop['id']}/sites", headers=MAYA).json()[0]["id"]
    # Leo uses HIS business id but MAYA's site id: still not found.
    assert client.get(f"/businesses/{luna['id']}/sites/{maya_site}", headers=LEO).status_code == 404


# ---------- Tenant isolation inside the database (row-level security) ----------

def test_database_only_returns_the_current_business(client: TestClient) -> None:
    shop = create(client, MAYA, "Maya's Boutique", "mayas-boutique", "retail")
    luna = create(client, LEO, "Osteria Luna", "osteria-luna", "restaurant")

    with SessionLocal() as session:
        # No business chosen: the database returns no sites at all, even with no WHERE clause.
        assert session.scalars(select(Site)).all() == []

    with SessionLocal() as session:
        use_tenant(session, business_id=uuid.UUID(shop["id"]))
        sites = session.scalars(select(Site)).all()  # deliberately no business filter
        assert {str(s.business_id) for s in sites} == {shop["id"]}
        assert session.get(Business, uuid.UUID(luna["id"])) is None


def test_database_refuses_writing_into_another_business(client: TestClient) -> None:
    shop = create(client, MAYA, "Maya's Boutique", "mayas-boutique", "retail")
    luna = create(client, LEO, "Osteria Luna", "osteria-luna", "restaurant")

    with SessionLocal() as session:
        use_tenant(session, business_id=uuid.UUID(shop["id"]))
        session.add(Site(business_id=uuid.UUID(luna["id"]), name="Sneaky", design={"version": 1}))
        with pytest.raises(DBAPIError, match="row-level security"):
            session.commit()


def test_app_role_cannot_bypass_row_level_security() -> None:
    with SessionLocal() as session:
        role = session.execute(text("SELECT rolsuper, rolbypassrls FROM pg_roles WHERE rolname = current_user")).one()
        assert tuple(role) == (False, False)


# ---------- Sites and publishing ----------

def test_publishing_makes_the_site_public_at_its_address(client: TestClient) -> None:
    shop = create(client, MAYA, "Maya's Boutique", "mayas-boutique", "retail")
    site = client.get(f"/businesses/{shop['id']}/sites", headers=MAYA).json()[0]
    host = "mayas-boutique.kiki.localhost"

    assert client.get("/public/site", params={"host": host}).status_code == 404  # not published yet

    design = site["design"] | {"name": "Maya's Boutique — Spring"}
    assert client.put(f"/businesses/{shop['id']}/sites/{site['id']}/design", json={"design": design}, headers=MAYA).status_code == 200
    assert client.post(f"/businesses/{shop['id']}/sites/{site['id']}/publish", headers=MAYA).status_code == 200

    public = client.get("/public/site", params={"host": "MAYAS-BOUTIQUE.kiki.localhost:3000"})
    assert public.status_code == 200
    assert public.json()["business_name"] == "Maya's Boutique"
    assert public.json()["design"]["name"] == "Maya's Boutique — Spring"
    assert client.get("/public/site", params={"host": "nobody.kiki.localhost"}).status_code == 404


def test_broken_or_huge_designs_are_rejected(client: TestClient) -> None:
    shop = create(client, MAYA, "Maya's Boutique", "mayas-boutique", "retail")
    site = client.get(f"/businesses/{shop['id']}/sites", headers=MAYA).json()[0]
    url = f"/businesses/{shop['id']}/sites/{site['id']}/design"

    assert client.put(url, json={"design": {"hello": "world"}}, headers=MAYA).status_code == 422
    broken = site["design"] | {"pages": [{"id": "p", "rootId": "missing"}]}
    assert client.put(url, json={"design": broken}, headers=MAYA).status_code == 422
    huge = site["design"] | {"padding": "x" * 2_100_000}
    assert client.put(url, json={"design": huge}, headers=MAYA).status_code == 413


def test_user_can_set_their_name(client: TestClient) -> None:
    assert client.get("/me", headers=auth("ana@example.com")).json()["display_name"] is None
    res = client.patch("/me", json={"display_name": "  Ana Lopez "}, headers=auth("ana@example.com"))
    assert res.status_code == 200
    assert res.json()["display_name"] == "Ana Lopez"
    assert client.get("/me", headers=auth("ana@example.com")).json()["display_name"] == "Ana Lopez"
    assert client.patch("/me", json={"display_name": ""}, headers=auth("ana@example.com")).status_code == 422
    assert client.patch("/me", json={"display_name": "X"}).status_code == 401
