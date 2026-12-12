"""Home services: services done at the customer's address, a service area by ZIP code, and job photos
the customer sees on their tracking page."""

from fastapi.testclient import TestClient

from app.config import get_settings
from tests.conftest import auth

OWNER = auth("owner@sparkle.com")
HOST = {"host": "sparkle.kiki.localhost"}


def test_visits_at_the_customers_address(client: TestClient) -> None:
    bid = client.post("/businesses", json={"name": "Sparkle", "slug": "sparkle", "industry": "home_services", "style": "cleaning"}, headers=OWNER).json()["id"]
    service = next(s for s in client.get("/shop/services", params=HOST).json() if s["capacity"] == 1)
    assert service["at_customer"] is True

    assert client.put(f"/businesses/{bid}/service-area", json={"zips": ["7870"]}, headers=OWNER).status_code == 422
    client.put(f"/businesses/{bid}/service-area", json={"zips": ["78701", "78702", " 78703 "], "note": "central Austin"}, headers=OWNER)
    assert client.get("/shop/service-area", params={**HOST, "zip": "78702"}).json() == {"ok": True, "message": None}
    far = client.get("/shop/service-area", params={**HOST, "zip": "10001"}).json()
    assert far["ok"] is False and "central Austin" in far["message"]

    day = client.get(f"/shop/services/{service['id']}/days", params=HOST).json()["days"][1]
    start = client.get(f"/shop/services/{service['id']}/availability", params={**HOST, "date": day}).json()["slots"][0]["start"]
    body = {"service_id": service["id"], "start": start, "name": "Kim Lee", "email": "kim@mail.com"}
    assert "address" in client.post("/shop/bookings", params=HOST, json=body).json()["detail"]
    assert client.post("/shop/bookings", params=HOST, json={**body, "address": "12 Oak St, Austin", "zip": "10001"}).status_code == 422
    made = client.post("/shop/bookings", params=HOST, json={**body, "address": "12 Oak St, Austin", "zip": "78701"})
    assert made.status_code == 201, made.text
    b = made.json()
    assert (b["address"], b["zip"]) == ("12 Oak St, Austin", "78701")

    # Photos of the work: only ones uploaded to KIKI.
    photos = f"/businesses/{bid}/bookings/{b['id']}/photos"
    assert client.post(photos, json={"url": "https://elsewhere.example/x.jpg"}, headers=OWNER).status_code == 422
    url = f"{get_settings().public_api_url}/uploads/{bid}/before.jpg"
    assert client.post(photos, json={"url": url, "caption": "Before"}, headers=OWNER).json()[0]["caption"] == "Before"
    client.put(f"/businesses/{bid}/job-tracking", json={"on": True, "steps": ["On the way", "Cleaning", "Done"]}, headers=OWNER)
    p = client.post(f"/businesses/{bid}/bookings/{b['id']}/progress", json={"status": "Done", "notify": False}, headers=OWNER).json()
    t = client.get(f"/shop/track/{p['track_url'].rsplit('/', 1)[1]}", params=HOST).json()
    assert t["photos"][0]["url"] == url
    assert client.delete(f"{photos}/0", headers=OWNER).json() == []
