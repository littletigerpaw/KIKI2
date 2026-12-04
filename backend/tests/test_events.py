"""Events & tickets: same engine as tours (dates, seats, check-in, cancelling), plus venues,
online events and no-refund events."""

from datetime import datetime, timedelta
from zoneinfo import ZoneInfo

import pytest
from fastapi.testclient import TestClient

from tests.conftest import auth

OWNER = auth("owner@venue.com")
DOOR = auth("door@venue.com")
HOST = {"host": "venue.kiki.localhost"}
TZ = ZoneInfo("America/Chicago")

JAZZ = {
    "name": "Jazz on the patio",
    "summary": "Live trio under the lights",
    "category": "music",
    "duration_minutes": 150,
    "venue_name": "The Garden Bar",
    "venue_address": "100 Congress Ave, Austin",
    "lineup": ["The Blue Trio", " ", "The Blue Trio"],
    "ticket_types": [{"name": "General", "price_cents": 2500}, {"name": "VIP table", "price_cents": 9000, "capacity": 2}],
    "max_per_order": 8,
    "cancel_hours": 48,
}


@pytest.fixture
def venue(client: TestClient) -> dict:
    bid = client.post("/businesses", json={"name": "Garden Bar", "slug": "venue", "industry": "other"}, headers=OWNER).json()["id"]
    url = f"/businesses/{bid}"
    client.put(f"{url}/modules", json={"enabled": ["events"]}, headers=OWNER)
    client.post(f"{url}/members", json={"email": "door@venue.com", "role": "staff"}, headers=OWNER)
    client.put(f"{url}/booking-settings", json={"timezone": "America/Chicago", "slot_minutes": 30, "min_notice_minutes": 0, "max_days_ahead": 60, "hours": []}, headers=OWNER)
    event = client.post(f"{url}/events", json=JAZZ, headers=OWNER)
    assert event.status_code == 201, event.text
    day = datetime.now(TZ).date() + timedelta(days=5)
    start = datetime(day.year, day.month, day.day, 20, 0, tzinfo=TZ).isoformat()
    date = client.post(f"{url}/events/{event.json()['id']}/dates", json={"starts_at": start, "capacity": 10}, headers=OWNER).json()[0]
    return {"id": bid, "url": url, "event": event.json(), "date": date}


def buy(client: TestClient, venue: dict, general: int, vip: int = 0, session_id: str | None = None):
    body = {"session_id": session_id or venue["date"]["id"], "lines": [{"type": "General", "quantity": general}, {"type": "VIP table", "quantity": vip}],
            "name": "Kim Lee", "email": "kim@mail.com"}
    return client.post("/shop/tickets", params=HOST, json=body)


def test_events_are_checked(client: TestClient, venue: dict) -> None:
    assert venue["event"]["lineup"] == ["The Blue Trio"]
    url = f"{venue['url']}/events"
    assert client.post(url, json={**JAZZ, "venue_name": None, "venue_address": " "}, headers=OWNER).status_code == 422  # where is it?
    assert client.post(url, json={**JAZZ, "venue_name": None, "venue_address": None, "online_url": "https://meet.example.com/x"}, headers=OWNER).status_code == 201
    assert client.post(url, json={**JAZZ, "category": "rave"}, headers=OWNER).status_code == 422
    assert client.post(url, json=JAZZ, headers=DOOR).status_code == 403


def test_store_lists_upcoming_events_and_sells_tickets(client: TestClient, venue: dict) -> None:
    client.post(f"{venue['url']}/events", json={**JAZZ, "name": "No dates yet"}, headers=OWNER)
    listed = client.get("/shop/events", params=HOST).json()
    assert [e["name"] for e in listed] == ["Jazz on the patio"]  # events without dates ahead are hidden
    page = client.get(f"/shop/events/{venue['event']['id']}", params=HOST).json()
    assert (page["from_price_cents"], page["online"], len(page["dates"])) == (2500, False, 1)

    placed = buy(client, venue, 2, 1)
    assert placed.status_code == 201, placed.text
    order = placed.json()["order"]
    assert (order["kind"], order["total_cents"], order["status"]) == ("event", 2 * 2500 + 9000, "confirmed")
    assert buy(client, venue, 0, 2).status_code == 409  # only 1 VIP table left
    left = client.get(f"/shop/events/{venue['event']['id']}", params=HOST).json()["dates"][0]
    assert (left["left"], left["left_by_type"]["VIP table"]) == (7, 1)

    key = placed.json()["access_key"]
    ticket = client.get(f"/shop/tickets/{order['id']}", params={**HOST, "key": key}).json()
    assert ticket["meeting_point"] == "The Garden Bar, 100 Congress Ave, Austin" and ticket["cancel_hours"] == 48

    # The door checks guests in from the guest list.
    code = order["tickets"][0]["code"]
    assert client.post(f"{venue['url']}/tickets/check-in", json={"code": code}, headers=DOOR).json()["parent_name"] == "Jazz on the patio"
    assert len(client.get(f"{venue['url']}/sessions/{venue['date']['id']}/manifest", headers=DOOR).json()) == 1


def test_online_link_only_on_confirmed_tickets_and_no_refund_events(client: TestClient, venue: dict) -> None:
    online = client.post(f"{venue['url']}/events", json={**JAZZ, "name": "Online masterclass", "venue_name": None, "venue_address": None,
                                                         "online_url": "https://meet.example.com/class", "cancel_hours": -1}, headers=OWNER).json()
    day = datetime.now(TZ).date() + timedelta(days=10)
    date = client.post(f"{venue['url']}/events/{online['id']}/dates", json={"starts_at": datetime(day.year, day.month, day.day, 18, 0, tzinfo=TZ).isoformat(), "capacity": 50}, headers=OWNER).json()[0]
    shown = client.get(f"/shop/events/{online['id']}", params=HOST).json()
    assert shown["online"] is True and "meet.example.com" not in str(shown)

    placed = buy(client, venue, 1, session_id=date["id"]).json()
    page = client.get(f"/shop/tickets/{placed['order']['id']}", params={**HOST, "key": placed["access_key"]}).json()
    assert page["online_url"] == "https://meet.example.com/class" and page["can_cancel"] is False
    assert client.post(f"/shop/tickets/{placed['order']['id']}/cancel", params={**HOST, "key": placed["access_key"]}).status_code == 409


def test_class_series_and_events_with_sales_stay(client: TestClient, venue: dict) -> None:
    today = datetime.now(TZ).date()
    first = today + timedelta(days=1)
    series = {"first_day": first.isoformat(), "last_day": (first + timedelta(days=27)).isoformat(), "weekdays": [1], "times": ["18:30"], "capacity": 12}
    created = client.post(f"{venue['url']}/events/{venue['event']['id']}/dates", json=series, headers=OWNER).json()
    assert len(created) == 4  # four Tuesdays
    buy(client, venue, 1)
    assert client.delete(f"{venue['url']}/events/{venue['event']['id']}", headers=OWNER).status_code == 409
    listed = client.get(f"{venue['url']}/events", headers=OWNER).json()[0]
    assert (listed["dates_ahead"], listed["sold_ahead"]) == (5, 1)
    assert client.patch(f"{venue['url']}/event-dates/{venue['date']['id']}", json={"capacity": 0}, headers=OWNER).status_code == 422
    assert client.patch(f"{venue['url']}/event-dates/{venue['date']['id']}", json={"capacity": 1}, headers=OWNER).status_code == 200


def test_events_need_the_module(client: TestClient, venue: dict) -> None:
    client.put(f"{venue['url']}/modules", json={"enabled": []}, headers=OWNER)
    assert client.get("/shop/events", params=HOST).status_code == 404
    assert buy(client, venue, 1).status_code == 404
