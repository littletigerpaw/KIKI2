"""Teams (who works at a business) and customers (who shops there): who can do what,
and that a store's customers stay with that store."""

from fastapi.testclient import TestClient
from sqlalchemy import select

from app.db import SessionLocal, use_tenant
from app.models import Customer
from tests.conftest import auth

OWNER = auth("maya@boutique.com")
ADMIN_EMAIL, STAFF_EMAIL = "ana@boutique.com", "sam@boutique.com"
ADMIN, STAFF = auth(ADMIN_EMAIL), auth(STAFF_EMAIL)
OUTSIDER = auth("leo@luna-restaurant.com")


def shopper(email: str) -> dict[str, str]:
    return {"Authorization": f"Bearer dev-customer:{email}"}


def make_business(client: TestClient, headers: dict, slug: str) -> str:
    res = client.post("/businesses", json={"name": slug.title(), "slug": slug, "industry": "retail"}, headers=headers)
    assert res.status_code == 201, res.text
    return res.json()["id"]


def add(client: TestClient, bid: str, by: dict, email: str, role: str):
    return client.post(f"/businesses/{bid}/members", json={"email": email, "role": role}, headers=by)


# ---------- Team ----------

def test_owner_builds_a_team_and_members_see_the_business(client: TestClient) -> None:
    bid = make_business(client, OWNER, "mayas")
    assert add(client, bid, OWNER, ADMIN_EMAIL, "admin").status_code == 201
    assert add(client, bid, OWNER, "SAM@boutique.com", "staff").json()["email"] == STAFF_EMAIL
    assert add(client, bid, OWNER, STAFF_EMAIL, "staff").status_code == 409  # already on the team

    # The new people see the business when they sign in, with their role.
    assert [(b["id"], b["role"]) for b in client.get("/me", headers=STAFF).json()["businesses"]] == [(bid, "staff")]
    team = client.get(f"/businesses/{bid}/members", headers=STAFF).json()
    assert [m["role"] for m in team] == ["owner", "admin", "staff"]


def test_team_roles_limit_what_people_can_do(client: TestClient) -> None:
    bid = make_business(client, OWNER, "mayas")
    add(client, bid, OWNER, ADMIN_EMAIL, "admin")
    staff_id = add(client, bid, OWNER, STAFF_EMAIL, "staff").json()["user_id"]
    owner_id = client.get("/me", headers=OWNER).json()["id"]
    admin_id = client.get("/me", headers=ADMIN).json()["id"]

    assert add(client, bid, STAFF, "x@boutique.com", "staff").status_code == 403  # staff can't add anyone
    assert add(client, bid, ADMIN, "x@boutique.com", "admin").status_code == 403  # admins can't add admins
    assert add(client, bid, ADMIN, "x@boutique.com", "staff").status_code == 201
    assert add(client, bid, OWNER, "y@boutique.com", "owner").status_code == 422  # nobody can add an owner

    # Only the owner changes roles; the owner can't be changed or removed.
    assert client.patch(f"/businesses/{bid}/members/{staff_id}", json={"role": "admin"}, headers=ADMIN).status_code == 403
    assert client.patch(f"/businesses/{bid}/members/{owner_id}", json={"role": "staff"}, headers=OWNER).status_code == 403
    assert client.delete(f"/businesses/{bid}/members/{owner_id}", headers=ADMIN).status_code == 403
    assert client.delete(f"/businesses/{bid}/members/{admin_id}", headers=ADMIN).status_code == 403

    assert client.patch(f"/businesses/{bid}/members/{staff_id}", json={"role": "admin"}, headers=OWNER).json()["role"] == "admin"
    assert client.delete(f"/businesses/{bid}/members/{staff_id}", headers=OWNER).status_code == 204
    assert client.get("/me", headers=STAFF).json()["businesses"] == []


def test_outsiders_cannot_see_or_join_a_team(client: TestClient) -> None:
    bid = make_business(client, OWNER, "mayas")
    assert client.get(f"/businesses/{bid}/members", headers=OUTSIDER).status_code == 404
    assert add(client, bid, OUTSIDER, "leo@luna-restaurant.com", "admin").status_code == 404


# ---------- Customers ----------

def test_customers_create_an_account_at_one_store(client: TestClient) -> None:
    bid = make_business(client, OWNER, "mayas")
    host = {"host": "mayas.kiki.localhost:3000"}

    # Store info works before the site is published (for its sign-in pages).
    info = client.get("/public/business", params=host).json()
    assert (info["id"], info["name"]) == (bid, "Mayas")

    assert client.get("/shop/account", params=host, headers=shopper("kim@mail.com")).status_code == 404
    res = client.post("/shop/account", params=host, json={"display_name": "Kim"}, headers=shopper("Kim@Mail.com"))
    assert res.status_code == 201
    assert res.json()["email"] == "kim@mail.com"
    assert client.post("/shop/account", params=host, json={"display_name": "Kim"}, headers=shopper("kim@mail.com")).status_code == 409
    assert client.get("/shop/account", params=host, headers=shopper("kim@mail.com")).json()["display_name"] == "Kim"

    # The team sees its customers; outsiders don't.
    assert [c["email"] for c in client.get(f"/businesses/{bid}/customers", headers=OWNER).json()] == ["kim@mail.com"]
    assert client.get(f"/businesses/{bid}/customers", headers=OUTSIDER).status_code == 404


def test_a_customer_account_belongs_to_one_store_only(client: TestClient) -> None:
    mayas = make_business(client, OWNER, "mayas")
    luna = make_business(client, OUTSIDER, "luna")
    client.post("/shop/account", params={"host": "mayas.kiki.localhost"}, json={"display_name": "Kim"}, headers=shopper("kim@mail.com"))

    # Same email at another store: no account there until Kim creates one, and it's a separate account.
    assert client.get("/shop/account", params={"host": "luna.kiki.localhost"}, headers=shopper("kim@mail.com")).status_code == 404
    assert client.get(f"/businesses/{luna}/customers", headers=OUTSIDER).json() == []
    client.post("/shop/account", params={"host": "luna.kiki.localhost"}, json={"display_name": "Kimberly"}, headers=shopper("kim@mail.com"))
    assert client.get(f"/businesses/{mayas}/customers", headers=OWNER).json()[0]["display_name"] == "Kim"

    # And the database itself only shows the current store's customers.
    with SessionLocal() as session:
        use_tenant(session, business_id=mayas)
        assert [c.display_name for c in session.scalars(select(Customer))] == ["Kim"]


def test_customer_and_team_sign_ins_are_not_interchangeable(client: TestClient) -> None:
    bid = make_business(client, OWNER, "mayas")
    host = {"host": "mayas.kiki.localhost"}
    # A customer token can't open the dashboard, even for the owner's own email.
    assert client.get("/me", headers=shopper("maya@boutique.com")).status_code == 401
    assert client.get(f"/businesses/{bid}", headers=shopper("maya@boutique.com")).status_code == 401
    # A team token can't be used as a customer sign-in.
    assert client.get("/shop/account", params=host, headers=OWNER).status_code == 401
    assert client.get("/shop/account", params={"host": "nobody.kiki.localhost"}, headers=shopper("k@mail.com")).status_code == 404
