"""Checking out a booking at the visit: what was taken, tips, receipts, and reports."""

from datetime import datetime
from zoneinfo import ZoneInfo

from fastapi.testclient import TestClient

from app.emails import clear_outbox, read_outbox
from tests.test_classes import DESK, MONDAY, OWNER, at, studio  # noqa: F401 (fixture)


def test_check_out_a_visit(client: TestClient, studio: dict) -> None:  # noqa: F811
    url, private = studio["url"], studio["services"]["Private yoga session"]  # $90
    client.put(f"{url}/services/{private['id']}", json={**{k: v for k, v in private.items() if k != "id"}, "pay_mode": "deposit", "deposit_cents": 2000}, headers=OWNER)
    b = client.post("/shop/bookings", params={"host": "zen.kiki.localhost"}, json={"service_id": private["id"], "start": at(MONDAY, 10), "name": "Kim Lee", "email": "kim@mail.com"}).json()
    assert b["paid_cents"] == 2000

    clear_outbox()
    body = {"amount_cents": 7000, "tip_cents": 1500, "method": "card", "ref": "SQ-1234", "receipt": True}
    out = client.post(f"{url}/bookings/{b['id']}/checkout", json=body, headers=DESK).json()
    assert (out["status"], out["visit_paid_cents"], out["tip_cents"], out["visit_method"]) == ("completed", 7000, 1500, "card")
    receipt = next(e for e in read_outbox() if e["kind"] == "visit_receipt")["html"]
    assert "Paid online" in receipt and "$20.00" in receipt and "Card today" in receipt and "$15.00" in receipt and "$105.00" in receipt
    assert client.post(f"{url}/bookings/{b['id']}/checkout", json=body, headers=DESK).status_code == 409  # once

    today = datetime.now(ZoneInfo("America/Chicago")).date()
    r = client.get(f"{url}/reports", params={"start": today.isoformat(), "end": MONDAY.isoformat()}, headers=OWNER).json()
    assert next(s for s in r["sources"] if s["key"] == "bookings")["cents"] == 10500  # $20 online + $70 + $15 tip
    kim = next(p for p in client.get(f"{url}/people", headers=DESK).json()["people"] if p["email"] == "kim@mail.com")
    assert kim["spent_cents"] == 10500

    undone = client.delete(f"{url}/bookings/{b['id']}/checkout", headers=DESK).json()
    assert undone["checked_out_at"] is None and undone["tip_cents"] == 0 and undone["status"] == "completed"
    client.patch(f"{url}/bookings/{b['id']}", json={"status": "cancelled"}, headers=DESK)
    assert client.post(f"{url}/bookings/{b['id']}/checkout", json=body, headers=DESK).status_code == 409
