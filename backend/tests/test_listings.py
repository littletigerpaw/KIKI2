"""Real estate: listings, search, hidden addresses, leads and saved homes."""

import pytest
from fastapi.testclient import TestClient

from app.emails import read_outbox
from tests.conftest import auth

OWNER = auth("broker@homes.com")
AGENT = auth("ana@homes.com")
OTHER = auth("leo@other.com")
KIM = {"Authorization": "Bearer dev-customer:kim@mail.com"}
HOST = {"host": "homes.kiki.localhost"}
ADDRESS = {"line1": "12 Oak Ave", "city": "Austin", "region": "TX", "postal_code": "78701", "country": "US"}


def listing(**extra) -> dict:
    return {"title": "Sunny bungalow", "listing_type": "sale", "property_type": "house", "price_cents": 450_000_00,
            "address": ADDRESS, "bedrooms": 3, "bathrooms": 2.5, "area_sqft": 1800, "features": ["Pool", " Garage ", "Pool"],
            "images": ["https://img.example/1.jpg"], **extra}


@pytest.fixture
def agency(client: TestClient) -> dict:
    bid = client.post("/businesses", json={"name": "Homes", "slug": "homes", "industry": "real_estate"}, headers=OWNER).json()["id"]
    ana = client.post(f"/businesses/{bid}/members", json={"email": "ana@homes.com", "role": "staff"}, headers=OWNER).json()["user_id"]
    client.patch("/me", json={"display_name": "Ana Lopez"}, headers=AGENT)
    url = f"/businesses/{bid}/properties"
    house = client.post(url, json=listing(), headers=AGENT).json()  # an agent lists it; it's theirs
    condo = client.post(url, json=listing(title="Downtown condo", property_type="condo", price_cents=320_000_00, bedrooms=2, show_address=False), headers=OWNER).json()
    loft = client.post(url, json=listing(title="Loft for rent", listing_type="rent", property_type="apartment", price_cents=2_400_00, bedrooms=1, address={**ADDRESS, "city": "Dallas"}), headers=OWNER).json()
    client.post(url, json=listing(title="Coming soon", status="draft"), headers=OWNER)
    return {"id": bid, "ana": ana, "house": house, "condo": condo, "loft": loft, "url": url}


def test_listing_details_are_checked(client: TestClient, agency: dict) -> None:
    assert agency["house"]["agent_id"] == agency["ana"] and agency["house"]["features"] == ["Pool", "Garage"]
    for bad in (listing(price_cents=-1), listing(listing_type="lease"), listing(images=["javascript:x"]), listing(bathrooms=2.25),
                listing(open_houses=[{"starts_at": "2026-12-06T14:00:00-06:00", "ends_at": "2026-12-06T13:00:00-06:00"}])):
        assert client.post(agency["url"], json=bad, headers=OWNER).status_code == 422
    outsider = client.get("/me", headers=OTHER).json()["id"]
    assert client.post(agency["url"], json=listing(agent_id=outsider), headers=OWNER).status_code == 422
    assert client.delete(f"{agency['url']}/{agency['house']['id']}", headers=AGENT).status_code == 403  # agents don't delete


def test_search_and_filters(client: TestClient, agency: dict) -> None:
    def titles(**params) -> list[str]:
        return [p["title"] for p in client.get("/shop/listings", params={**HOST, **params}).json()]

    assert sorted(titles()) == ["Downtown condo", "Loft for rent", "Sunny bungalow"]  # no drafts
    assert titles(type="rent") == ["Loft for rent"]
    assert titles(type="sale", sort="price_low") == ["Downtown condo", "Sunny bungalow"]
    assert titles(beds=3) == ["Sunny bungalow"]
    assert titles(max_price=400_000_00, type="sale") == ["Downtown condo"]
    assert titles(kind="condo") == ["Downtown condo"]
    assert titles(city="dallas") == ["Loft for rent"]
    assert client.get("/shop/listings/cities", params=HOST).json() == ["Austin", "Dallas"]

    # Pending stays visible (with its badge); sold leaves the site.
    client.put(f"{agency['url']}/{agency['house']['id']}", json=listing(status="pending", agent_id=agency["ana"]), headers=AGENT)
    assert "Sunny bungalow" in titles()
    client.put(f"{agency['url']}/{agency['house']['id']}", json=listing(status="sold", agent_id=agency["ana"]), headers=AGENT)
    assert "Sunny bungalow" not in titles()
    assert client.get(f"/shop/listings/{agency['house']['id']}", params=HOST).status_code == 404


def test_hidden_addresses_and_agents_stay_private(client: TestClient, agency: dict) -> None:
    condo = client.get(f"/shop/listings/{agency['condo']['id']}", params=HOST).json()
    assert condo["address"] == {"city": "Austin", "region": "TX", "country": "US"}
    house = client.get(f"/shop/listings/{agency['house']['id']}", params=HOST).json()
    assert house["address"]["line1"] == "12 Oak Ave"
    assert house["agent"]["name"] == "Ana" and "ana@homes.com" not in str(house)


def test_leads_reach_the_agent_and_the_team_works_them(client: TestClient, agency: dict) -> None:
    client.post("/shop/account", params=HOST, json={"display_name": "Kim"}, headers=KIM)
    body = {"property_id": agency["house"]["id"], "kind": "showing", "name": "Kim Lee", "email": "kim@mail.com",
            "phone": "512-555-0100", "message": "Is the pool heated?", "preferred_times": "Saturday morning"}
    assert client.post("/shop/inquiries", params=HOST, json=body, headers=KIM).status_code == 201
    alert = next(e for e in read_outbox() if e["kind"] == "new_lead")
    assert "ana@homes.com" in alert["to"] and "broker@homes.com" in alert["to"]
    assert any(e["kind"] == "inquiry_received" and e["to"] == ["kim@mail.com"] for e in read_outbox())

    leads = client.get(f"/businesses/{agency['id']}/inquiries", headers=AGENT).json()
    assert (leads[0]["kind"], leads[0]["agent_name"], leads[0]["property_title"]) == ("showing", "Ana Lopez", "Sunny bungalow")
    lead_url = f"/businesses/{agency['id']}/inquiries/{leads[0]['id']}"
    client.patch(lead_url, json={"status": "showing", "agent_id": agency["ana"], "notes": "Saturday 10am confirmed"}, headers=AGENT)
    mine = client.get("/shop/inquiries", params=HOST, headers=KIM).json()
    assert mine[0]["status"] == "showing" and "notes" not in mine[0]  # private notes stay private
    assert client.get(f"/businesses/{agency['id']}/properties", headers=OWNER).json()[-1]["leads"] in (0, 1)

    client.patch(lead_url, json={"status": "closed"}, headers=AGENT)
    assert client.get(f"/businesses/{agency['id']}/inquiries", headers=AGENT).json() == []
    assert len(client.get(f"/businesses/{agency['id']}/inquiries", params={"show": "all"}, headers=AGENT).json()) == 1

    general = {"name": "Sam", "email": "sam@mail.com", "message": "Do you handle rentals in Round Rock?"}
    assert client.post("/shop/inquiries", params=HOST, json=general).status_code == 201


def test_saved_homes(client: TestClient, agency: dict) -> None:
    assert client.put(f"/shop/saved/{agency['house']['id']}", params=HOST, headers=KIM).status_code == 404  # needs an account
    client.post("/shop/account", params=HOST, json={"display_name": "Kim"}, headers=KIM)
    client.put(f"/shop/saved/{agency['house']['id']}", params=HOST, headers=KIM)
    client.put(f"/shop/saved/{agency['house']['id']}", params=HOST, headers=KIM)  # twice is fine
    assert [p["title"] for p in client.get("/shop/saved", params=HOST, headers=KIM).json()] == ["Sunny bungalow"]
    client.delete(f"/shop/saved/{agency['house']['id']}", params=HOST, headers=KIM)
    assert client.get("/shop/saved", params=HOST, headers=KIM).json() == []


def test_agencies_never_see_each_other(client: TestClient, agency: dict) -> None:
    other = client.post("/businesses", json={"name": "Other", "slug": "other", "industry": "real_estate"}, headers=OTHER).json()["id"]
    assert client.get(f"/businesses/{agency['id']}/properties", headers=OTHER).status_code == 404
    assert client.get(f"/businesses/{other}/properties/{agency['house']['id']}", headers=OTHER).status_code == 404
    assert client.get(f"/shop/listings/{agency['house']['id']}", params={"host": "other.kiki.localhost"}).status_code == 404
    client.put(f"/businesses/{agency['id']}/modules", json={"enabled": []}, headers=OWNER)
    assert client.get("/shop/listings", params=HOST).status_code == 404
