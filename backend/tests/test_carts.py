"""Abandoned cart reminders: saved at checkout, one reminder later, restoring the cart, stopping
reminders, and counting recovered orders."""

from datetime import UTC, datetime, timedelta

from fastapi.testclient import TestClient
from sqlalchemy import text

from app.emails import clear_outbox, read_outbox
from tests.conftest import owner_engine
from tests.test_commerce import ADDRESS, HOST, OWNER, product, store  # noqa: F401 (fixture)

CRON = {"X-Cron-Secret": "s3cret"}


def age_carts(hours: int) -> None:
    with owner_engine.begin() as conn:
        conn.execute(text("UPDATE checkout_carts SET updated_at = :t, created_at = :t"), {"t": datetime.now(UTC) - timedelta(hours=hours)})


def test_cart_reminders(client: TestClient, store: str, monkeypatch) -> None:  # noqa: F811, ANN001
    from app.config import get_settings
    monkeypatch.setattr(get_settings(), "cron_secret", "s3cret")
    hat = product(client, store, "Hat", 3000)
    lines = [{"product_id": hat, "quantity": 2}]
    assert client.post("/shop/checkout/started", params=HOST, json={"items": lines, "email": "Kim@Mail.com", "name": "Kim Lee"}).status_code == 204
    client.post("/shop/checkout/started", params=HOST, json={"items": lines, "email": "kim@mail.com", "name": "Kim Lee"})  # same cart, updated
    client.post("/shop/checkout/started", params=HOST, json={"items": lines, "email": "leo@mail.com"})

    clear_outbox()
    client.post("/cron/run", headers=CRON)
    assert [e for e in read_outbox() if e["kind"] == "cart_reminder"] == []  # not yet: under an hour
    age_carts(2)
    client.post("/cron/run", headers=CRON)
    mails = {e["to"][0]: e for e in read_outbox() if e["kind"] == "cart_reminder"}
    assert set(mails) == {"kim@mail.com", "leo@mail.com"}
    assert "Hat × 2" in mails["kim@mail.com"]["html"] and "$60.00" in mails["kim@mail.com"]["html"]
    clear_outbox()
    client.post("/cron/run", headers=CRON)
    assert [e for e in read_outbox() if e["kind"] == "cart_reminder"] == []  # only once

    # The link puts the cart back; Kim orders: recovered.
    token = mails["kim@mail.com"]["html"].split("restore=")[1].split('"')[0]
    saved = client.get(f"/shop/carts/{token}", params=HOST).json()
    assert saved["items"] == [{"product_id": hat, "variant_id": None, "quantity": 2}]
    res = client.post("/shop/checkout", params=HOST, json={"items": saved["items"], "email": "kim@mail.com", "name": "Kim", "shipping_address": ADDRESS})
    assert res.status_code == 201

    # Leo stops them: no more, even for a new cart.
    leo = mails["leo@mail.com"]["html"].split("stop=")[1].split('"')[0]
    assert client.post(f"/shop/carts/{leo}/stop", params=HOST).status_code == 204
    client.post("/shop/checkout/started", params=HOST, json={"items": lines, "email": "leo@mail.com"})
    age_carts(3)
    clear_outbox()
    client.post("/cron/run", headers=CRON)
    assert [e for e in read_outbox() if e["kind"] == "cart_reminder"] == []

    o = client.get(f"/businesses/{store}/cart-reminders", headers=OWNER).json()
    assert (o["on"], o["reminded"], o["recovered"], o["recovered_cents"]) == (True, 2, 1, 6000)
    client.put(f"/businesses/{store}/cart-reminders", json={"on": False, "hours": 2}, headers=OWNER)
    client.post("/shop/checkout/started", params=HOST, json={"items": lines, "email": "mia@mail.com"})
    age_carts(5)
    clear_outbox()
    client.post("/cron/run", headers=CRON)
    assert [e for e in read_outbox() if e["kind"] == "cart_reminder"] == []  # switched off
