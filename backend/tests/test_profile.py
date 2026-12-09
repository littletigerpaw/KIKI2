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


def test_emails_carry_the_store_brand(client: TestClient) -> None:
    from app.emails import clear_outbox, read_outbox

    bid = client.post("/businesses", json={"name": "Luna Spa", "slug": "luna", "industry": "wellness"}, headers=OWNER).json()["id"]
    url = f"/businesses/{bid}"
    client.put(f"{url}/profile", json={"logo_url": "https://cdn.example.com/luna.png", "phone": "512-555-0100",
                                       "address": ADDRESS, "socials": {"instagram": "@lunaspa"}}, headers=OWNER)
    site = client.get(f"{url}/sites", headers=OWNER).json()[0]
    design = {**site["design"], "theme": {**site["design"]["theme"], "primaryColor": "#be185d"}}
    client.put(f"{url}/sites/{site['id']}/design", json={"design": design}, headers=OWNER)
    hours = [{"weekday": d, "opens": "00:00", "closes": "23:59"} for d in range(7)]
    client.put(f"{url}/booking-settings", json={"timezone": "America/Chicago", "slot_minutes": 30, "min_notice_minutes": 0, "max_days_ahead": 30, "hours": hours}, headers=OWNER)
    svc = next(s for s in client.get(f"{url}/services", headers=OWNER).json() if s["capacity"] == 1)
    day = client.get(f"/shop/services/{svc['id']}/days", params=HOST).json()["days"][1]
    start = client.get(f"/shop/services/{svc['id']}/availability", params={**HOST, "date": day}).json()["slots"][0]["start"]
    clear_outbox()
    res = client.post("/shop/bookings", params=HOST, json={"service_id": svc["id"], "start": start, "name": "Kim", "email": "kim@mail.com"})
    assert res.status_code == 201, res.text
    mail = next(e for e in read_outbox() if e["kind"] == "booking_confirmed")["html"]
    assert 'src="https://cdn.example.com/luna.png"' in mail and "background:#be185d" in mail
    assert "512-555-0100" in mail and "12 Main St, Austin, TX 78701" in mail and "https://instagram.com/lunaspa" in mail

    # Another store's email in the same request flow never borrows this brand.
    from app import emails

    assert "luna.png" not in emails._layout("Other Store", "Hi", "<p>x</p>", "", "")
