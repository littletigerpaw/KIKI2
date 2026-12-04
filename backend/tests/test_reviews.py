"""Reviews: requests sent once a purchase is finished, only real customers can review, the store
shows ratings, the team replies, and hiding needs an allowed reason."""

import re
from datetime import datetime, timedelta
from zoneinfo import ZoneInfo

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import text

from app.config import get_settings
from app.emails import read_outbox
from tests.conftest import auth, owner_engine

OWNER = auth("owner@rev.com")
STAFF = auth("staff@rev.com")
HOST = {"host": "rev.kiki.localhost"}
ADDRESS = {"line1": "1 Main St", "city": "Austin", "postal_code": "78701", "country": "US"}
TZ = ZoneInfo("America/Chicago")


@pytest.fixture
def shop(client: TestClient) -> dict:
    bid = client.post("/businesses", json={"name": "Rev Shop", "slug": "rev", "industry": "retail"}, headers=OWNER).json()["id"]
    url = f"/businesses/{bid}"
    client.post(f"{url}/members", json={"email": "staff@rev.com", "role": "staff"}, headers=OWNER)
    client.put(f"{url}/modules", json={"enabled": ["products", "reviews", "events"]}, headers=OWNER)
    mug = client.post(f"{url}/products", json={"name": "Mug", "price_cents": 1800}, headers=OWNER).json()["id"]
    tea = client.post(f"{url}/products", json={"name": "Tea", "price_cents": 900}, headers=OWNER).json()["id"]
    return {"id": bid, "url": url, "mug": mug, "tea": tea}


def deliver_order(client: TestClient, shop: dict, email: str = "kim@mail.com", name: str = "Kim Lee") -> dict:
    body = {"items": [{"product_id": shop["mug"], "quantity": 1}, {"product_id": shop["tea"], "quantity": 2}], "email": email, "name": name, "shipping_address": ADDRESS}
    order = client.post("/shop/checkout", params=HOST, json=body).json()
    client.patch(f"{shop['url']}/orders/{order['id']}", json={"status": "delivered"}, headers=OWNER)
    return order


def token_for(email: str) -> str:
    sent = [e for e in read_outbox() if e["kind"] == "review_request" and e["to"] == [email]]
    return re.search(r"/review/([\w-]+)", sent[-1]["html"]).group(1)


def test_customers_are_asked_once_and_review_what_they_bought(client: TestClient, shop: dict) -> None:
    deliver_order(client, shop)
    page = client.get(f"{shop['url']}/reviews", headers=STAFF).json()  # opening Reviews sends what's due
    assert page["requests_sent"] == 1
    client.get(f"{shop['url']}/reviews", headers=STAFF)
    assert len([e for e in read_outbox() if e["kind"] == "review_request"]) == 1  # only once
    token = token_for("kim@mail.com")

    ask = client.get(f"/shop/review-requests/{token}", params=HOST).json()
    assert [s["name"] for s in ask["subjects"]] == ["Mug", "Tea"] and ask["done"] is False
    assert client.post(f"/shop/review-requests/{token}", params=HOST, json={"ratings": [{"index": 5, "rating": 5}]}).status_code == 422
    assert client.post(f"/shop/review-requests/{token}", params=HOST, json={"ratings": [{"index": 0, "rating": 6}]}).status_code == 422
    done = client.post(f"/shop/review-requests/{token}", params=HOST, json={"ratings": [
        {"index": 0, "rating": 5, "body": "Love this mug!"}, {"index": 1, "rating": 2, "body": "Tea was stale"}]})
    assert done.status_code == 200 and done.json()["google_review_url"] is None  # average 3.5: not invited
    assert client.post(f"/shop/review-requests/{token}", params=HOST, json={"ratings": [{"index": 0, "rating": 1}]}).status_code == 409
    alert = [e for e in read_outbox() if e["kind"] == "new_review"][0]
    assert alert["to"] == ["owner@rev.com"]

    mug = client.get("/shop/reviews", params={**HOST, "kind": "product", "id": shop["mug"]}).json()
    assert (mug["average"], mug["count"], mug["reviews"][0]["display_name"], mug["reviews"][0]["body"]) == (5.0, 1, "Kim L.", "Love this mug!")
    assert "kim@mail.com" not in str(mug)  # emails are never public
    everything = client.get("/shop/reviews", params=HOST).json()
    assert (everything["average"], everything["count"], everything["stars"]["2"]) == (3.5, 2, 1)
    assert client.get("/shop/review-requests/not-a-token", params=HOST).status_code == 404


def test_old_purchases_arent_asked(client: TestClient, shop: dict) -> None:
    order = deliver_order(client, shop)
    with owner_engine.begin() as conn:
        conn.execute(text("UPDATE orders SET delivered_at = now() - interval '20 days' WHERE id = :o"), {"o": order["id"]})
    assert client.get(f"{shop['url']}/reviews", headers=OWNER).json()["requests_sent"] == 0


def test_replies_hiding_and_google(client: TestClient, shop: dict) -> None:
    client.put(f"{shop['url']}/review-settings", json={"google_review_url": "https://g.page/r/rev-shop/review"}, headers=OWNER)
    deliver_order(client, shop)
    client.get(f"{shop['url']}/reviews", headers=OWNER)
    happy = client.post(f"/shop/review-requests/{token_for('kim@mail.com')}", params=HOST, json={"ratings": [{"index": 0, "rating": 5}, {"index": 1, "rating": 4}]}).json()
    assert happy["google_review_url"] == "https://g.page/r/rev-shop/review"

    team = client.get(f"{shop['url']}/reviews", headers=OWNER).json()
    rid = team["reviews"][0]["id"]
    assert client.post(f"{shop['url']}/reviews/{rid}/reply", json={"reply": "Thank you!"}, headers=STAFF).status_code == 403
    assert client.post(f"{shop['url']}/reviews/{rid}/reply", json={"reply": "Thank you, Kim!"}, headers=OWNER).json()["reply"] == "Thank you, Kim!"
    assert client.post(f"{shop['url']}/reviews/{rid}/hide", json={"reason": "i don't like it"}, headers=OWNER).status_code == 422  # only allowed reasons
    client.post(f"{shop['url']}/reviews/{rid}/hide", json={"reason": "spam"}, headers=OWNER)
    assert client.get("/shop/reviews", params=HOST).json()["count"] == 1
    assert len(client.get(f"{shop['url']}/reviews", params={"show": "unanswered"}, headers=OWNER).json()["reviews"]) == 1
    client.post(f"{shop['url']}/reviews/{rid}/show", headers=OWNER)
    assert client.get("/shop/reviews", params=HOST).json()["count"] == 2


def test_events_are_reviewed_after_they_end(client: TestClient, shop: dict, monkeypatch: pytest.MonkeyPatch) -> None:
    url = shop["url"]
    client.put(f"{url}/booking-settings", json={"timezone": "America/Chicago", "slot_minutes": 30, "min_notice_minutes": 0, "max_days_ahead": 60, "hours": []}, headers=OWNER)
    event = client.post(f"{url}/events", json={"name": "Tea tasting", "duration_minutes": 60, "venue_name": "The shop",
                                               "ticket_types": [{"name": "Seat", "price_cents": 2000}]}, headers=OWNER).json()
    day = datetime.now(TZ).date() + timedelta(days=2)
    date = client.post(f"{url}/events/{event['id']}/dates", json={"starts_at": datetime(day.year, day.month, day.day, 18, 0, tzinfo=TZ).isoformat(), "capacity": 10}, headers=OWNER).json()[0]
    client.post("/shop/tickets", params=HOST, json={"session_id": date["id"], "lines": [{"type": "Seat", "quantity": 2}], "name": "Leo Park", "email": "leo@mail.com"})
    # Not over yet: no request. (The scheduled job needs its secret.)
    monkeypatch.setattr(get_settings(), "cron_secret", "s3cret")
    assert client.post("/cron/review-requests").status_code == 404
    assert client.post("/cron/review-requests", headers={"X-Cron-Secret": "s3cret"}).json()["sent"] == 0
    with owner_engine.begin() as conn:
        conn.execute(text("UPDATE sessions SET starts_at = now() - interval '3 hours', ends_at = now() - interval '2 hours' WHERE id = :s"), {"s": date["id"]})
    assert client.post("/cron/review-requests", headers={"X-Cron-Secret": "s3cret"}).json()["sent"] == 1
    ask = client.get(f"/shop/review-requests/{token_for('leo@mail.com')}", params=HOST).json()
    assert ask["subjects"] == [{"kind": "event", "id": event["id"], "name": "Tea tasting", "image": None}]
