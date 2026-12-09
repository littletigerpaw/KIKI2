"""Store profile: logo, description, contact details, address and social links on the store."""

from fastapi.testclient import TestClient

from tests.conftest import auth

OWNER = auth("owner@luna.com")
STAFF = auth("staff@luna.com")
HOST = {"host": "luna.kiki.localhost"}
ADDRESS = {"line1": "12 Main St", "city": "Austin", "region": "TX", "postal_code": "78701", "country": "US"}


def test_profile_shows_on_the_store(client: TestClient) -> None:
    bid = client.post("/businesses", json={"name": "Luna Boutique", "slug": "luna", "industry": "retail"}, headers=OWNER).json()["id"]
    url = f"/businesses/{bid}/profile"
    client.post(f"/businesses/{bid}/members", json={"email": "staff@luna.com", "role": "staff"}, headers=OWNER)
    store = client.get("/public/business", params=HOST).json()
    assert store["description"].startswith("New arrivals") and store["contact"] == {"logo_url": None, "phone": None, "email": None, "address": None, "socials": {}}
    assert not {s["key"]: s for s in client.get(f"/businesses/{bid}/setup", headers=OWNER).json()}["profile"]["done"]

    body = {"description": "  Vintage and new clothing in East Austin.  ", "logo_url": "/uploads/logo.png", "phone": "512-555-0100", "email": "",
            "address": ADDRESS, "socials": {"instagram": "@lunaboutique", "facebook": "facebook.com/luna", "tiktok": "", "x": "https://x.com/luna"}}
    assert client.put(url, json=body, headers=STAFF).status_code == 403
    assert client.put(url, json={**body, "socials": {"instagram": "not a handle"}}, headers=OWNER).status_code == 422
    assert client.put(url, json={**body, "phone": "call me"}, headers=OWNER).status_code == 422
    saved = client.put(url, json=body, headers=OWNER).json()
    assert saved["description"] == "Vintage and new clothing in East Austin." and saved["email"] is None
    assert saved["socials"] == {"instagram": "https://instagram.com/lunaboutique", "facebook": "https://facebook.com/luna", "tiktok": None, "x": "https://x.com/luna", "youtube": None}
    assert client.get(url, headers=STAFF).json() == saved

    store = client.get("/public/business", params=HOST).json()
    assert store["description"] == "Vintage and new clothing in East Austin."
    assert store["contact"]["phone"] == "512-555-0100" and store["contact"]["address"]["city"] == "Austin"
    assert store["contact"]["socials"] == {"instagram": "https://instagram.com/lunaboutique", "facebook": "https://facebook.com/luna", "x": "https://x.com/luna"}
    assert {s["key"]: s for s in client.get(f"/businesses/{bid}/setup", headers=OWNER).json()}["profile"]["done"]

    client.put(url, json={**body, "show_address": False}, headers=OWNER)  # e.g. a business that works from home
    assert client.get("/public/business", params=HOST).json()["contact"]["address"] is None
