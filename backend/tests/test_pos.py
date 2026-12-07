"""Point of sale: cash with change, gift cards, pay on your phone (QR), card readers (Stripe faked),
cancelling a waiting sale, and pairing readers."""

import re

import pytest
from fastapi.testclient import TestClient

from app import payments, stripe_pay
from app.emails import read_outbox
from tests.conftest import auth

OWNER = auth("owner@counter.com")
STAFF = auth("staff@counter.com")
HOST = {"host": "counter.kiki.localhost"}


@pytest.fixture
def shop(client: TestClient) -> dict:
    bid = client.post("/businesses", json={"name": "Corner Shop", "slug": "counter", "industry": "retail"}, headers=OWNER).json()["id"]
    url = f"/businesses/{bid}"
    client.post(f"{url}/members", json={"email": "staff@counter.com", "role": "staff"}, headers=OWNER)
    mug = client.post(f"{url}/products", json={"name": "Mug", "price_cents": 1800, "stock": 5}, headers=OWNER).json()["id"]
    return {"id": bid, "url": url, "mug": mug}


def sale(client: TestClient, shop: dict, **body):
    base = {"items": [{"product_id": shop["mug"], "quantity": 2}], "custom": [{"name": "Gift wrap", "price_cents": 300}]}
    return client.post(f"{shop['url']}/pos/sales", json={**base, **body}, headers=STAFF)


def stock(client: TestClient, shop: dict) -> int:
    return next(p for p in client.get(f"{shop['url']}/products", headers=OWNER).json() if p["id"] == shop["mug"])["stock"]


def test_cash_sale_with_tip_and_receipt(client: TestClient, shop: dict) -> None:
    quote = client.post(f"{shop['url']}/pos/quote", json={"items": [{"product_id": shop["mug"], "quantity": 2}], "custom": [{"name": "Gift wrap", "price_cents": 300}], "tip_cents": 200}, headers=STAFF).json()
    assert (quote["subtotal_cents"], quote["total_cents"], quote["due_cents"]) == (3900, 4100, 4100)
    assert sale(client, shop, tip_cents=200, cash_given_cents=4000).status_code == 422  # not enough
    done = sale(client, shop, tip_cents=200, cash_given_cents=5000, email="kim@mail.com").json()
    assert (done["status"], done["method"], done["change_cents"]) == ("paid", "cash", 900)
    order = done["order"]
    assert (order["source"], order["status"], order["tip_cents"], order["sold_by"], order["total_cents"]) == ("pos", "delivered", 200, "staff@counter.com", 4100)
    assert sorted(i["name"] for i in order["items"]) == ["Gift wrap", "Mug", "Tip"]
    assert stock(client, shop) == 3
    assert [e for e in read_outbox() if e["kind"] == "pos_receipt"][0]["to"] == ["kim@mail.com"]
    assert client.post(f"{shop['url']}/pos/sales", json={}, headers=STAFF).status_code == 422  # empty sale


def test_gift_card_pays_it_all(client: TestClient, shop: dict) -> None:
    code = client.post(f"{shop['url']}/gift-cards", json={"amount_cents": 10000}, headers=OWNER).json()["code"]
    done = sale(client, shop, gift_code=code).json()
    assert (done["status"], done["method"], done["order"]["gift_cents"], done["due_cents"]) == ("paid", "gift", 3900, 0)


def test_pay_on_your_phone_and_cancelling(client: TestClient, shop: dict) -> None:
    waiting = sale(client, shop, method="phone").json()
    assert waiting["status"] == "waiting" and "/pay/" in waiting["pay_url"]
    assert stock(client, shop) == 3  # held while they pay
    assert waiting["order"]["id"] not in [o["id"] for o in client.get(f"{shop['url']}/orders", headers=OWNER).json()]
    order_id, key = re.search(r"/pay/([\w-]+)\?key=([\w-]+)", waiting["pay_url"]).groups()
    keyed = {**HOST, "key": key}
    page = client.get(f"/shop/pos-pay/{order_id}", params=keyed).json()
    assert (page["due_cents"], page["status"], page["business_name"]) == (3900, "waiting", "Corner Shop")
    assert client.get(f"/shop/pos-pay/{order_id}", params={**HOST, "key": "nope"}).status_code == 404
    assert client.post(f"/shop/pos-pay/{order_id}/start", params=keyed).json()["required"] is False  # test mode
    assert client.post(f"/shop/pos-pay/{order_id}", params=keyed, json={}).json()["status"] == "paid"
    assert client.get(f"{shop['url']}/pos/sales/{order_id}", headers=STAFF).json()["status"] == "paid"

    code = client.post(f"{shop['url']}/gift-cards", json={"amount_cents": 1000}, headers=OWNER).json()["code"]
    second = sale(client, shop, method="phone", gift_code=code).json()
    assert stock(client, shop) == 1
    cancelled = client.post(f"{shop['url']}/pos/sales/{second['order']['id']}/cancel", headers=STAFF).json()
    assert cancelled["status"] == "cancelled" and stock(client, shop) == 3
    assert client.get("/shop/gift-cards/balance", params={**HOST, "code": code}).json()["balance_cents"] == 1000
    assert client.post(f"{shop['url']}/pos/sales/{order_id}/cancel", headers=STAFF).status_code == 409  # already paid


def test_card_reader(client: TestClient, shop: dict, monkeypatch: pytest.MonkeyPatch) -> None:
    assert sale(client, shop, method="reader", reader_id="tmr_1").status_code == 409  # no Stripe yet
    from tests.test_stripe_payments import FakeStripe

    FakeStripe().install(monkeypatch)
    state = {"reader": "waiting"}
    sent: list[tuple] = []
    monkeypatch.setattr(stripe_pay, "charge_on_reader", lambda acct, reader, amount, fee, desc, meta, key=None: sent.append((reader, amount, fee)) or "pi_reader")
    monkeypatch.setattr(stripe_pay, "reader_payment", lambda acct, reader, pi: (state["reader"], "Card declined" if state["reader"] == "failed" else None))
    monkeypatch.setattr(stripe_pay, "terminal_location", lambda acct, name, address: "tml_1")
    monkeypatch.setattr(stripe_pay, "register_reader", lambda acct, code, label, loc: {"id": "tmr_1", "label": label, "status": "online", "device_type": "simulated_wisepos_e"})
    payments._ready.clear()
    client.post(f"{shop['url']}/payments/setup", headers=OWNER)

    assert client.post(f"{shop['url']}/pos/readers", json={"registration_code": "simulated-wpe"}, headers=OWNER).status_code == 422  # address needed first
    reader = client.post(f"{shop['url']}/pos/readers", json={"registration_code": "simulated-wpe", "line1": "1 Main St", "city": "Austin", "state": "TX", "postal_code": "78701"}, headers=OWNER)
    assert reader.status_code == 201 and reader.json()["id"] == "tmr_1"
    assert client.post(f"{shop['url']}/pos/readers", json={"registration_code": "x123"}, headers=STAFF).status_code == 403

    assert sale(client, shop, method="reader").status_code == 422  # which reader?
    waiting = sale(client, shop, method="reader", reader_id="tmr_1").json()
    assert waiting["status"] == "waiting" and sent == [("tmr_1", 3900, 78)]
    sid = waiting["order"]["id"]
    state["reader"] = "failed"
    declined = client.get(f"{shop['url']}/pos/sales/{sid}", headers=STAFF).json()
    assert (declined["status"], declined["reason"]) == ("failed", "Card declined")
    monkeypatch.setattr(stripe_pay, "stop_reader", lambda acct, reader, pi: None)
    client.post(f"{shop['url']}/pos/sales/{sid}/retry", headers=STAFF)
    state["reader"] = "succeeded"
    paid = client.get(f"{shop['url']}/pos/sales/{sid}", headers=STAFF).json()
    assert (paid["status"], paid["order"]["status"], paid["method"]) == ("paid", "delivered", "reader")


def test_other_machine_day_summary_refunds_and_online_split(client: TestClient, shop: dict) -> None:
    other = sale(client, shop, method="other", other_ref="SQ-48213").json()
    assert (other["status"], other["method"]) == ("paid", "other")
    cash = sale(client, shop, cash_given_cents=5000, tip_cents=400).json()
    code = client.post(f"{shop['url']}/gift-cards", json={"amount_cents": 1000}, headers=OWNER).json()["code"]
    sale(client, shop, method="phone")  # still waiting: not counted
    split = client.post(f"{shop['url']}/pos/sales", json={"custom": [{"name": "Haircut", "price_cents": 4500}], "gift_code": code, "method": "other"}, headers=STAFF).json()
    assert (split["order"]["gift_cents"], split["due_cents"]) == (1000, 3500)

    day = client.get(f"{shop['url']}/pos/summary", headers=STAFF).json()
    by = {m["method"]: (m["count"], m["total_cents"]) for m in day["by_method"]}
    assert day["count"] == 3 and day["tips_cents"] == 400 and day["cash_in_drawer_cents"] == 4300
    assert by == {"other": (2, 3900 + 3500), "cash": (1, 4300), "gift": (1, 1000)}

    # A refund: stock and gift card back, out of today's totals, into refunds.
    assert client.post(f"{shop['url']}/pos/sales/{cash['order']['id']}/refund", headers=STAFF).status_code == 403
    before = stock(client, shop)
    assert client.post(f"{shop['url']}/pos/sales/{cash['order']['id']}/refund", headers=OWNER).json()["status"] == "cancelled"
    assert stock(client, shop) == before + 2
    day = client.get(f"{shop['url']}/pos/summary", headers=OWNER).json()
    assert (day["count"], day["refunded_cents"], day["cash_in_drawer_cents"]) == (2, 4300, 0)
    assert client.post(f"{shop['url']}/pos/sales/{cash['order']['id']}/refund", headers=OWNER).status_code == 409

    # Online and in-person are listed separately.
    client.post("/shop/checkout", params=HOST, json={"items": [{"product_id": shop["mug"], "quantity": 1}], "email": "kim@mail.com", "name": "Kim",
                                                      "shipping_address": {"line1": "1 Main", "city": "Austin", "postal_code": "78701", "country": "US"}})
    online = client.get(f"{shop['url']}/orders", params={"source": "online"}, headers=OWNER).json()
    in_person = client.get(f"{shop['url']}/orders", params={"source": "pos"}, headers=OWNER).json()
    assert [o["source"] for o in online] == ["online"] and {o["source"] for o in in_person} == {"pos"} and len(in_person) == 3


def test_barcodes_and_skus(client: TestClient, shop: dict) -> None:
    url = f"{shop['url']}/products"
    tee = client.post(url, json={"name": "Tee", "price_cents": 2500, "options": [{"name": "Size", "values": ["S", "M"]}],
                                 "variants": [{"values": ["S"], "stock": 3, "barcode": "0123456789012", "sku": "TEE-S"}, {"values": ["M"], "stock": 2, "sku": "TEE-M"}]}, headers=OWNER).json()
    candle = client.post(url, json={"name": "Candle", "price_cents": 1200, "barcode": "9780201379624", "sku": "CND-1"}, headers=OWNER).json()
    assert candle["barcode"] == "9780201379624" and tee["variants"][0]["sku"] == "TEE-S"
    dup = client.post(url, json={"name": "Copy", "price_cents": 100, "barcode": "9780201379624"}, headers=OWNER)
    assert dup.status_code == 409
    find = lambda code: client.get(f"{shop['url']}/pos/lookup", params={"code": code}, headers=STAFF)  # noqa: E731
    assert (find("0123456789012").json()["name"], find("0123456789012").json()["variant_id"]) == ("Tee (S)", tee["variants"][0]["id"])
    assert find("tee-m").json()["name"] == "Tee (M)"  # SKUs typed in any case
    assert find(" 9780201379624 ").json()["product_id"] == candle["id"]
    assert find("000").status_code == 404


def test_in_store_and_online_are_separate(client: TestClient, shop: dict) -> None:
    from sqlalchemy import text

    from tests.conftest import owner_engine

    url = f"{shop['url']}/products"
    web = client.post(url, json={"name": "E-gift box", "price_cents": 3000, "sell_in_store": False}, headers=OWNER).json()
    counter = client.post(url, json={"name": "Coffee", "price_cents": 400, "sell_online": False, "barcode": "111222333"}, headers=OWNER).json()
    # The website shows only online products; the Register sells only in-store ones.
    shown = [p["name"] for p in client.get("/shop/products", params=HOST).json()]
    assert "E-gift box" in shown and "Coffee" not in shown
    assert client.get(f"/shop/products/{counter['id']}", params=HOST).status_code == 404
    assert client.post(f"{shop['url']}/pos/quote", json={"items": [{"product_id": web["id"], "quantity": 1}]}, headers=STAFF).json()["problems"] == ["That item isn't sold in store"]
    assert client.get(f"{shop['url']}/pos/lookup", params={"code": "111222333"}, headers=STAFF).json()["name"] == "Coffee"

    # Staff set to the online store can't use the Register.
    staff_id = next(m["user_id"] for m in client.get(f"{shop['url']}/members", headers=OWNER).json() if m["email"] == "staff@counter.com")
    assert client.put(f"{shop['url']}/members/{staff_id}/workspace", json={"workspace": "online"}, headers=STAFF).status_code == 403
    assert client.put(f"{shop['url']}/members/{staff_id}/workspace", json={"workspace": "online"}, headers=OWNER).json()["workspace"] == "online"
    assert client.get(f"/businesses/{shop['id']}", headers=STAFF).json()["workspace"] == "online"
    assert sale(client, shop).status_code == 403
    client.put(f"{shop['url']}/members/{staff_id}/workspace", json={"workspace": "in_store"}, headers=OWNER)
    assert sale(client, shop).status_code == 201

    # In store is on Pro and Premium plans.
    with owner_engine.begin() as conn:
        conn.execute(text("UPDATE businesses SET subscription_status = 'active', plan = 'growth' WHERE id = :b"), {"b": shop["id"]})
    detail = client.get(f"/businesses/{shop['id']}", headers=OWNER).json()
    assert (detail["in_store"], detail["timezone"]) == (False, "America/Chicago")
    assert sale(client, shop).status_code == 402
    with owner_engine.begin() as conn:
        conn.execute(text("UPDATE businesses SET plan = 'pro' WHERE id = :b"), {"b": shop["id"]})
    assert client.get(f"/businesses/{shop['id']}", headers=OWNER).json()["in_store"] is True
    assert sale(client, shop).status_code == 201
