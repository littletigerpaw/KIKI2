"""Sales tax: the business's rate on taxable products (online and in store), after discounts, not on
tips or not-taxable items; the area switches; and the tax report with refunds taken off."""

from datetime import datetime, timedelta
from zoneinfo import ZoneInfo

import pytest
from fastapi.testclient import TestClient

from tests.conftest import auth

OWNER = auth("owner@taxes.com")
HOST = {"host": "taxes.kiki.localhost"}
ADDRESS = {"line1": "1 Main St", "city": "Austin", "postal_code": "78701", "country": "US"}


@pytest.fixture
def shop(client: TestClient) -> dict:
    bid = client.post("/businesses", json={"name": "Tax Shop", "slug": "taxes", "industry": "retail"}, headers=OWNER).json()["id"]
    url = f"/businesses/{bid}"
    client.put(f"{url}/modules", json={"enabled": ["products", "rentals"]}, headers=OWNER)
    candle = client.post(f"{url}/products", json={"name": "Candle", "price_cents": 2000}, headers=OWNER).json()["id"]
    bread = client.post(f"{url}/products", json={"name": "Bread", "price_cents": 1000, "taxable": False}, headers=OWNER).json()["id"]
    client.post(f"{url}/sales", json={"name": "Ten off", "percent_off": 10, "code": "TEN"}, headers=OWNER)
    return {"id": bid, "url": url, "candle": candle, "bread": bread}


def cart(shop: dict, code: str | None = None) -> dict:
    return {"items": [{"product_id": shop["candle"], "quantity": 1}, {"product_id": shop["bread"], "quantity": 1}], "code": code}


def test_tax_on_taxable_products_after_discounts(client: TestClient, shop: dict) -> None:
    assert client.post("/shop/quote", params=HOST, json=cart(shop)).json()["tax_cents"] == 0  # no tax until it's set up
    assert client.put(f"{shop['url']}/tax-settings", json={"rate": "25", "areas": ["products"]}, headers=OWNER).status_code == 422  # over 20%
    s = client.put(f"{shop['url']}/tax-settings", json={"rate": "8.25", "label": "TX sales tax", "areas": ["products"]}, headers=OWNER).json()
    assert (float(s["rate"]), s["label"]) == (8.25, "TX sales tax")
    q = client.post("/shop/quote", params=HOST, json=cart(shop)).json()
    assert (q["tax_cents"], q["total_cents"], q["tax_label"]) == (165, 3165, "TX sales tax")  # 8.25% of the $20 candle only
    q = client.post("/shop/quote", params=HOST, json=cart(shop, "TEN")).json()
    assert (q["discount_cents"], q["tax_cents"], q["total_cents"]) == (300, 149, 2849)  # on $18 of candle after 10% off
    order = client.post("/shop/checkout", params=HOST, json={**cart(shop), "email": "kim@mail.com", "name": "Kim", "shipping_address": ADDRESS}).json()
    assert (order["tax_cents"], order["total_cents"]) == (165, 3165)


def test_in_store_tax_tip_untaxed_and_report(client: TestClient, shop: dict) -> None:
    client.put(f"{shop['url']}/tax-settings", json={"rate": "10", "areas": ["products", "rentals"]}, headers=OWNER)
    t = client.post(f"{shop['url']}/pos/quote", json={"items": [{"product_id": shop["candle"], "quantity": 1}], "custom": [{"name": "Gift wrap", "price_cents": 500}], "tip_cents": 300}, headers=OWNER).json()
    assert (t["tax_cents"], t["total_cents"]) == (250, 2000 + 500 + 250 + 300)  # tax on candle + wrap, not the tip
    sale = client.post(f"{shop['url']}/pos/sales", json={"items": [{"product_id": shop["candle"], "quantity": 1}]}, headers=OWNER).json()
    assert sale["order"]["tax_cents"] == 200

    kayak = client.post(f"{shop['url']}/rental-items", json={"name": "Kayak", "rate_unit": "hour", "price_cents": 2500, "units": 2, "pickup_time": "08:00", "return_time": "18:00"}, headers=OWNER).json()
    client.put(f"{shop['url']}/booking-settings", json={"timezone": "America/Chicago", "slot_minutes": 30, "min_notice_minutes": 0, "max_days_ahead": 60, "hours": []}, headers=OWNER)
    day = datetime.now(ZoneInfo("America/Chicago")).date() + timedelta(days=3)
    rental = client.post("/shop/rentals", params=HOST, json={"item_id": kayak["id"], "start": datetime(day.year, day.month, day.day, 10, tzinfo=ZoneInfo("America/Chicago")).isoformat(),
                                                             "length": 2, "name": "Kim", "email": "kim@mail.com"}).json()["rental"]
    assert (rental["total_cents"], rental["tax_cents"]) == (5500, 500)

    # A half refund gives back half the tax in the report.
    client.post(f"{shop['url']}/orders/{sale['order']['id']}/refund", json={"amount_cents": 1100}, headers=OWNER)
    report = client.get(f"{shop['url']}/tax-report", headers=OWNER).json()
    by = {a["area"]: (a["sales_cents"], a["tax_cents"]) for a in report["areas"]}
    assert by == {"in_store": (1100, 100), "rentals": (5500, 500)} and report["total_tax_cents"] == 600
