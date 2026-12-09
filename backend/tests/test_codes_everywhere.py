"""Discount codes on bookings, tickets and rentals (not just the shop)."""

from fastapi.testclient import TestClient

from tests.test_classes import KIM, MONDAY, OWNER, at, studio  # noqa: F401 (fixture)
from tests.test_classes import HOST as STUDIO
from tests.test_events import HOST as VENUE
from tests.test_events import OWNER as VENUE_OWNER
from tests.test_events import buy, venue  # noqa: F401 (fixture)
from tests.test_rentals import OWNER as RENT_OWNER
from tests.test_rentals import at as rent_at
from tests.test_rentals import rent, shop  # noqa: F401 (fixture)


def code(client: TestClient, url: str, headers: dict, name: str, percent: int, kinds: list[str]):
    return client.post(f"{url}/sales", json={"name": name, "percent_off": percent, "code": name, "applies_to": kinds}, headers=headers)


def test_codes_on_bookings(client: TestClient, studio: dict) -> None:  # noqa: F811
    url = studio["url"]
    assert client.post(f"{url}/sales", json={"name": "Auto", "percent_off": 10, "applies_to": ["bookings"]}, headers=OWNER).status_code == 422  # needs a code
    assert code(client, url, OWNER, "NEWYEAR20", 20, ["bookings"]).status_code == 201
    assert code(client, url, OWNER, "SHOPONLY", 50, ["products"]).status_code == 201

    check = client.post("/shop/discount-codes/check", params=STUDIO, json={"code": "newyear20", "kind": "bookings"})
    assert check.json() == {"code": "NEWYEAR20", "name": "NEWYEAR20", "percent_off": 20}
    bad = client.post("/shop/discount-codes/check", params=STUDIO, json={"code": "SHOPONLY", "kind": "bookings"})
    assert bad.status_code == 422 and "doesn't work on bookings" in bad.json()["detail"]
    assert client.post("/shop/discount-codes/check", params=STUDIO, json={"code": "NOPE", "kind": "bookings"}).status_code == 422

    svc = studio["services"]["Private yoga session"]  # $90, paid with a $50 deposit
    base = {k: v for k, v in svc.items() if k != "id"}
    client.put(f"{url}/services/{svc['id']}", json={**base, "pay_mode": "deposit", "deposit_cents": 8000}, headers=OWNER)
    body = {"service_id": svc["id"], "start": at(MONDAY, 10), "name": "Kim", "email": "kim@mail.com", "discount_code": "newyear20"}
    start = client.post("/shop/bookings/pay", params=STUDIO, json=body).json()
    assert start["amount_cents"] == 7200  # the deposit can't be more than the discounted price
    b = client.post("/shop/bookings", params=STUDIO, json=body, headers=KIM).json()
    assert (b["price_cents"], b["discount_cents"], b["discount_code"], b["paid_cents"]) == (7200, 1800, "NEWYEAR20", 7200)
    assert client.post("/shop/bookings", params=STUDIO, json={**body, "start": at(MONDAY, 12), "discount_code": "SHOPONLY"}).status_code == 422

    # The shop's own checkout doesn't take a bookings-only code.
    product = client.post(f"{url}/products", json={"name": "Yoga mat", "price_cents": 4000, "stock": 5}, headers=OWNER).json()
    q = client.post("/shop/quote", params=STUDIO, json={"items": [{"product_id": product["id"], "quantity": 1}], "code": "NEWYEAR20"}).json()
    assert q["code_error"] == "This code isn't valid" and q["discount_cents"] == 0


def test_codes_on_tickets(client: TestClient, venue: dict) -> None:  # noqa: F811
    assert code(client, venue["url"], VENUE_OWNER, "JAZZFAN", 10, ["tickets"]).status_code == 201
    body = {"session_id": venue["date"]["id"], "lines": [{"type": "General", "quantity": 2}], "name": "Kim", "email": "kim@mail.com", "discount_code": "JAZZFAN"}
    pay = client.post("/shop/tickets/pay", params=VENUE, json=body).json()
    assert pay["amount_cents"] == 4500  # 2 × $25, 10% off
    res = client.post("/shop/tickets", params=VENUE, json=body)
    assert res.status_code == 201, res.text
    order = res.json()["order"]
    assert (order["total_cents"], order["discount_cents"], order["discount_code"]) == (4500, 500, "JAZZFAN")
    assert client.post("/shop/tickets", params=VENUE, json={**body, "discount_code": "WRONG"}).status_code == 422


def test_codes_on_rentals(client: TestClient, shop: dict) -> None:  # noqa: F811
    assert code(client, shop["url"], RENT_OWNER, "LAKE25", 25, ["rentals", "products"]).status_code == 201
    r = rent(client, shop["kayak"], start=rent_at(9), length=2, quantity=1, discount_code="lake25")
    assert r.status_code == 201, r.text
    out = r.json()["rental"]
    assert (out["total_cents"], out["discount_cents"], out["discount_code"]) == (3750, 1250, "LAKE25")  # 2 h × $25, 25% off
