"""Order emails: who gets what, and that shoppers' text can't inject HTML into them."""

from fastapi.testclient import TestClient

from app.emails import read_outbox
from tests.conftest import auth

OWNER = auth("maya@boutique.com")
HOST = {"host": "mayas.kiki.localhost"}
ADDRESS = {"line1": "1 Main St", "city": "Austin", "postal_code": "78701", "country": "US"}


def setup_store(client: TestClient) -> tuple[str, str]:
    bid = client.post("/businesses", json={"name": "Mayas", "slug": "mayas", "industry": "retail"}, headers=OWNER).json()["id"]
    client.post(f"/businesses/{bid}/members", json={"email": "ana@boutique.com", "role": "admin"}, headers=OWNER)
    client.post(f"/businesses/{bid}/members", json={"email": "sam@boutique.com", "role": "staff"}, headers=OWNER)
    pid = client.post(f"/businesses/{bid}/products", json={"name": "Hat", "price_cents": 2000}, headers=OWNER).json()["id"]
    return bid, pid


def order(client: TestClient, pid: str, name: str = "Kim Lee") -> dict:
    body = {"items": [{"product_id": pid, "quantity": 2}], "email": "kim@mail.com", "name": name, "shipping_address": ADDRESS}
    res = client.post("/shop/checkout", params=HOST, json=body)
    assert res.status_code == 201, res.text
    return res.json()


def test_checkout_emails_the_customer_and_the_owners(client: TestClient) -> None:
    _, pid = setup_store(client)
    order(client, pid)
    sent = {e["kind"]: e for e in read_outbox()}

    confirmation = sent["order_confirmation"]
    assert confirmation["to"] == ["kim@mail.com"]
    assert confirmation["subject"] == "Order #1001 confirmed – Mayas"
    assert "$40.00" in confirmation["html"] and "http://mayas.kiki.localhost:3000" in confirmation["html"]

    # Owners and admins hear about it; staff don't.
    assert sent["new_order"]["to"] == ["ana@boutique.com", "maya@boutique.com"]


def test_customers_hear_when_an_order_ships_or_is_cancelled(client: TestClient) -> None:
    bid, pid = setup_store(client)
    first, second = order(client, pid), order(client, pid)
    client.patch(f"/businesses/{bid}/orders/{first['id']}", json={"status": "fulfilled"}, headers=OWNER)
    client.patch(f"/businesses/{bid}/orders/{first['id']}", json={"status": "fulfilled"}, headers=OWNER)  # no change, no email
    client.patch(f"/businesses/{bid}/orders/{second['id']}", json={"status": "cancelled"}, headers=OWNER)

    kinds = [e["kind"] for e in read_outbox()]
    assert kinds.count("order_fulfilled") == 1 and kinds.count("order_cancelled") == 1


def test_shopper_text_is_escaped_in_emails(client: TestClient) -> None:
    _, pid = setup_store(client)
    order(client, pid, name='<img src=x onerror="alert(1)"> Kim')
    for email in read_outbox():
        assert "<img src=x" not in email["html"]
        assert "&lt;img src=x" in email["html"]


def test_the_outbox_page_lists_emails(client: TestClient) -> None:
    _, pid = setup_store(client)
    order(client, pid)
    assert len(client.get("/dev/outbox").json()) == 2
    assert client.delete("/dev/outbox").status_code == 204
    assert client.get("/dev/outbox").json() == []
