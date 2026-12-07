"""Rentals: hourly, daily and nightly items, never double-booked (with turnover time), gift cards,
cancelling, pickup and return, damage charged to the card on file, waivers and reviews."""

from datetime import datetime, timedelta
from zoneinfo import ZoneInfo

import pytest
from fastapi.testclient import TestClient

from app import payments, stripe_pay
from app.emails import read_outbox
from tests.conftest import auth

OWNER = auth("owner@rent.com")
STAFF = auth("staff@rent.com")
HOST = {"host": "rent.kiki.localhost"}
TZ = ZoneInfo("America/Chicago")
DAY = datetime.now(TZ).date() + timedelta(days=5)
KAYAK = {"name": "Single kayak", "rate_unit": "hour", "price_cents": 2500, "units": 2, "min_length": 1, "max_length": 6,
         "deposit_cents": 20000, "pickup_time": "08:00", "return_time": "18:00", "buffer_minutes": 30, "location": "Dock 3"}
CABIN = {"name": "Lakeside cabin", "rate_unit": "night", "price_cents": 15000, "units": 1, "min_length": 2, "max_length": 14,
         "pickup_time": "15:00", "return_time": "11:00", "cancel_hours": 72}


@pytest.fixture
def shop(client: TestClient) -> dict:
    bid = client.post("/businesses", json={"name": "Lake Rentals", "slug": "rent", "industry": "travel"}, headers=OWNER).json()["id"]
    url = f"/businesses/{bid}"
    client.post(f"{url}/members", json={"email": "staff@rent.com", "role": "staff"}, headers=OWNER)
    client.put(f"{url}/modules", json={"enabled": ["rentals", "gift_cards", "waivers", "reviews"]}, headers=OWNER)
    client.put(f"{url}/booking-settings", json={"timezone": "America/Chicago", "slot_minutes": 30, "min_notice_minutes": 0, "max_days_ahead": 60, "hours": []}, headers=OWNER)
    kayak = client.post(f"{url}/rental-items", json=KAYAK, headers=OWNER).json()
    cabin = client.post(f"{url}/rental-items", json=CABIN, headers=OWNER).json()
    return {"id": bid, "url": url, "kayak": kayak, "cabin": cabin}


def at(hour: int, minute: int = 0, day=DAY) -> str:
    return datetime(day.year, day.month, day.day, hour, minute, tzinfo=TZ).isoformat()


def rent(client: TestClient, item: dict, **body):
    return client.post("/shop/rentals", params=HOST, json={"item_id": item["id"], "name": "Kim Lee", "email": "kim@mail.com", **body})


def test_items_are_checked(client: TestClient, shop: dict) -> None:
    url = f"{shop['url']}/rental-items"
    assert client.post(url, json={**KAYAK, "rate_unit": "week"}, headers=OWNER).status_code == 422
    assert client.post(url, json={**KAYAK, "min_length": 5, "max_length": 2}, headers=OWNER).status_code == 422
    assert client.post(url, json=KAYAK, headers=STAFF).status_code == 403
    assert [i["name"] for i in client.get("/shop/rentals", params=HOST).json()] == ["Single kayak", "Lakeside cabin"]


def test_hourly_kayaks_with_turnover_time(client: TestClient, shop: dict) -> None:
    k = shop["kayak"]
    first = rent(client, k, start=at(10), length=2, quantity=2)
    assert first.status_code == 201, first.text
    r = first.json()["rental"]
    assert (r["total_cents"], r["deposit_cents"], r["ends_at"][11:16]) == (2 * 2 * 2500, 20000, "12:00")
    assert rent(client, k, start=at(11), length=1).status_code == 409  # both out
    assert rent(client, k, start=at(12), length=1).status_code == 409  # being cleaned until 12:30
    assert rent(client, k, start=at(12, 30), length=1).status_code == 201
    times = {s["start"][11:16]: s["left"] for s in client.get(f"/shop/rentals/{k['id']}/times", params={**HOST, "day": DAY.isoformat(), "hours": 1}).json()}
    assert (times["08:00"], times["10:00"], times["12:30"], times["17:00"]) == (2, 0, 1, 2) and "17:30" not in times  # must be back by 18:00
    assert rent(client, k, start=at(9), length=7).status_code == 422  # longer than allowed


def test_nightly_cabin_calendar_gift_card_and_cancelling(client: TestClient, shop: dict) -> None:
    c = shop["cabin"]
    assert rent(client, c, start_date=DAY.isoformat(), length=1).status_code == 422  # 2-night minimum
    code = client.post(f"{shop['url']}/gift-cards", json={"amount_cents": 10000}, headers=OWNER).json()["code"]
    placed = rent(client, c, start_date=DAY.isoformat(), length=3, gift_code=code).json()
    r = placed["rental"]
    assert (r["total_cents"], r["gift_cents"], r["starts_at"][11:16], r["ends_at"][:10]) == (45000, 10000, "15:00", (DAY + timedelta(days=3)).isoformat())
    assert rent(client, c, start_date=(DAY + timedelta(days=1)).isoformat(), length=2).status_code == 409
    days = {d["date"]: d["left"] for d in client.get(f"/shop/rentals/{c['id']}/calendar", params={**HOST, "month": DAY.strftime("%Y-%m"), "length": 2}).json()
            if d["date"] >= DAY.isoformat()}
    assert days[DAY.isoformat()] == 0
    if (DAY + timedelta(days=3)).strftime("%Y-%m") == DAY.strftime("%Y-%m"):
        assert days[(DAY + timedelta(days=3)).isoformat()] == 1  # check-in again the day they check out
    assert "rental_confirmed" in [e["kind"] for e in read_outbox()]

    keyed = {**HOST, "key": placed["access_key"]}
    page = client.get(f"/shop/rental-bookings/{r['id']}", params=keyed).json()
    assert page["can_cancel"] is True and page["cancel_hours"] == 72
    cancelled = client.post(f"/shop/rental-bookings/{r['id']}/cancel", params=keyed).json()
    assert cancelled["rental"]["status"] == "cancelled"
    assert client.get("/shop/gift-cards/balance", params={**HOST, "code": code}).json()["balance_cents"] == 10000
    assert rent(client, c, start_date=(DAY + timedelta(days=1)).isoformat(), length=2).status_code == 201  # free again


def test_pickup_return_damage_waivers_and_reviews(client: TestClient, shop: dict) -> None:
    form = {"name": "Rental agreement", "ask_age": False, "applies_to": [{"kind": "rental", "id": shop["kayak"]["id"]}]}
    client.post(f"{shop['url']}/waiver-forms", json=form, headers=OWNER)
    placed = rent(client, shop["kayak"], start=at(9), length=1, quantity=2).json()
    rid = placed["rental"]["id"]
    page = client.get(f"/shop/rental-bookings/{rid}", params={**HOST, "key": placed["access_key"]}).json()
    assert page["waiver_url"] and "/waiver/" in page["waiver_url"]

    url = f"{shop['url']}/rentals/{rid}"
    assert client.post(f"{url}/damage", json={"amount_cents": 1000, "note": "Scratched hull"}, headers=OWNER).status_code == 409  # not picked up yet
    assert client.post(f"{url}/status", json={"status": "returned"}, headers=STAFF).status_code == 409
    assert client.post(f"{url}/status", json={"status": "out"}, headers=STAFF).json()["status"] == "out"
    assert [x["id"] for x in client.get(f"{shop['url']}/rentals", params={"view": "today"}, headers=STAFF).json()] == [rid]
    assert client.post(f"{url}/status", json={"status": "returned"}, headers=STAFF).json()["status"] == "returned"
    assert client.post(f"{url}/damage", json={"amount_cents": 1500, "note": "Lost a paddle"}, headers=STAFF).status_code == 403
    assert client.post(f"{url}/damage", json={"amount_cents": 25000, "note": "Too much"}, headers=OWNER).status_code == 409
    damaged = client.post(f"{url}/damage", json={"amount_cents": 1500, "note": "Lost a paddle"}, headers=OWNER).json()
    assert (damaged["damage_cents"], damaged["damage_note"]) == (1500, "Lost a paddle")
    # Returned: the customer is asked for a review.
    client.get(f"{shop['url']}/reviews", headers=OWNER)
    assert any(e["kind"] == "review_request" for e in read_outbox())


def test_card_kept_on_file_and_damage_charged_with_stripe(client: TestClient, shop: dict, monkeypatch: pytest.MonkeyPatch) -> None:
    from tests.test_stripe_payments import FakeStripe

    fake = FakeStripe()
    fake.install(monkeypatch)
    charged: list[tuple] = []
    monkeypatch.setattr(stripe_pay, "charge_saved", lambda acct, cus, pm, amount, fee, desc, meta, key=None: charged.append((cus, pm, amount)))
    payments._ready.clear()
    client.post(f"{shop['url']}/payments/setup", headers=OWNER)
    body = {"item_id": shop["kayak"]["id"], "start": at(14), "length": 2, "quantity": 1, "name": "Kim Lee", "email": "kim@mail.com"}
    start = client.post("/shop/rentals/pay", params=HOST, json=body).json()
    assert start["amount_cents"] == 5000 and fake.intents[start["payment_intent_id"]]["save_card"] is True
    fake.pay(start["payment_intent_id"])
    r = client.post("/shop/rentals", params=HOST, json={**body, "payment_intent_id": start["payment_intent_id"]}).json()["rental"]
    assert r["card_on_file"] is True
    client.post(f"{shop['url']}/rentals/{r['id']}/status", json={"status": "out"}, headers=OWNER)
    client.post(f"{shop['url']}/rentals/{r['id']}/damage", json={"amount_cents": 4000, "note": "Cracked seat"}, headers=OWNER)
    assert charged == [("cus_1", "pm_1", 4000)]
