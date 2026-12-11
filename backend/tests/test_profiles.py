"""Customer profiles: a groomer needs to know which pet; a new pet is saved for next time; customers
only use their own; vehicles are named from year/make/model; the team sees and edits them."""

from datetime import date, timedelta

from fastapi.testclient import TestClient

from tests.conftest import auth

OWNER = auth("owner@pawspa.com")
HOST = {"host": "pawspa.kiki.localhost"}
KIM = {"Authorization": "Bearer dev-customer:kim@mail.com"}
LEO = {"Authorization": "Bearer dev-customer:leo@mail.com"}


def _setup(client: TestClient) -> tuple[str, dict, str]:
    bid = client.post("/businesses", json={"name": "Paw Spa", "slug": "pawspa", "industry": "pets"}, headers=OWNER).json()["id"]
    service = next(s for s in client.get("/shop/services", params=HOST).json() if s["capacity"] == 1)
    open_days = client.get(f"/shop/services/{service['id']}/days", params=HOST).json()["days"]
    day = open_days[1]
    times = client.get(f"/shop/services/{service['id']}/availability", params={**HOST, "date": day}).json()["slots"]
    return bid, service, [t["start"] for t in times]


def _book(client: TestClient, service: dict, start: str, headers: dict | None = None, **extra):
    body = {"service_id": service["id"], "start": start, "name": "Kim Lee", "email": "kim@mail.com", **extra}
    return client.post("/shop/bookings", params=HOST, json=body, headers=headers or {})


def test_pets_on_bookings(client: TestClient) -> None:
    bid, service, times = _setup(client)
    cfg = client.get("/shop/profiles/config", params=HOST).json()
    assert cfg["kind"] == "pet" and cfg["required"] and "size" in [f["id"] for f in cfg["fields"]]

    assert "which pet" in _book(client, service, times[0]).json()["detail"]
    overdue = (date.today() - timedelta(days=3)).isoformat()
    assert _book(client, service, times[0], new_profile={"name": "Buddy", "details": {"size": "Huge"}}).status_code == 422
    made = _book(client, service, times[0], headers=KIM,
                 new_profile={"name": "Buddy", "details": {"species": "Dog", "breed": "Golden retriever", "size": "Large (50–90 lb)", "vaccines_due": overdue}})
    assert made.status_code == 201, made.text
    assert made.json()["profile_summary"].startswith("Buddy · Golden retriever · Large · ⚠️ vaccines overdue")

    pets = client.get("/shop/profiles", params=HOST, headers=KIM).json()
    assert [p["name"] for p in pets] == ["Buddy"]
    again = _book(client, service, times[len(times) // 2], headers=KIM, profile_id=pets[0]["id"])
    assert again.status_code == 201 and again.json()["profile_id"] == pets[0]["id"]
    assert _book(client, service, times[-1], headers=LEO, profile_id=pets[0]["id"]).status_code == 404  # not Leo's pet
    assert client.get("/shop/profiles", params=HOST, headers=LEO).json() == []

    # The team sees and edits them; turning profiles off makes them optional again.
    team = client.get(f"/businesses/{bid}/profiles", params={"email": "kim@mail.com"}, headers=OWNER).json()
    edited = client.put(f"/businesses/{bid}/profiles/{team[0]['id']}", json={"name": "Buddy", "details": {"species": "Dog", "notes": "Nervous with dryers"}}, headers=OWNER)
    assert edited.json()["details"]["notes"] == "Nervous with dryers"
    client.put(f"/businesses/{bid}/profiles/settings", json={"kind": "pet", "required": False}, headers=OWNER)
    assert _book(client, service, times[-1]).status_code == 201


def test_vehicles_get_named_from_their_details(client: TestClient) -> None:
    bid, _, _ = _setup(client)
    client.put(f"/businesses/{bid}/profiles/settings", json={"kind": "vehicle", "required": True}, headers=OWNER)
    assert client.post("/shop/profiles", params=HOST, json={"details": {"color": "Blue"}}, headers=KIM).status_code == 422
    car = client.post("/shop/profiles", params=HOST, json={"details": {"year": "2019", "make": "Honda", "model": "Civic", "plate": "ABC123"}}, headers=KIM).json()
    assert car["name"] == "2019 Honda Civic" and car["summary"] == "2019 Honda Civic · ABC123" and car["details"]["year"] == 2019
    assert client.delete(f"/shop/profiles/{car['id']}", params=HOST, headers=KIM).status_code == 204
    assert client.get("/shop/profiles", params=HOST, headers=KIM).json() == []
