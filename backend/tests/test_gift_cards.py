"""Gift cards: buying one for someone, spending it at every checkout (in full or part), refunds
putting it back, and the team giving out, redeeming and switching off cards."""

from datetime import datetime, timedelta
from zoneinfo import ZoneInfo

import pytest
from fastapi.testclient import TestClient

from app.emails import read_outbox
from tests.conftest import auth

OWNER = auth("owner@gifts.com")
STAFF = auth("staff@gifts.com")
HOST = {"host": "gifts.kiki.localhost"}
ADDRESS = {"line1": "1 Main St", "city": "Austin", "postal_code": "78701", "country": "US"}
TZ = ZoneInfo("America/Chicago")


@pytest.fixture
def shop(client: TestClient) -> dict:
    bid = client.post("/businesses", json={"name": "Gift Shop", "slug": "gifts", "industry": "retail"}, headers=OWNER).json()["id"]
    url = f"/businesses/{bid}"
    client.post(f"{url}/members", json={"email": "staff@gifts.com", "role": "staff"}, headers=OWNER)
    client.put(f"{url}/modules", json={"enabled": ["products", "gift_cards", "events"]}, headers=OWNER)
    candle = client.post(f"{url}/products", json={"name": "Candle", "price_cents": 3000, "stock": 5}, headers=OWNER).json()["id"]
    return {"id": bid, "url": url, "candle": candle}


def buy_card(client: TestClient, amount: int = 5000, **extra: str):
    body = {"amount_cents": amount, "purchaser_name": "Kim Lee", "purchaser_email": "kim@mail.com", "recipient_name": "Ana",
            "recipient_email": "ana@mail.com", "message": "Happy birthday!", **extra}
    return client.post("/shop/gift-cards", params=HOST, json=body)


def checkout(client: TestClient, shop: dict, qty: int, code: str | None):
    body = {"items": [{"product_id": shop["candle"], "quantity": qty}], "email": "ana@mail.com", "name": "Ana", "shipping_address": ADDRESS, "gift_code": code}
    return client.post("/shop/checkout", params=HOST, json=body)


def balance(client: TestClient, code: str) -> int:
    return client.get("/shop/gift-cards/balance", params={**HOST, "code": code}).json()["balance_cents"]


def test_buying_a_gift_card_for_someone(client: TestClient, shop: dict) -> None:
    assert buy_card(client, 100).status_code == 422  # $5 minimum
    bought = buy_card(client).json()
    code = bought["code"]
    assert len(code) == 19 and code.count("-") == 3 and bought["sent_to"] == "ana@mail.com"
    sent = {e["kind"]: e for e in read_outbox()}
    assert code in sent["gift_card"]["html"] and sent["gift_card"]["to"] == ["ana@mail.com"] and "Happy birthday!" in sent["gift_card"]["html"]
    assert sent["gift_card_receipt"]["to"] == ["kim@mail.com"] and code not in sent["gift_card_receipt"]["html"]
    assert balance(client, code.lower().replace("-", " ")) == 5000  # typed loosely still works
    assert client.get("/shop/gift-cards/balance", params={**HOST, "code": "AAAA-BBBB-CCCC-DDDD"}).status_code == 404


def test_spending_in_part_and_in_full_and_refunds(client: TestClient, shop: dict) -> None:
    code = buy_card(client).json()["code"]
    # $60 order, $50 card: the card pays $50, $10 by card (test mode here).
    first = checkout(client, shop, 2, code).json()
    assert (first["total_cents"], first["gift_cents"]) == (6000, 5000) and balance(client, code) == 0
    assert checkout(client, shop, 1, code).status_code == 409  # nothing left
    # Cancelling puts the gift card part back.
    client.patch(f"{shop['url']}/orders/{first['id']}", json={"status": "cancelled"}, headers=OWNER)
    assert balance(client, code) == 5000
    client.patch(f"{shop['url']}/orders/{first['id']}", json={"status": "cancelled"}, headers=OWNER)
    assert balance(client, code) == 5000  # only once
    # A $30 order paid entirely by the card.
    full = checkout(client, shop, 1, code).json()
    assert (full["gift_cents"], balance(client, code)) == (3000, 2000)
    assert checkout(client, shop, 1, "WRONG-CODE-0000-0000").status_code == 404


def test_gift_cards_pay_for_tickets(client: TestClient, shop: dict) -> None:
    url = shop["url"]
    client.put(f"{url}/booking-settings", json={"timezone": "America/Chicago", "slot_minutes": 30, "min_notice_minutes": 0, "max_days_ahead": 60, "hours": []}, headers=OWNER)
    event = client.post(f"{url}/events", json={"name": "Candle workshop", "duration_minutes": 90, "venue_name": "The shop",
                                               "ticket_types": [{"name": "Seat", "price_cents": 4000}]}, headers=OWNER).json()
    day = datetime.now(TZ).date() + timedelta(days=4)
    date = client.post(f"{url}/events/{event['id']}/dates", json={"starts_at": datetime(day.year, day.month, day.day, 18, 0, tzinfo=TZ).isoformat(), "capacity": 10}, headers=OWNER).json()[0]
    code = buy_card(client).json()["code"]
    placed = client.post("/shop/tickets", params=HOST, json={"session_id": date["id"], "lines": [{"type": "Seat", "quantity": 1}], "name": "Ana",
                                                             "email": "ana@mail.com", "gift_code": code}).json()
    assert placed["order"]["gift_cents"] == 4000 and balance(client, code) == 1000
    client.post(f"/shop/tickets/{placed['order']['id']}/cancel", params={**HOST, "key": placed["access_key"]})
    assert balance(client, code) == 5000


def test_team_gives_redeems_and_switches_off_cards(client: TestClient, shop: dict) -> None:
    url = f"{shop['url']}/gift-cards"
    assert client.post(url, json={"amount_cents": 2500}, headers=STAFF).status_code == 403
    given = client.post(url, json={"amount_cents": 2500, "recipient_email": "winner@mail.com", "note": "Raffle prize"}, headers=OWNER).json()
    assert given["source"] == "issued" and "gift_card" in [e["kind"] for e in read_outbox()]
    card = f"{url}/{given['id']}"
    assert client.post(f"{card}/redeem", json={"amount_cents": 3000}, headers=STAFF).status_code == 409  # more than it has
    after = client.post(f"{card}/redeem", json={"amount_cents": 1000, "note": "Candle at the counter"}, headers=STAFF).json()
    assert after["balance_cents"] == 1500 and after["history"][0]["by_email"] == "staff@gifts.com"
    assert client.post(f"{card}/adjust", json={"amount_cents": 500}, headers=OWNER).status_code == 422  # needs a reason
    assert client.post(f"{card}/adjust", json={"amount_cents": 500, "note": "Goodwill"}, headers=OWNER).json()["balance_cents"] == 2000
    client.post(f"{card}/status", json={"status": "disabled"}, headers=OWNER)
    assert checkout(client, shop, 1, given["code"]).status_code == 409
    buy_card(client)
    page = client.get(url, headers=STAFF).json()
    assert (page["sold_cents"], page["active"], page["outstanding_cents"]) == (5000, 1, 5000)  # the switched-off card doesn't count
    assert [c["code"] for c in client.get(url, params={"q": "winner"}, headers=OWNER).json()["cards"]] == [given["code"]]
