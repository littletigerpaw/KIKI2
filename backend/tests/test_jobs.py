"""Job tracking: an auto shop moves a car through its steps; the customer is told at each step and
follows it on a private tracking page."""

from fastapi.testclient import TestClient

from app.emails import read_outbox
from tests.conftest import auth

OWNER = auth("owner@fixit.com")
HOST = {"host": "fixit.kiki.localhost"}


def test_a_car_moves_through_the_shop(client: TestClient) -> None:
    bid = client.post("/businesses", json={"name": "Fix It Auto", "slug": "fixit", "industry": "auto"}, headers=OWNER).json()["id"]
    cfg = client.get(f"/businesses/{bid}/job-tracking", headers=OWNER).json()
    assert cfg["on"] and cfg["steps"][0] == "Checked in" and "Ready for pickup" in cfg["steps"]

    service = next(s for s in client.get("/shop/services", params=HOST).json() if s["capacity"] == 1)
    day = client.get(f"/shop/services/{service['id']}/days", params=HOST).json()["days"][1]
    start = client.get(f"/shop/services/{service['id']}/availability", params={**HOST, "date": day}).json()["slots"][0]["start"]
    car = {"details": {"year": "2019", "make": "Honda", "model": "Civic", "plate": "ABC123"}}
    b = client.post("/shop/bookings", params=HOST, json={"service_id": service["id"], "start": start, "name": "Kim Lee", "email": "kim@mail.com",
                                                          "new_profile": car}).json()
    url = f"/businesses/{bid}/bookings/{b['id']}/progress"
    assert client.post(url, json={"status": "Teleporting"}, headers=OWNER).status_code == 422
    p = client.post(url, json={"status": "Inspecting"}, headers=OWNER).json()
    assert p["current"] == "Inspecting" and p["track_url"]
    p = client.post(url, json={"status": "Waiting for your approval", "note": "Front brake pads are worn. Replace for $180?"}, headers=OWNER).json()
    mail = next(e for e in read_outbox() if e["kind"] == "job_update")
    assert mail["subject"].startswith("Your 2019 Honda Civic: Waiting for your approval") and "$180" in mail["text"]
    client.post(url, json={"status": "Ready for pickup", "notify": False}, headers=OWNER)

    token = p["track_url"].rsplit("/", 1)[1]
    t = client.get(f"/shop/track/{token}", params=HOST).json()
    assert t["current"] == "Ready for pickup" and t["details"] == "2019 Honda Civic · ABC123"
    assert [u["status"] for u in t["updates"]] == ["Inspecting", "Waiting for your approval", "Ready for pickup"]
    assert client.get("/shop/track/nope", params=HOST).status_code == 404
    row = next(x for x in client.get(f"/businesses/{bid}/bookings", params={"start": day}, headers=OWNER).json() if x["id"] == b["id"])
    assert row["job_status"] == "Ready for pickup"

    client.put(f"/businesses/{bid}/job-tracking", json={"on": False, "steps": cfg["steps"]}, headers=OWNER)
    assert client.post(url, json={"status": "Picked up"}, headers=OWNER).status_code == 409
