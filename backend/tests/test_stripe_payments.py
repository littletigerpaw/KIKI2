"""Card payments on the business's own Stripe account (direct charges), with a fake Stripe."""

import itertools
from datetime import datetime, timedelta
from zoneinfo import ZoneInfo

import pytest
from fastapi.testclient import TestClient

from app import payments, stripe_pay
from tests.conftest import auth

OWNER = auth("owner@paid.com")
ADMIN = auth("admin@paid.com")
HOST = {"host": "paid.kiki.localhost"}
TZ = ZoneInfo("America/Chicago")
TOUR = {"name": "Bat bridge cruise", "duration_minutes": 90, "ticket_types": [{"name": "Adult", "price_cents": 5000}], "max_per_order": 6}


class FakeStripe:
    def __init__(self) -> None:
        self.ready = True
        self.intents: dict[str, dict] = {}
        self.ids = itertools.count(1)
        self.fail_capture = False

    def install(self, mp: pytest.MonkeyPatch) -> None:
        mp.setattr(stripe_pay, "enabled", lambda: True)
        mp.setattr(stripe_pay, "create_account", lambda email, name: "acct_test1")
        mp.setattr(stripe_pay, "onboarding_link", lambda acct, refresh, ret: f"https://connect.stripe.com/setup/{acct}?return={ret}")
        mp.setattr(stripe_pay, "account_status", lambda acct: stripe_pay.AccountStatus(self.ready, 0 if self.ready else 2))
        mp.setattr(stripe_pay, "balance", lambda acct: (1200, 300))
        mp.setattr(stripe_pay, "payouts", lambda acct: [{"id": "po_1", "amount_cents": 125000, "arrival_date": 1893456000, "status": "in_transit"}])
        mp.setattr(stripe_pay, "create_intent", self.create)
        mp.setattr(stripe_pay, "get_intent", lambda acct, i: self._intent(i))
        mp.setattr(stripe_pay, "capture", self.capture)
        mp.setattr(stripe_pay, "release", lambda acct, i: self.intents[i].update(status="canceled"))
        mp.setattr(stripe_pay, "refund", self.refund)
        payments._ready.clear()

    def create(self, acct: str, amount: int, fee: int, email: str, description: str, metadata: dict, save_card: bool = False) -> stripe_pay.Intent:
        i = f"pi_{next(self.ids)}"
        self.intents[i] = {"status": "requires_payment_method", "amount": amount, "fee": fee, "metadata": metadata, "acct": acct, "save_card": save_card}
        return self._intent(i, secret=f"{i}_secret")

    def refund(self, acct: str, i: str, amount: int | None = None, key: str | None = None) -> None:
        d = self.intents[i]
        d.setdefault("refunds", []).append((amount, key))
        d["refunded"] = d.get("refunded", 0) + (d["amount"] if amount is None else amount)
        d["status"] = "refunded" if d["refunded"] >= d["amount"] else "partially_refunded"

    def pay(self, i: str) -> None:  # what the customer's browser does with Stripe.js
        self.intents[i]["status"] = "requires_capture"

    def capture(self, acct: str, i: str) -> str:
        if self.fail_capture:
            raise stripe_pay.PaymentError("Your card was declined.")
        self.intents[i]["status"] = "succeeded"
        return "Visa •••• 4242"

    def _intent(self, i: str, secret: str = "") -> stripe_pay.Intent:
        d = self.intents[i]
        saved = d.get("save_card") and d["status"] != "requires_payment_method"
        return stripe_pay.Intent(i, secret, d["status"], d["amount"], d["metadata"], "cus_1" if saved else None, "pm_1" if saved else None)


@pytest.fixture
def fake(monkeypatch: pytest.MonkeyPatch) -> FakeStripe:
    f = FakeStripe()
    f.install(monkeypatch)
    return f


def _setup(client: TestClient, booking_mode: str = "instant") -> dict:
    bid = client.post("/businesses", json={"name": "Paid Tours", "slug": "paid", "industry": "travel"}, headers=OWNER).json()["id"]
    client.post(f"/businesses/{bid}/members", json={"email": "admin@paid.com", "role": "admin"}, headers=OWNER)
    client.put(f"/businesses/{bid}/booking-settings", json={"timezone": "America/Chicago", "slot_minutes": 30, "min_notice_minutes": 0, "max_days_ahead": 60, "hours": []}, headers=OWNER)
    body = TOUR if booking_mode == "instant" else {**TOUR, "operator_name": "River Co", "supplier": "direct", "booking_mode": "request", "confirm_hours": 24}
    tour = client.post(f"/businesses/{bid}/tours", json=body, headers=OWNER).json()
    day = datetime.now(TZ).date() + timedelta(days=4)
    start = datetime(day.year, day.month, day.day, 19, 0, tzinfo=TZ).isoformat()
    dep = client.post(f"/businesses/{bid}/tours/{tour['id']}/departures", json={"starts_at": start, "capacity": 10}, headers=OWNER).json()[0]
    return {"id": bid, "url": f"/businesses/{bid}", "dep": dep}


def _checkout(biz: dict, qty: int, intent: str | None = None) -> dict:
    body = {"session_id": biz["dep"]["id"], "lines": [{"type": "Adult", "quantity": qty}], "name": "Kim Lee", "email": "kim@mail.com"}
    return {**body, "payment_intent_id": intent} if intent else body


def _connect(client: TestClient, biz: dict) -> None:
    link = client.post(f"{biz['url']}/payments/setup", headers=OWNER)
    assert link.status_code == 200 and link.json()["url"].startswith("https://connect.stripe.com/")


def test_setting_up_payments(client: TestClient, fake: FakeStripe) -> None:
    biz = _setup(client)
    assert client.get(f"{biz['url']}/payments", headers=OWNER).json()["connected"] is False
    assert client.post(f"{biz['url']}/payments/setup", headers=ADMIN).status_code == 403  # owners only
    fake.ready = False
    _connect(client, biz)
    st = client.get(f"{biz['url']}/payments", headers=ADMIN).json()
    assert (st["connected"], st["ready"], st["needs_info"]) == (True, False, 2)
    # Not ready yet: checkout stays in test mode locally.
    assert client.post("/shop/tickets/pay", params=HOST, json=_checkout(biz, 1)).json()["required"] is False
    fake.ready = True
    st = client.get(f"{biz['url']}/payments", headers=OWNER).json()
    assert (st["ready"], st["balance_available_cents"], st["fee_percent"]) == (True, 1200, 2.0)
    assert st["payouts"] == [{"amount_cents": 125000, "arrival_date": "2030-01-01", "status": "in_transit"}]


def test_paying_for_an_instant_tour(client: TestClient, fake: FakeStripe) -> None:
    biz = _setup(client)
    _connect(client, biz)
    start = client.post("/shop/tickets/pay", params=HOST, json=_checkout(biz, 2)).json()
    assert (start["required"], start["amount_cents"], start["stripe_account"]) == (True, 10000, "acct_test1")
    pi = start["payment_intent_id"]
    assert fake.intents[pi]["fee"] == 200  # KIKI's 2%

    assert client.post("/shop/tickets", params=HOST, json=_checkout(biz, 2)).status_code == 402  # no payment
    assert client.post("/shop/tickets", params=HOST, json=_checkout(biz, 2, pi)).status_code == 402  # card not confirmed yet
    fake.pay(pi)
    placed = client.post("/shop/tickets", params=HOST, json=_checkout(biz, 2, pi))
    assert placed.status_code == 201
    order = placed.json()["order"]
    assert (order["status"], order["payment_status"]) == ("confirmed", "captured")
    assert fake.intents[pi]["status"] == "succeeded"
    assert client.post("/shop/tickets", params=HOST, json=_checkout(biz, 2, pi)).status_code in (402, 409)  # can't reuse a payment

    # Cancelling refunds the customer.
    key = placed.json()["access_key"]
    page = client.post(f"/shop/tickets/{order['id']}/cancel", params={**HOST, "key": key})
    assert page.status_code == 200 and fake.intents[pi]["status"] == "refunded"


def test_tampered_payment_is_released(client: TestClient, fake: FakeStripe) -> None:
    biz = _setup(client)
    _connect(client, biz)
    pi = client.post("/shop/tickets/pay", params=HOST, json=_checkout(biz, 1)).json()["payment_intent_id"]
    fake.pay(pi)
    # Paid for 1 ticket, tries to book 3.
    assert client.post("/shop/tickets", params=HOST, json=_checkout(biz, 3, pi)).status_code == 409
    assert fake.intents[pi]["status"] == "canceled"


def test_declined_card_books_nothing(client: TestClient, fake: FakeStripe) -> None:
    biz = _setup(client)
    _connect(client, biz)
    pi = client.post("/shop/tickets/pay", params=HOST, json=_checkout(biz, 6)).json()["payment_intent_id"]
    fake.pay(pi)
    fake.fail_capture = True
    assert client.post("/shop/tickets", params=HOST, json=_checkout(biz, 6, pi)).status_code == 402
    assert fake.intents[pi]["status"] == "canceled"
    fake.fail_capture = False
    # The 6 seats went back (only 10 in total), so someone else can book them.
    pi2 = client.post("/shop/tickets/pay", params=HOST, json=_checkout(biz, 6)).json()["payment_intent_id"]
    fake.pay(pi2)
    assert client.post("/shop/tickets", params=HOST, json=_checkout(biz, 6, pi2)).status_code == 201


def test_requests_hold_the_card_until_decided(client: TestClient, fake: FakeStripe) -> None:
    biz = _setup(client, "request")
    _connect(client, biz)
    orders = []
    for _ in range(2):
        pi = client.post("/shop/tickets/pay", params=HOST, json=_checkout(biz, 1)).json()["payment_intent_id"]
        fake.pay(pi)
        order = client.post("/shop/tickets", params=HOST, json=_checkout(biz, 1, pi)).json()["order"]
        assert (order["status"], order["payment_status"]) == ("requested", "authorized")
        assert fake.intents[pi]["status"] == "requires_capture"  # held, not charged
        orders.append((order["id"], pi))

    (yes, pi_yes), (no, pi_no) = orders
    assert client.post(f"{biz['url']}/ticket-orders/{yes}/confirm", json={}, headers=OWNER).json()["payment_status"] == "captured"
    assert fake.intents[pi_yes]["status"] == "succeeded"
    assert client.post(f"{biz['url']}/ticket-orders/{no}/decline", json={"reason": "Full"}, headers=OWNER).json()["payment_status"] == "canceled"
    assert fake.intents[pi_no]["status"] == "canceled"


def test_store_addresses_get_apple_pay(client: TestClient, fake: FakeStripe, monkeypatch: pytest.MonkeyPatch) -> None:
    from sqlalchemy import text

    from tests.conftest import owner_engine

    registered: list[str] = []
    monkeypatch.setattr(stripe_pay, "register_domain", lambda acct, host: registered.append(host) or True)
    biz = _setup(client)
    with owner_engine.begin() as conn:  # a custom domain (that step is built later)
        conn.execute(text("INSERT INTO domains (id, business_id, hostname, kind, verified, is_primary) VALUES (gen_random_uuid(), :b, 'tours.paid-example.com', 'custom', true, false)"), {"b": biz["id"]})
    _connect(client, biz)
    client.get(f"{biz['url']}/payments", headers=OWNER)
    client.get(f"{biz['url']}/payments", headers=OWNER)
    assert registered == ["tours.paid-example.com"]  # local *.localhost addresses are skipped; each address once


# ---------- Store orders and food orders use the same steps ----------

from tests import test_commerce as shop, test_restaurant as food  # noqa: E402
from tests.test_commerce import store  # noqa: E402,F401  (fixture)
from tests.test_restaurant import osteria  # noqa: E402,F401  (fixture)


def _pay(client: TestClient, fake: FakeStripe, path: str, body: dict, host: dict) -> tuple[str, dict]:
    start = client.post(f"{path}/pay", params=host, json=body)
    assert start.status_code == 200, start.text
    pi = start.json()["payment_intent_id"]
    fake.pay(pi)
    return pi, {**body, "payment_intent_id": pi}


def test_store_checkout_by_card(client: TestClient, fake: FakeStripe, store: str) -> None:
    hat = shop.product(client, store, "Hat", 2000, stock=1)
    assert client.post(f"/businesses/{store}/payments/setup", headers=shop.OWNER).status_code == 200
    body = {"items": [{"product_id": hat, "quantity": 1}], "email": "kim@mail.com", "name": "Kim", "shipping_address": shop.ADDRESS}

    assert client.post("/shop/checkout", params=shop.HOST, json=body).status_code == 402  # card stores need a payment
    pi, paid = _pay(client, fake, "/shop/checkout", body, shop.HOST)
    assert fake.intents[pi]["amount"] == 2000 and fake.intents[pi]["fee"] == 40
    # Two shoppers paid for the last hat: the second is released, never charged.
    pi2, paid2 = _pay(client, fake, "/shop/checkout", body, shop.HOST)
    placed = client.post("/shop/checkout", params=shop.HOST, json=paid)
    assert placed.status_code == 201 and fake.intents[pi]["status"] == "succeeded"
    assert client.post("/shop/checkout", params=shop.HOST, json=paid2).status_code == 409
    assert fake.intents[pi2]["status"] == "canceled"

    # Cancelling refunds the card.
    oid = placed.json()["id"]
    assert client.patch(f"/businesses/{store}/orders/{oid}", json={"status": "cancelled"}, headers=shop.OWNER).status_code == 200
    assert fake.intents[pi]["status"] == "refunded"


def test_store_checkout_declined_card_keeps_the_stock(client: TestClient, fake: FakeStripe, store: str) -> None:
    hat = shop.product(client, store, "Hat", 2000, stock=1)
    client.post(f"/businesses/{store}/payments/setup", headers=shop.OWNER)
    body = {"items": [{"product_id": hat, "quantity": 1}], "email": "kim@mail.com", "name": "Kim", "shipping_address": shop.ADDRESS}
    _, paid = _pay(client, fake, "/shop/checkout", body, shop.HOST)
    fake.fail_capture = True
    assert client.post("/shop/checkout", params=shop.HOST, json=paid).status_code == 402
    assert client.get(f"/shop/products/{hat}", params=shop.HOST).json()["in_stock"] is True


def test_food_order_by_card(client: TestClient, fake: FakeStripe, osteria: dict) -> None:
    client.post(f"{osteria['url']}/payments/setup", headers=food.OWNER)
    body = {"lines": [food.large_pizza(osteria)], "kind": "pickup", "tip_cents": 200, "name": "Kim Lee", "email": "kim@mail.com", "phone": "512-555-0100"}
    pi, paid = _pay(client, fake, "/shop/food-orders", body, food.HOST)
    assert fake.intents[pi]["amount"] == 1800 + 200
    # Changing the tip after paying doesn't sneak through.
    assert client.post("/shop/food-orders", params=food.HOST, json={**paid, "tip_cents": 0}).status_code == 409
    pi, paid = _pay(client, fake, "/shop/food-orders", body, food.HOST)
    placed = client.post("/shop/food-orders", params=food.HOST, json=paid)
    assert placed.status_code == 201 and fake.intents[pi]["status"] == "succeeded"
    oid = placed.json()["order"]["id"]
    assert client.patch(f"{osteria['url']}/food-orders/{oid}", json={"status": "cancelled"}, headers=food.OWNER).status_code == 200
    assert fake.intents[pi]["status"] == "refunded"


def test_gift_card_pays_part_and_the_card_the_rest(client: TestClient, fake: FakeStripe, store: str) -> None:
    hat = shop.product(client, store, "Hat", 2000, stock=3)
    client.post(f"/businesses/{store}/payments/setup", headers=shop.OWNER)
    code = client.post(f"/businesses/{store}/gift-cards", json={"amount_cents": 1500}, headers=shop.OWNER).json()["code"]
    body = {"items": [{"product_id": hat, "quantity": 1}], "email": "kim@mail.com", "name": "Kim", "shipping_address": shop.ADDRESS, "gift_code": code}
    pi, paid = _pay(client, fake, "/shop/checkout", body, shop.HOST)
    assert fake.intents[pi]["amount"] == 500  # $20 hat - $15 gift card
    order = client.post("/shop/checkout", params=shop.HOST, json=paid).json()
    assert (order["gift_cents"], fake.intents[pi]["status"]) == (1500, "succeeded")
    # Fully covered: no card payment at all.
    code2 = client.post(f"/businesses/{store}/gift-cards", json={"amount_cents": 5000}, headers=shop.OWNER).json()["code"]
    start = client.post("/shop/checkout/pay", params=shop.HOST, json={**body, "gift_code": code2}).json()
    assert start["required"] is False and start["amount_cents"] == 0
    assert client.post("/shop/checkout", params=shop.HOST, json={**body, "gift_code": code2}).status_code == 201


def test_paying_an_invoice_by_card(client: TestClient, fake: FakeStripe, store: str) -> None:
    import re

    client.put(f"/businesses/{store}/modules", json={"enabled": ["products", "invoices"]}, headers=shop.OWNER)
    client.post(f"/businesses/{store}/payments/setup", headers=shop.OWNER)
    inv = client.post(f"/businesses/{store}/documents", json={"kind": "invoice", "customer_name": "Dana", "customer_email": "dana@mail.com",
                                                              "lines": [{"description": "Styling session", "quantity": 1, "unit_cents": 12000}]}, headers=shop.OWNER).json()
    link = client.post(f"/businesses/{store}/documents/{inv['id']}/send", headers=shop.OWNER).json()["link"]
    doc_id, key = re.search(r"/doc/([\w-]+)\?key=([\w-]+)", link).groups()
    keyed = {**shop.HOST, "key": key}
    assert client.post(f"/shop/documents/{doc_id}/pay", params=keyed, json={}).status_code == 402  # a card store needs the card payment
    start = client.post(f"/shop/documents/{doc_id}/pay/start", params=keyed).json()
    assert (start["required"], start["amount_cents"]) == (True, 12000) and fake.intents[start["payment_intent_id"]]["fee"] == 240
    fake.pay(start["payment_intent_id"])
    paid = client.post(f"/shop/documents/{doc_id}/pay", params=keyed, json={"payment_intent_id": start["payment_intent_id"]}).json()
    assert paid["status"] == "paid" and fake.intents[start["payment_intent_id"]]["status"] == "succeeded"
    assert client.post(f"/shop/documents/{doc_id}/pay", params=keyed, json={"payment_intent_id": start["payment_intent_id"]}).status_code == 409


# ---------- Payment safety ----------

def test_partial_refunds_card_first_then_gift_card(client: TestClient, fake: FakeStripe, store: str) -> None:
    from app.emails import read_outbox

    mug = shop.product(client, store, "Mug", 2000, stock=5)
    client.post(f"/businesses/{store}/payments/setup", headers=shop.OWNER)
    code = client.post(f"/businesses/{store}/gift-cards", json={"amount_cents": 1000}, headers=shop.OWNER).json()["code"]
    body = {"items": [{"product_id": mug, "quantity": 2}], "email": "kim@mail.com", "name": "Kim", "shipping_address": shop.ADDRESS, "gift_code": code}
    pi, paid = _pay(client, fake, "/shop/checkout", body, shop.HOST)
    order = client.post("/shop/checkout", params=shop.HOST, json=paid).json()
    assert (order["card_label"], order["gift_cents"]) == ("Visa •••• 4242", 1000)  # $40: $10 gift card + $30 card
    url = f"/businesses/{store}/orders/{order['id']}"
    item = order["items"][0]

    assert client.post(f"{url}/refund", json={"amount_cents": 500}, headers=shop.STAFF).status_code == 403
    assert client.post(f"{url}/refund", json={"amount_cents": 99999}, headers=shop.OWNER).status_code == 422
    first = client.post(f"{url}/refund", json={"amount_cents": 2000, "restock": [{"item_id": item["id"], "quantity": 1}], "reason": "One arrived chipped"}, headers=shop.OWNER)
    stock = lambda: next(p for p in client.get(f"/businesses/{store}/products", headers=shop.OWNER).json() if p["id"] == mug)["stock"]  # noqa: E731
    assert stock() == 4  # 5 - 2 sold + 1 back
    assert first.status_code == 200 and first.json()["refunded_cents"] == 2000 and first.json()["status"] == "paid"
    assert fake.intents[pi]["refunds"] == [(2000, f"{order['id']}-1")]  # to the card, with a retry-safe key
    assert "back to your Visa •••• 4242" in [e for e in read_outbox() if e["kind"] == "refund"][0]["html"]
    # Cancelling refunds what's left: $10 more to the card, then $10 to the gift card.
    client.patch(url, json={"status": "cancelled"}, headers=shop.OWNER)
    assert fake.intents[pi]["refunded"] == 3000 and stock() == 5  # the other mug back too, not the first twice
    assert client.get("/shop/gift-cards/balance", params={**shop.HOST, "code": code}).json()["balance_cents"] == 1000
    history = client.get(f"{url}/refunds", headers=shop.OWNER).json()
    assert [(h["to_card_cents"], h["to_gift_cents"]) for h in history] == [(2000, 0), (1000, 1000)]
    assert client.post(f"{url}/refund", json={}, headers=shop.OWNER).status_code == 409  # nothing left


def test_abandoned_payments_are_released(client: TestClient, fake: FakeStripe, store: str) -> None:
    from sqlalchemy import text

    from tests.conftest import owner_engine

    hat = shop.product(client, store, "Hat", 2000, stock=3)
    client.post(f"/businesses/{store}/payments/setup", headers=shop.OWNER)
    body = {"items": [{"product_id": hat, "quantity": 1}], "email": "kim@mail.com", "name": "Kim", "shipping_address": shop.ADDRESS}
    gone, _ = _pay(client, fake, "/shop/checkout", body, shop.HOST)  # approved, then the phone died: no order
    kept, paid = _pay(client, fake, "/shop/checkout", body, shop.HOST)
    client.post("/shop/checkout", params=shop.HOST, json=paid)
    with owner_engine.begin() as conn:
        conn.execute(text("UPDATE payment_attempts SET created_at = now() - interval '1 hour'"))
    client.post("/shop/checkout/pay", params=shop.HOST, json=body)  # the next checkout tidies up
    assert (fake.intents[gone]["status"], fake.intents[kept]["status"]) == ("canceled", "succeeded")


def test_disputes_alert_the_team(client: TestClient, fake: FakeStripe, store: str, monkeypatch: pytest.MonkeyPatch) -> None:
    import stripe

    from app.config import get_settings
    from app.emails import read_outbox

    client.post(f"/businesses/{store}/payments/setup", headers=shop.OWNER)
    monkeypatch.setattr(get_settings(), "stripe_connect_webhook_secret", "whsec_test")
    event = {"type": "charge.dispute.created", "account": "acct_test1",
             "data": {"object": {"amount": 4500, "reason": "fraudulent", "evidence_details": {"due_by": 1893456000}, "metadata": {}}}}
    monkeypatch.setattr(stripe.Webhook, "construct_event", staticmethod(lambda body, sig, secret: event))
    assert client.post("/stripe/webhook", content=b"{}", headers={"stripe-signature": "t=1,v1=x"}).status_code == 204
    alert = [e for e in read_outbox() if e["kind"] == "dispute"][0]
    assert "$45.00" in alert["subject"] and alert["to"] == ["maya@boutique.com"] and "fraudulent" in alert["html"]
