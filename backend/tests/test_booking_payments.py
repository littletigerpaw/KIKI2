"""Paying for appointments and classes online: deposits, full payment, refunds when cancelled in
time, and deposits kept for no-shows. (Local test mode: no card form, payments are approved.)"""

from fastapi.testclient import TestClient

from app.emails import clear_outbox, read_outbox
from tests.test_classes import DESK, KIM, MONDAY, OWNER, at, studio  # noqa: F401 (fixture)
from tests.test_classes import HOST as STUDIO


def private(client: TestClient, studio: dict, **change) -> dict:  # noqa: F811
    svc = studio["services"]["Private yoga session"]
    body = {**{k: v for k, v in svc.items() if k != "id"}, **change}
    res = client.put(f"{studio['url']}/services/{svc['id']}", json=body, headers=OWNER)
    assert res.status_code == 200, res.text
    return res.json()


def reserve(client: TestClient, svc: dict, hour: int, **extra):
    body = {"service_id": svc["id"], "start": at(MONDAY, hour), "name": "Kim Lee", "email": "kim@mail.com", **extra}
    return client.post("/shop/bookings", params=STUDIO, json=body, headers=KIM)


def test_deposits_and_full_payment(client: TestClient, studio: dict) -> None:  # noqa: F811
    svc = studio["services"]["Private yoga session"]
    base = {k: v for k, v in svc.items() if k != "id"}
    url = f"{studio['url']}/services/{svc['id']}"
    assert client.put(url, json={**base, "pay_mode": "deposit", "deposit_cents": svc["price_cents"] + 1}, headers=OWNER).status_code == 422
    assert client.put(url, json={**base, "pay_mode": "full", "price_cents": 0}, headers=OWNER).status_code == 422

    svc = private(client, studio, pay_mode="deposit", deposit_cents=2500)
    listed = next(s for s in client.get("/shop/services", params=STUDIO).json() if s["id"] == svc["id"])
    assert (listed["pay_mode"], listed["deposit_cents"]) == ("deposit", 2500)
    start = client.post("/shop/bookings/pay", params=STUDIO, json={"service_id": svc["id"], "start": at(MONDAY, 10), "name": "Kim", "email": "kim@mail.com"}).json()
    assert start == {"required": False, "client_secret": None, "payment_intent_id": None, "stripe_account": None, "amount_cents": 2500}  # test mode

    clear_outbox()
    b = reserve(client, svc, 10).json()
    assert b["paid_cents"] == 2500 and b["price_cents"] == svc["price_cents"]
    mail = next(e for e in read_outbox() if e["kind"] == "booking_confirmed")["html"]
    assert "Deposit paid" in mail and "$25.00" in mail and "Due at your visit" in mail

    # No-show: the deposit is kept.
    client.patch(f"{studio['url']}/bookings/{b['id']}", json={"status": "no_show"}, headers=DESK)
    assert client.get(f"{studio['url']}/bookings", params={"start": MONDAY.isoformat()}, headers=OWNER).json()[0]["refunded_cents"] == 0

    svc = private(client, studio, pay_mode="full")
    clear_outbox()
    full = reserve(client, svc, 12).json()
    assert full["paid_cents"] == svc["price_cents"]
    assert "Due at your visit" not in next(e for e in read_outbox() if e["kind"] == "booking_confirmed")["html"]

    # Cancelled in time: refunded. The business cancelling refunds too.
    out = client.post(f"/shop/bookings/{full['id']}/cancel", params=STUDIO, headers=KIM).json()
    assert out["status"] == "cancelled" and out["refunded_cents"] == svc["price_cents"]
    again = reserve(client, svc, 14).json()
    assert client.patch(f"{studio['url']}/bookings/{again['id']}", json={"status": "cancelled"}, headers=DESK).json()["refunded_cents"] == svc["price_cents"]

    # Too late to cancel online: nothing changes.
    client.put(f"{studio['url']}/hours/bookings", json={"rules": {"cancel_hours": 720}}, headers=OWNER)
    late = reserve(client, svc, 16).json()
    assert client.post(f"/shop/bookings/{late['id']}/cancel", params=STUDIO, headers=KIM).status_code == 409


def test_class_packs_owe_nothing_online(client: TestClient, studio: dict) -> None:  # noqa: F811
    flow = studio["flow"]
    client.put(f"{studio['url']}/services/{flow['id']}", json={**{k: v for k, v in flow.items() if k != "id"}, "pay_mode": "full"}, headers=OWNER)
    plan = next(p for p in client.get(f"{studio['url']}/pack-plans", headers=OWNER).json() if p["name"] == "5-class pack")
    pack = client.post("/shop/packs", params=STUDIO, json={"plan_id": plan["id"]}, headers=KIM).json()
    b = reserve(client, flow, 18, pack_id=pack["id"]).json()
    assert b["paid_cents"] == 0 and b["pack_credits"] == 1
    paid = reserve(client, flow, 7).json()
    assert paid["paid_cents"] == flow["price_cents"]
    # Cancelling the class refunds everyone who paid.
    client.post(f"{studio['url']}/classes/cancel", json={"service_id": flow["id"], "starts_at": at(MONDAY, 7)}, headers=OWNER)
    rows = {r["id"]: r for r in client.get(f"{studio['url']}/bookings", params={"start": MONDAY.isoformat()}, headers=OWNER).json()}
    assert rows[paid["id"]]["refunded_cents"] == flow["price_cents"]
