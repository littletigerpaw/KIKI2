"""Team availability: someone's own working hours and time off decide when they can be booked."""

from datetime import datetime

from fastapi.testclient import TestClient

from tests.conftest import auth
from tests.test_classes import DESK, MONDAY, OWNER, TZ, at, studio  # noqa: F401 (fixture)
from tests.test_classes import HOST as STUDIO


def times(client: TestClient, svc_id: str, staff_id: str | None = None) -> list[str]:
    slots = client.get(f"/shop/services/{svc_id}/availability", params={**STUDIO, "date": MONDAY.isoformat()}).json()["slots"]
    return [datetime.fromisoformat(s["start"]).strftime("%H:%M") for s in slots if staff_id is None or staff_id in s["staff_ids"]]


def test_hours_and_time_off(client: TestClient, studio: dict) -> None:  # noqa: F811
    url, private, ana = studio["url"], studio["services"]["Private yoga session"], studio["ana"]
    desk_id = client.get("/me", headers=DESK).json()["id"]
    client.put(f"{url}/services/{private['id']}", json={**{k: v for k, v in private.items() if k != "id"}, "staff_ids": [ana]}, headers=OWNER)
    assert "09:00" in times(client, private["id"])

    # Ana only works Monday mornings; the private session is only Ana's.
    assert client.put(f"{url}/availability/{ana}/hours", json={"hours": [{"weekday": 1, "opens": "09:00", "closes": "12:00"}]}, headers=DESK).status_code == 403
    out = client.put(f"{url}/availability/{ana}/hours", json={"hours": [{"weekday": 0, "opens": "09:00", "closes": "13:00"}]}, headers=OWNER).json()
    assert out["hours"][0]["opens"].startswith("09:00")
    assert times(client, private["id"]) == ["09:00", "09:30", "10:00", "10:30", "11:00", "11:30", "12:00"]  # an hour long, so the last starts at 12

    # A booking at 10, then time off from 9 to 10:30 that clashes with it.
    booked = client.post("/shop/bookings", params=STUDIO, json={"service_id": private["id"], "start": at(MONDAY, 10), "name": "Kim", "email": "kim@mail.com"}).json()
    off = client.post(f"{url}/availability/{ana}/time-off", json={"starts_at": at(MONDAY, 9), "ends_at": at(MONDAY, 10, 30), "reason": "Dentist"}, headers=OWNER)
    assert off.status_code == 201
    assert [c["id"] for c in off.json()["conflicts"]] == [booked["id"]]
    assert times(client, private["id"]) == ["11:30", "12:00"]  # off 9-10:30, booked 10-11:15 (with 15 min cleanup), works until 1

    team = {m["user_id"]: m for m in client.get(f"{url}/availability", headers=DESK).json()}
    assert team[ana]["time_off"][0]["reason"] == "Dentist" and team[desk_id]["hours"] is None
    client.delete(f"{url}/availability/{ana}/time-off/{off.json()['time_off']['id']}", headers=OWNER)
    client.patch(f"{url}/bookings/{booked['id']}", json={"status": "cancelled"}, headers=OWNER)
    assert "09:00" in times(client, private["id"])

    # Back to the business's hours; staff can set their own.
    client.put(f"{url}/availability/{ana}/hours", json={"hours": None}, headers=OWNER)
    assert "15:00" in times(client, private["id"])
    assert client.post(f"{url}/availability/{desk_id}/time-off", json={"starts_at": at(MONDAY, 9), "ends_at": at(MONDAY, 17)}, headers=DESK).status_code == 201
    bad = client.post(f"{url}/availability/{desk_id}/time-off", json={"starts_at": at(MONDAY, 17), "ends_at": at(MONDAY, 9)}, headers=DESK)
    assert bad.status_code == 422
    assert client.put(f"{url}/availability/{ana}/hours", json={"hours": [{"weekday": 0, "opens": "09:00", "closes": "12:00"}, {"weekday": 0, "opens": "11:00", "closes": "13:00"}]}, headers=OWNER).status_code == 422
    stranger = auth("nobody@else.com")
    assert client.get(f"{url}/availability", headers=stranger).status_code == 404
