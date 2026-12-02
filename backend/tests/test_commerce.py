"""Products, sales, cart pricing, checkout and orders."""

from datetime import UTC, datetime, timedelta

import pytest
from fastapi.testclient import TestClient

from app.pricing import percent_off
from tests.conftest import auth

OWNER = auth("maya@boutique.com")
STAFF = auth("sam@boutique.com")
OTHER_OWNER = auth("leo@luna.com")
HOST = {"host": "mayas.kiki.localhost"}
ADDRESS = {"line1": "1 Main St", "city": "Austin", "region": "TX", "postal_code": "78701", "country": "US"}


def shopper(email: str) -> dict[str, str]:
    return {"Authorization": f"Bearer dev-customer:{email}"}


@pytest.fixture
def store(client: TestClient) -> str:
    """Maya's retail store (Products & checkout is on by default), with Sam on staff."""
    res = client.post("/businesses", json={"name": "Mayas", "slug": "mayas", "industry": "retail"}, headers=OWNER)
    bid = res.json()["id"]
    client.post(f"/businesses/{bid}/members", json={"email": "sam@boutique.com", "role": "staff"}, headers=OWNER)
    return bid


def product(client: TestClient, bid: str, name: str, cents: int, **extra) -> str:
    res = client.post(f"/businesses/{bid}/products", json={"name": name, "price_cents": cents, **extra}, headers=OWNER)
    assert res.status_code == 201, res.text
    return res.json()["id"]


def sale(client: TestClient, bid: str, **body) -> dict:
    res = client.post(f"/businesses/{bid}/sales", json={"name": "Sale", **body}, headers=OWNER)
    assert res.status_code == 201, res.text
    return res.json()


def checkout(client: TestClient, items: list, code: str | None = None, headers: dict | None = None):
    body = {"items": items, "code": code, "email": "kim@mail.com", "name": "Kim", "shipping_address": ADDRESS}
    return client.post("/shop/checkout", params=HOST, json=body, headers=headers or {})


def test_percent_off_rounds_to_the_nearest_cent() -> None:
    assert percent_off(1999, 25) == 1499  # 14.9925 -> 14.99
    assert percent_off(1000, 100) == 0
    assert percent_off(5, 50) == 3  # 2.5 cents rounds up


def test_owner_manages_products_and_shoppers_see_only_active_ones(client: TestClient, store: str) -> None:
    dress = product(client, store, "Linen dress", 8900, category="Dresses", stock=3, image_url="https://img.example/d.jpg")
    product(client, store, "Secret draft", 100, status="draft")

    shown = client.get("/shop/products", params=HOST).json()
    assert [p["name"] for p in shown] == ["Linen dress"]
    assert shown[0]["in_stock"] and shown[0]["sale_price_cents"] is None

    edit = {"name": "Linen dress", "price_cents": 7900, "stock": 0}
    assert client.put(f"/businesses/{store}/products/{dress}", json=edit, headers=OWNER).json()["price_cents"] == 7900
    assert client.get(f"/shop/products/{dress}", params=HOST).json()["in_stock"] is False

    assert client.post(f"/businesses/{store}/products", json={"name": "Bad", "price_cents": -1}, headers=OWNER).status_code == 422
    assert client.post(f"/businesses/{store}/products", json={"name": "Bad", "price_cents": 1, "image_url": "javascript:x"}, headers=OWNER).status_code == 422


def test_staff_can_see_but_not_change_products_or_sales(client: TestClient, store: str) -> None:
    pid = product(client, store, "Hat", 2000)
    assert client.get(f"/businesses/{store}/products", headers=STAFF).status_code == 200
    assert client.put(f"/businesses/{store}/products/{pid}", json={"name": "Hat", "price_cents": 1}, headers=STAFF).status_code == 403
    assert client.post(f"/businesses/{store}/sales", json={"name": "x", "percent_off": 90}, headers=STAFF).status_code == 403


def test_automatic_sales_show_on_the_store_and_the_biggest_one_wins(client: TestClient, store: str) -> None:
    hat = product(client, store, "Hat", 2000)
    scarf = product(client, store, "Scarf", 3000)
    sale(client, store, percent_off=10)  # everything
    sale(client, store, percent_off=25, product_ids=[hat])
    sale(client, store, percent_off=50, starts_at=(datetime.now(UTC) + timedelta(days=1)).isoformat())  # not started
    sale(client, store, percent_off=60, active=False)  # switched off

    prices = {p["name"]: p["sale_price_cents"] for p in client.get("/shop/products", params=HOST).json()}
    assert prices == {"Hat": 1500, "Scarf": 2700}

    q = client.post("/shop/quote", params=HOST, json={"items": [{"product_id": hat, "quantity": 2}, {"product_id": scarf, "quantity": 1}]}).json()
    assert (q["subtotal_cents"], q["discount_cents"], q["total_cents"]) == (5700, 0, 5700)


def test_discount_codes_apply_at_checkout(client: TestClient, store: str) -> None:
    hat = product(client, store, "Hat", 2000)
    scarf = product(client, store, "Scarf", 3000)
    sale(client, store, percent_off=20, code="welcome20")
    sale(client, store, percent_off=50, code="HATS50", product_ids=[hat])
    cart = [{"product_id": hat, "quantity": 1}, {"product_id": scarf, "quantity": 1}]

    q = client.post("/shop/quote", params=HOST, json={"items": cart, "code": "Welcome20"}).json()
    assert (q["discount_cents"], q["total_cents"], q["discount_code"]) == (1000, 4000, "WELCOME20")
    q = client.post("/shop/quote", params=HOST, json={"items": cart, "code": "hats50"}).json()
    assert q["discount_cents"] == 1000  # only the hat
    q = client.post("/shop/quote", params=HOST, json={"items": [cart[1]], "code": "HATS50"}).json()
    assert q["code_error"] and q["discount_cents"] == 0
    assert client.post("/shop/quote", params=HOST, json={"items": cart, "code": "NOPE"}).json()["code_error"] == "This code isn't valid"

    # A duplicate code is refused; a wrong code at checkout stops the order.
    assert client.post(f"/businesses/{store}/sales", json={"name": "x", "percent_off": 5, "code": "WELCOME20"}, headers=OWNER).status_code == 409
    assert checkout(client, cart, code="NOPE").status_code == 422
    order = checkout(client, cart, code="WELCOME20").json()
    assert (order["total_cents"], order["discount_code"], order["status"]) == (4000, "WELCOME20", "paid")


def test_checkout_takes_stock_and_never_oversells(client: TestClient, store: str) -> None:
    hat = product(client, store, "Hat", 2000, stock=2)
    assert checkout(client, [{"product_id": hat, "quantity": 3}]).status_code == 409
    first = checkout(client, [{"product_id": hat, "quantity": 2}])
    assert first.status_code == 201 and first.json()["number"] == 1001
    sold_out = checkout(client, [{"product_id": hat, "quantity": 1}])
    assert sold_out.status_code == 409 and "sold out" in sold_out.json()["detail"]

    # Cancelling puts the items back.
    oid = first.json()["id"]
    assert client.patch(f"/businesses/{store}/orders/{oid}", json={"status": "cancelled"}, headers=STAFF).json()["status"] == "cancelled"
    assert checkout(client, [{"product_id": hat, "quantity": 2}]).json()["number"] == 1002
    assert client.patch(f"/businesses/{store}/orders/{oid}", json={"status": "paid"}, headers=OWNER).status_code == 409


def test_orders_keep_their_price_and_reach_the_customers_account(client: TestClient, store: str) -> None:
    hat = product(client, store, "Hat", 2000)
    client.post("/shop/account", params=HOST, json={"display_name": "Kim"}, headers=shopper("kim@mail.com"))
    checkout(client, [{"product_id": hat, "quantity": 1}], headers=shopper("kim@mail.com"))
    checkout(client, [{"product_id": hat, "quantity": 1}])  # a guest order isn't linked to anyone

    client.put(f"/businesses/{store}/products/{hat}", json={"name": "Big hat", "price_cents": 9999}, headers=OWNER)
    mine = client.get("/shop/orders", params=HOST, headers=shopper("kim@mail.com")).json()
    assert [(o["number"], o["items"][0]["name"], o["items"][0]["unit_price_cents"]) for o in mine] == [(1001, "Hat", 2000)]

    team_view = client.get(f"/businesses/{store}/orders", headers=STAFF).json()
    assert [o["number"] for o in team_view] == [1002, 1001]
    assert client.patch(f"/businesses/{store}/orders/{team_view[0]['id']}", json={"status": "fulfilled"}, headers=STAFF).status_code == 200


def test_stores_never_see_each_others_products_or_orders(client: TestClient, store: str) -> None:
    hat = product(client, store, "Hat", 2000)
    other = client.post("/businesses", json={"name": "Luna", "slug": "luna", "industry": "retail"}, headers=OTHER_OWNER).json()["id"]

    assert client.get(f"/businesses/{store}/products", headers=OTHER_OWNER).status_code == 404
    assert client.get(f"/businesses/{other}/products/{hat}", headers=OTHER_OWNER).status_code == 404
    assert client.put(f"/businesses/{other}/products/{hat}", json={"name": "x", "price_cents": 1}, headers=OTHER_OWNER).status_code == 404
    assert client.get(f"/businesses/{store}/orders", headers=OTHER_OWNER).status_code == 404
    # Maya's product can't be bought through Luna's store.
    body = {"items": [{"product_id": hat, "quantity": 1}], "email": "k@mail.com", "name": "K", "shipping_address": ADDRESS}
    assert client.post("/shop/checkout", params={"host": "luna.kiki.localhost"}, json=body).status_code == 409


def test_store_pages_need_products_switched_on(client: TestClient, store: str) -> None:
    product(client, store, "Hat", 2000)
    assert client.get("/public/business", params=HOST).json()["sells_online"] is True
    client.put(f"/businesses/{store}/modules", json={"enabled": ["bookings"]}, headers=OWNER)
    assert client.get("/public/business", params=HOST).json()["sells_online"] is False
    assert client.get("/shop/products", params=HOST).status_code == 404
    assert checkout(client, [{"product_id": "00000000-0000-0000-0000-000000000000", "quantity": 1}]).status_code == 404


def test_owner_can_rename_the_business(client: TestClient, store: str) -> None:
    assert client.patch(f"/businesses/{store}", json={"name": "Maya & Co"}, headers=OWNER).json()["name"] == "Maya & Co"
    assert client.patch(f"/businesses/{store}", json={"name": "Nope"}, headers=STAFF).status_code == 403
    assert client.get("/public/business", params=HOST).json()["name"] == "Maya & Co"
