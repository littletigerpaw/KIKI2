"""Shipping and pickup for online orders: a flat rate, free over an amount, and free pickup."""

from fastapi.testclient import TestClient

from app.emails import clear_outbox, read_outbox
from tests.test_commerce import ADDRESS, HOST, OWNER, STAFF, product, store  # noqa: F401 (fixture)


def order(client: TestClient, items: list, **extra):
    body = {"items": items, "email": "kim@mail.com", "name": "Kim", **extra}
    return client.post("/shop/checkout", params=HOST, json=body)


def test_shipping_and_pickup(client: TestClient, store: str) -> None:  # noqa: F811
    url = f"/businesses/{store}/shipping"
    hat = product(client, store, "Hat", 3000)
    lines = [{"product_id": hat, "quantity": 1}]

    # Until it's set up: shipping is free, as before; no pickup.
    q = client.post("/shop/quote", params=HOST, json={"items": lines}).json()
    assert q["shipping_cents"] == 0 and [o["kind"] for o in q["delivery_options"]] == ["ship"]
    assert client.post("/shop/quote", params=HOST, json={"items": lines, "delivery": "pickup"}).json()["shipping_cents"] == 0  # preview falls back
    assert order(client, lines, delivery="pickup").status_code == 422  # but checkout doesn't

    assert client.put(url, json={"ship": True, "flat_cents": 695, "free_over_cents": 7500, "pickup": True}, headers=STAFF).status_code == 403
    assert client.put(url, json={"ship": False, "flat_cents": 0, "pickup": False}, headers=OWNER).status_code == 422
    saved = client.put(url, json={"ship": True, "flat_cents": 695, "free_over_cents": 7500, "pickup": True, "pickup_note": " Ready in 2 hours "}, headers=OWNER).json()
    assert saved["pickup_note"] == "Ready in 2 hours"

    q = client.post("/shop/quote", params=HOST, json={"items": lines}).json()
    assert q["shipping_cents"] == 695 and q["total_cents"] == 3000 + 695
    assert {o["kind"]: o["cents"] for o in q["delivery_options"]} == {"ship": 695, "pickup": 0} and q["pickup_note"] == "Ready in 2 hours"
    big = client.post("/shop/quote", params=HOST, json={"items": [{"product_id": hat, "quantity": 3}]}).json()
    assert big["shipping_cents"] == 0 and big["delivery_options"][0]["label"] == "Free shipping"  # over $75

    assert order(client, lines).status_code == 422  # shipping needs an address
    clear_outbox()
    shipped = order(client, lines, shipping_address=ADDRESS).json()
    assert (shipped["delivery"], shipped["shipping_cents"], shipped["total_cents"]) == ("ship", 695, 3695)
    picked = order(client, lines, delivery="pickup").json()
    assert (picked["delivery"], picked["shipping_cents"], picked["total_cents"], picked["shipping_address"]) == ("pickup", 0, 3000, {})
    mails = [e for e in read_outbox() if e["kind"] == "order_confirmation"]
    assert any("Shipping" in m["html"] and "$6.95" in m["html"] for m in mails)
    assert any("Pick up in store" in m["html"] and "ready to pick up" in m["html"] for m in mails)

    # Pickup only.
    client.put(url, json={"ship": False, "flat_cents": 0, "pickup": True}, headers=OWNER)
    assert order(client, lines, shipping_address=ADDRESS).status_code == 422


def test_pickup_ready_email(client: TestClient, store: str) -> None:  # noqa: F811
    client.put(f"/businesses/{store}/shipping", json={"ship": True, "flat_cents": 0, "pickup": True}, headers=OWNER)
    hat = product(client, store, "Hat", 3000)
    placed = order(client, [{"product_id": hat, "quantity": 1}], delivery="pickup").json()
    clear_outbox()
    res = client.patch(f"/businesses/{store}/orders/{placed['id']}", json={"status": "fulfilled"}, headers=OWNER)
    assert res.status_code == 200, res.text
    assert any("ready to pick up" in e["subject"] for e in read_outbox())
