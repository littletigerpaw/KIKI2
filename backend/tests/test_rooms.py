"""Rooms: a service that needs a room is only free when a team member and one of its rooms are free;
each booking gets a room; closing a room or deleting it is handled."""

from fastapi.testclient import TestClient

from tests.test_bookings import OWNER, STAFF, at, book, salon, slots  # noqa: F401 (fixture)


def _service_rooms(client: TestClient, salon: dict, room_ids: list[str]):  # noqa: F811
    cut = salon["cut"]
    body = {k: cut[k] for k in ("name", "description", "duration_minutes", "buffer_minutes", "price_cents", "capacity", "staff_ids", "active")}
    return client.put(f"/businesses/{salon['id']}/services/{cut['id']}", json={**body, "room_ids": room_ids}, headers=OWNER)


def test_rooms_limit_bookings_even_with_free_staff(client: TestClient, salon: dict) -> None:  # noqa: F811
    rooms = f"/businesses/{salon['id']}/rooms"
    assert client.post(rooms, json={"name": "Room 1"}, headers=STAFF).status_code == 403
    r1 = client.post(rooms, json={"name": "Room 1"}, headers=OWNER).json()
    assert client.post(rooms, json={"name": "Room 1"}, headers=OWNER).status_code == 409
    assert _service_rooms(client, salon, ["00000000-0000-0000-0000-000000000000"]).status_code == 422  # not one of yours
    assert _service_rooms(client, salon, [r1["id"]]).status_code == 200
    assert client.get(rooms, headers=STAFF).json()[0]["services"] == 1

    # Two stylists, one room: the first booking at 10 takes the room, so 10 is gone for everyone.
    first = book(client, salon["cut"], at(10))
    assert first.status_code == 201 and first.json()["room_name"] == "Room 1"
    assert "10:00" not in [s["start"][11:16] for s in slots(client, salon["cut"])]
    assert book(client, salon["cut"], at(10)).status_code == 409

    # A second room: two at once.
    r2 = client.post(rooms, json={"name": "Room 2"}, headers=OWNER).json()
    _service_rooms(client, salon, [r1["id"], r2["id"]])
    second = book(client, salon["cut"], at(10))
    assert second.status_code == 201 and second.json()["room_name"] == "Room 2"

    # Closing room 2: room 1 is busy from 10 (with its cleanup time), so a 9:00 haircut no longer fits anywhere.
    client.put(f"{rooms}/{r2['id']}", json={"name": "Room 2", "active": False}, headers=OWNER)
    assert book(client, salon["cut"], at(9)).status_code == 409
    client.put(f"{rooms}/{r2['id']}", json={"name": "Room 2", "active": True}, headers=OWNER)
    assert book(client, salon["cut"], at(9)).status_code == 409  # room 2 is taken at 10 too (the second booking)
    # Deleting a room takes it off the service.
    assert client.delete(f"{rooms}/{r2['id']}", headers=OWNER).status_code == 204
    svc = next(s for s in client.get(f"/businesses/{salon['id']}/services", headers=OWNER).json() if s["id"] == salon["cut"]["id"])
    assert svc["room_ids"] == [r1["id"]]


def test_new_spas_start_with_rooms(client: TestClient) -> None:
    from tests.conftest import auth
    spa = auth("owner@calm.com")
    bid = client.post("/businesses", json={"name": "Calm Spa", "slug": "calmspa", "industry": "wellness"}, headers=spa).json()["id"]
    rooms = {r["name"]: r for r in client.get(f"/businesses/{bid}/rooms", headers=spa).json()}
    assert set(rooms) == {"Massage room 1", "Massage room 2", "Couples suite", "Facial room"}
    services = {s["name"]: s for s in client.get(f"/businesses/{bid}/services", headers=spa).json()}
    assert set(services["Swedish massage (60 min)"]["room_ids"]) == {rooms["Massage room 1"]["id"], rooms["Massage room 2"]["id"]}
    assert services["Signature facial"]["room_ids"] == [rooms["Facial room"]["id"]]
    couples = services["Couples massage (60 min)"]
    assert couples["room_ids"] == [rooms["Couples suite"]["id"]] and couples["staff_needed"] == 2
    assert services["Restorative yoga & sound bath"]["room_ids"] is None  # a class
