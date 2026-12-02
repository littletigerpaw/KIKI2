"""Shipping with tracking: what the owner enters, what the customer sees, and the emails."""

import pytest
from fastapi.testclient import TestClient

from app.emails import read_outbox
from app.tracking import tracking_url
from tests.conftest import auth

OWNER = auth("maya@boutique.com")
STAFF = auth("sam@boutique.com")
KIM = {"Authorization": "Bearer dev-customer:kim@mail.com"}
HOST = {"host": "mayas.kiki.localhost"}
ADDRESS = {"line1": "1 Main St", "city": "Austin", "postal_code": "78701", "country": "US"}


@pytest.fixture
def placed(client: TestClient) -> tuple[str, str]:
    """Kim (signed in) bought a hat at Maya's. Returns (business id, order id)."""
    bid = client.post("/businesses", json={"name": "Mayas", "slug": "mayas", "industry": "retail"}, headers=OWNER).json()["id"]
    client.post(f"/businesses/{bid}/members", json={"email": "sam@boutique.com", "role": "staff"}, headers=OWNER)
    pid = client.post(f"/businesses/{bid}/products", json={"name": "Hat", "price_cents": 2000}, headers=OWNER).json()["id"]
    client.post("/shop/account", params=HOST, json={"display_name": "Kim"}, headers=KIM)
    body = {"items": [{"product_id": pid, "quantity": 1}], "email": "kim@mail.com", "name": "Kim", "shipping_address": ADDRESS}
    return bid, client.post("/shop/checkout", params=HOST, json=body, headers=KIM).json()["id"]


def ship(client: TestClient, bid: str, oid: str, headers: dict = OWNER, **body):
    return client.patch(f"/businesses/{bid}/orders/{oid}", json={"status": "fulfilled", **body}, headers=headers)


def my_order(client: TestClient) -> dict:
    return client.get("/shop/orders", params=HOST, headers=KIM).json()[0]


def test_tracking_links_for_each_carrier() -> None:
    assert tracking_url("usps", "9400 1000 0000", None) == "https://tools.usps.com/go/TrackConfirmAction?tLabels=940010000000"
    assert tracking_url("ups", "1Z999AA1", None) == "https://www.ups.com/track?tracknum=1Z999AA1"
    assert tracking_url("other", None, "https://track.example/abc") == "https://track.example/abc"
    assert tracking_url(None, None, None) is None


def test_the_customer_follows_their_package(client: TestClient, placed: tuple[str, str]) -> None:
    bid, oid = placed
    assert my_order(client)["status"] == "paid" and my_order(client)["tracking_url"] is None

    assert ship(client, bid, oid, headers=STAFF, carrier="ups", tracking_number="1z999aa10123456784").status_code == 200
    mine = my_order(client)
    assert (mine["status"], mine["carrier_name"], mine["tracking_number"]) == ("fulfilled", "UPS", "1Z999AA10123456784")
    assert mine["tracking_url"] == "https://www.ups.com/track?tracknum=1Z999AA10123456784"
    assert mine["shipped_at"] and mine["delivered_at"] is None

    shipped_email = next(e for e in read_outbox() if e["kind"] == "order_fulfilled")
    assert "Track your package" in shipped_email["html"] and "tracknum=1Z999AA10123456784" in shipped_email["html"]

    assert client.patch(f"/businesses/{bid}/orders/{oid}", json={"status": "delivered"}, headers=OWNER).status_code == 200
    mine = my_order(client)
    assert mine["status"] == "delivered" and mine["delivered_at"] and mine["tracking_number"] == "1Z999AA10123456784"
    assert any(e["kind"] == "order_delivered" for e in read_outbox())

    # Delivered orders can't be cancelled.
    assert client.patch(f"/businesses/{bid}/orders/{oid}", json={"status": "cancelled"}, headers=OWNER).status_code == 409


def test_fixing_a_tracking_number_tells_the_customer_again(client: TestClient, placed: tuple[str, str]) -> None:
    bid, oid = placed
    ship(client, bid, oid, carrier="usps", tracking_number="9400111")
    ship(client, bid, oid)  # same status, no new details: nothing changes, no email
    ship(client, bid, oid, carrier="usps", tracking_number="9400222")
    assert my_order(client)["tracking_number"] == "9400222"
    assert [e["kind"] for e in read_outbox()].count("order_fulfilled") == 2


def test_shipping_details_are_checked(client: TestClient, placed: tuple[str, str]) -> None:
    bid, oid = placed
    assert ship(client, bid, oid, tracking_number="9400111").status_code == 422  # which carrier?
    assert ship(client, bid, oid, carrier="ups").status_code == 422  # missing number
    assert ship(client, bid, oid, carrier="ups", tracking_number="<script>").status_code == 422
    assert ship(client, bid, oid, carrier="other").status_code == 422  # needs a link
    assert ship(client, bid, oid, carrier="other", tracking_link="javascript:alert(1)").status_code == 422
    assert ship(client, bid, oid, carrier="other", tracking_link="https://track.example/x").status_code == 200
    assert my_order(client)["tracking_url"] == "https://track.example/x"


def test_shipping_without_tracking_still_works(client: TestClient, placed: tuple[str, str]) -> None:
    bid, oid = placed
    assert ship(client, bid, oid).status_code == 200  # e.g. hand delivery or pickup
    mine = my_order(client)
    assert mine["status"] == "fulfilled" and mine["carrier"] is None and mine["shipped_at"]
