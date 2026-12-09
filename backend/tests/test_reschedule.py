"""Moving a booking to another time: customers (within the cancel window) and the team."""

from datetime import datetime

from fastapi.testclient import TestClient
from sqlalchemy import text

from app.emails import clear_outbox, read_outbox
from tests.conftest import owner_engine
from tests.test_classes import DESK, KIM, MONDAY, OWNER, at, studio  # noqa: F401 (fixture)
from tests.test_classes import HOST as STUDIO


def private(client: TestClient, studio: dict, hour: int, **extra):  # noqa: F811
    svc = studio["services"]["Private yoga session"]
    body = {"service_id": svc["id"], "start": at(MONDAY, hour), "name": "Kim Lee", "email": "kim@mail.com", **extra}
    return client.post("/shop/bookings", params=STUDIO, json=body, headers=KIM)


def test_customer_moves_their_booking(client: TestClient, studio: dict) -> None:  # noqa: F811
    svc = studio["services"]["Private yoga session"]
    client.put(f"{studio['url']}/services/{svc['id']}", json={**{k: v for k, v in svc.items() if k != "id"}, "pay_mode": "deposit", "deposit_cents": 2000}, headers=OWNER)
    b = private(client, studio, 10).json()
    with owner_engine.begin() as conn:  # pretend its reminder already went out
        conn.execute(text("INSERT INTO reminder_log (id, business_id, source_kind, source_id, channel, lead_hours, sent_to, label) VALUES (gen_random_uuid(), :b, 'booking', :id, 'email', 24, 'kim@mail.com', 'Private yoga')"),
                     {"b": studio["id"], "id": b["id"]})
    clear_outbox()
    moved = client.post(f"/shop/bookings/{b['id']}/move", params=STUDIO, json={"start": at(MONDAY, 14)}, headers=KIM)
    assert moved.status_code == 200, moved.text
    out = moved.json()
    assert datetime.fromisoformat(out["starts_at"]).hour == 14 and out["id"] == b["id"] and out["paid_cents"] == 2000  # payment stays
    kinds = {e["kind"]: e for e in read_outbox()}
    assert "instead of Monday" in kinds["booking_moved"]["html"] and "booking_moved_alert" in kinds
    with owner_engine.begin() as conn:
        assert conn.execute(text("SELECT count(*) FROM reminder_log WHERE source_id = :id"), {"id": b["id"]}).scalar() == 0  # reminders re-armed

    # The old time is free again; the new one isn't.
    times = [datetime.fromisoformat(s["start"]).hour for s in client.get(f"/shop/services/{svc['id']}/availability", params={**STUDIO, "date": MONDAY.isoformat()}).json()["slots"]]
    assert 10 in times and 14 not in times
    assert client.post(f"/shop/bookings/{b['id']}/move", params=STUDIO, json={"start": at(MONDAY, 14)}, headers=KIM).status_code == 409  # same time
    assert client.post(f"/shop/bookings/{b['id']}/move", params=STUDIO, json={"start": at(MONDAY, 23)}, headers=KIM).status_code == 409  # closed then
    assert client.post(f"/shop/bookings/{b['id']}/move", params=STUDIO, json={"start": at(MONDAY, 15)},
                       headers={"Authorization": "Bearer dev-customer:leo@mail.com"}).status_code == 404  # not theirs

    client.put(f"{studio['url']}/hours/bookings", json={"rules": {"cancel_hours": 720}}, headers=OWNER)
    late = client.post(f"/shop/bookings/{b['id']}/move", params=STUDIO, json={"start": at(MONDAY, 16)}, headers=KIM)
    assert late.status_code == 409 and "changed online up to" in late.json()["detail"]


def test_team_moves_a_booking(client: TestClient, studio: dict) -> None:  # noqa: F811
    b = private(client, studio, 10).json()
    other = private(client, studio, 12, email="leo@mail.com", name="Leo").json()
    times = client.get(f"{studio['url']}/bookings/{b['id']}/times", params={"date": MONDAY.isoformat()}, headers=DESK).json()
    hours = [datetime.fromisoformat(t["start"]).hour for t in times]
    assert 10 in hours and 12 not in hours  # its own time counts as free; Leo's doesn't (one instructor)
    clear_outbox()
    moved = client.post(f"{studio['url']}/bookings/{b['id']}/move", json={"start": at(MONDAY, 16), "notify": False}, headers=DESK).json()
    assert datetime.fromisoformat(moved["starts_at"]).hour == 16 and read_outbox() == []
    assert client.post(f"{studio['url']}/bookings/{b['id']}/move", json={"start": at(MONDAY, 12)}, headers=DESK).status_code == 409
    client.patch(f"{studio['url']}/bookings/{other['id']}", json={"status": "cancelled"}, headers=DESK)
    assert client.post(f"{studio['url']}/bookings/{other['id']}/move", json={"start": at(MONDAY, 18)}, headers=DESK).status_code == 409  # cancelled


def test_moving_a_class_spot(client: TestClient, studio: dict) -> None:  # noqa: F811
    flow = studio["flow"]
    b = client.post("/shop/bookings", params=STUDIO, json={"service_id": flow["id"], "start": at(MONDAY, 18), "name": "Kim", "email": "kim@mail.com", "party_size": 2}, headers=KIM).json()
    moved = client.post(f"/shop/bookings/{b['id']}/move", params=STUDIO, json={"start": at(MONDAY, 7)}, headers=KIM).json()
    assert datetime.fromisoformat(moved["starts_at"]).hour == 7 and moved["party_size"] == 2
    assert client.post(f"/shop/bookings/{b['id']}/move", params=STUDIO, json={"start": at(MONDAY, 9)}, headers=KIM).status_code == 409  # not a class time
