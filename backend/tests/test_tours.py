"""Tours & trips on the ticket engine: departures, tickets, seats, check-in, cancelling."""

from datetime import datetime, timedelta
from zoneinfo import ZoneInfo

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import text

from app.emails import read_outbox
from tests.conftest import auth, owner_engine

OWNER = auth("owner@tours.com")
GUIDE = auth("guide@tours.com")
OTHER = auth("leo@other.com")
KIM = {"Authorization": "Bearer dev-customer:kim@mail.com"}
HOST = {"host": "trips.kiki.localhost"}
TZ = ZoneInfo("America/Chicago")

KAYAK = {
    "name": "Sunset kayak tour",
    "summary": "Paddle Lady Bird Lake at golden hour",
    "duration_minutes": 120,
    "meeting_point": "Rowing dock, 2418 Stratford Dr",
    "itinerary": [{"title": "Safety briefing"}, {"title": "Paddle to the bat bridge", "details": "Watch 1.5 million bats"}],
    "includes": ["Kayak", " Life jacket ", "Kayak"],
    "ticket_types": [{"name": "Adult", "price_cents": 4500}, {"name": "Child", "price_cents": 2500, "capacity": 3}],
    "max_per_order": 6,
    "cancel_hours": 24,
}


@pytest.fixture
def trips(client: TestClient) -> dict:
    bid = client.post("/businesses", json={"name": "Trips", "slug": "trips", "industry": "travel"}, headers=OWNER).json()["id"]
    client.post(f"/businesses/{bid}/members", json={"email": "guide@tours.com", "role": "staff"}, headers=OWNER)
    client.put(f"/businesses/{bid}/booking-settings", json={"timezone": "America/Chicago", "slot_minutes": 30, "min_notice_minutes": 0, "max_days_ahead": 60, "hours": []}, headers=OWNER)
    tour = client.post(f"/businesses/{bid}/tours", json=KAYAK, headers=OWNER).json()
    day = datetime.now(TZ).date() + timedelta(days=3)
    start = datetime(day.year, day.month, day.day, 18, 0, tzinfo=TZ).isoformat()
    dep = client.post(f"/businesses/{bid}/tours/{tour['id']}/departures", json={"starts_at": start, "capacity": 8}, headers=OWNER).json()[0]
    return {"id": bid, "tour": tour, "dep": dep, "url": f"/businesses/{bid}"}


def buy(client: TestClient, trips: dict, adults: int, children: int = 0, headers: dict | None = None):
    body = {"session_id": trips["dep"]["id"], "lines": [{"type": "Adult", "quantity": adults}, {"type": "Child", "quantity": children}],
            "name": "Kim Lee", "email": "kim@mail.com", "phone": "512-555-0100"}
    return client.post("/shop/tickets", params=HOST, json=body, headers=headers or {})


def test_tours_are_checked(client: TestClient, trips: dict) -> None:
    assert trips["tour"]["includes"] == ["Kayak", "Life jacket"]
    url = f"{trips['url']}/tours"
    assert client.post(url, json={**KAYAK, "ticket_types": []}, headers=OWNER).status_code == 422
    assert client.post(url, json={**KAYAK, "ticket_types": [{"name": "A", "price_cents": 1}, {"name": "a", "price_cents": 2}]}, headers=OWNER).status_code == 422
    assert client.post(url, json=KAYAK, headers=GUIDE).status_code == 403
    assert client.get("/shop/services", params=HOST).status_code == 404  # travel starts with Tours, not Bookings


def test_repeating_departures(client: TestClient, trips: dict) -> None:
    today = datetime.now(TZ).date()
    first = today + timedelta(days=(7 - today.weekday()) % 7 or 7)  # next Monday
    body = {"first_day": first.isoformat(), "last_day": (first + timedelta(days=13)).isoformat(), "weekdays": [1, 3], "times": ["09:00", "14:00"], "capacity": 12}
    created = client.post(f"{trips['url']}/tours/{trips['tour']['id']}/departures", json=body, headers=OWNER).json()
    assert len(created) == 8  # 2 weeks × (Tue, Thu) × 2 times
    assert created[0]["starts_at"].startswith((first + timedelta(days=1)).isoformat() + "T09:00:00")
    again = client.post(f"{trips['url']}/tours/{trips['tour']['id']}/departures", json=body, headers=OWNER)
    assert again.status_code == 422 or again.json() == []  # never the same departure twice
    too_long = {**body, "last_day": (first + timedelta(days=500)).isoformat()}
    assert client.post(f"{trips['url']}/tours/{trips['tour']['id']}/departures", json=too_long, headers=OWNER).status_code == 422


def test_buying_tickets_never_oversells(client: TestClient, trips: dict) -> None:
    placed = buy(client, trips, 2, 1).json()
    order = placed["order"]
    assert (order["total_cents"], order["quantity"], order["number"]) == (2 * 4500 + 2500, 3, 1001)
    assert len({t["code"] for t in order["tickets"]}) == 3 and all(len(t["code"]) == 8 for t in order["tickets"])
    assert "tickets_confirmed" in [e["kind"] for e in read_outbox()]

    assert buy(client, trips, 7).status_code == 422  # more than 6 per booking
    assert buy(client, trips, 0, 3).status_code == 409  # only 2 child tickets left (limit 3)
    assert buy(client, trips, 5).status_code == 201  # 3 + 5 = 8, full
    assert buy(client, trips, 1).status_code == 409
    detail = client.get(f"/shop/tours/{trips['tour']['id']}", params=HOST).json()
    assert [d["left"] for d in detail["departures"]] == [0] and detail["from_price_cents"] == 2500  # shown as sold out


def test_ticket_page_cancelling_and_cutoff(client: TestClient, trips: dict) -> None:
    placed = buy(client, trips, 2).json()
    oid, key = placed["order"]["id"], placed["access_key"]
    page = client.get(f"/shop/tickets/{oid}", params={**HOST, "key": key}).json()
    assert page["can_cancel"] and page["meeting_point"].startswith("Rowing dock")
    assert client.get(f"/shop/tickets/{oid}", params={**HOST, "key": "nope"}).status_code == 404

    # Inside the 24-hour cutoff, customers can't cancel.
    with owner_engine.begin() as conn:
        conn.execute(text("UPDATE ticket_orders SET starts_at = now() + interval '5 hours' WHERE id = :id"), {"id": oid})
    assert client.post(f"/shop/tickets/{oid}/cancel", params={**HOST, "key": key}).status_code == 409
    with owner_engine.begin() as conn:
        conn.execute(text("UPDATE ticket_orders SET starts_at = now() + interval '3 days' WHERE id = :id"), {"id": oid})
    assert client.post(f"/shop/tickets/{oid}/cancel", params={**HOST, "key": key}).json()["order"]["status"] == "cancelled"
    assert buy(client, trips, 6).status_code == 201  # the seats came back


def test_passenger_list_and_check_in(client: TestClient, trips: dict) -> None:
    order = buy(client, trips, 2).json()["order"]
    code = order["tickets"][0]["code"]
    url = trips["url"]
    manifest = client.get(f"{url}/sessions/{trips['dep']['id']}/manifest", headers=GUIDE).json()
    assert [(m["name"], m["quantity"]) for m in manifest] == [("Kim Lee", 2)]

    first = client.post(f"{url}/tickets/check-in", json={"code": code.lower(), "session_id": trips["dep"]["id"]}, headers=GUIDE).json()
    assert first["ticket"]["checked_in_at"] and first["already"] is False
    assert client.post(f"{url}/tickets/check-in", json={"code": code}, headers=GUIDE).json()["already"] is True
    assert client.post(f"{url}/tickets/check-in", json={"code": code, "undo": True}, headers=GUIDE).json()["ticket"]["checked_in_at"] is None
    assert client.post(f"{url}/tickets/check-in", json={"code": "ZZZZZZZZ"}, headers=GUIDE).status_code == 404
    assert client.post(f"{url}/tickets/check-in", json={"code": code}, headers=OTHER).status_code == 404


def test_cancelling_a_departure_cancels_everyone(client: TestClient, trips: dict) -> None:
    buy(client, trips, 2)
    buy(client, trips, 1, headers=KIM)
    assert client.post(f"{trips['url']}/sessions/{trips['dep']['id']}/cancel", headers=GUIDE).status_code == 403
    assert client.post(f"{trips['url']}/sessions/{trips['dep']['id']}/cancel", headers=OWNER).status_code == 204
    assert [e["kind"] for e in read_outbox()].count("tickets_cancelled") == 2
    assert buy(client, trips, 1).status_code == 409
    assert client.post(f"{trips['url']}/tours/{trips['tour']['id']}/departures", json={"starts_at": "2020-01-01T09:00:00-06:00", "capacity": 5}, headers=OWNER).status_code == 422


def test_seats_cant_drop_below_sold_and_tours_with_bookings_stay(client: TestClient, trips: dict) -> None:
    buy(client, trips, 4)
    dep_url = f"{trips['url']}/departures/{trips['dep']['id']}"
    assert client.patch(dep_url, json={"capacity": 3}, headers=OWNER).status_code == 409
    assert client.patch(dep_url, json={"capacity": 20, "note": "Guide: Sam"}, headers=OWNER).json()["left"] == 16
    assert client.delete(f"{trips['url']}/tours/{trips['tour']['id']}", headers=OWNER).status_code == 409


def test_customers_see_their_trips_and_agencies_stay_apart(client: TestClient, trips: dict) -> None:
    client.post("/shop/account", params=HOST, json={"display_name": "Kim"}, headers=KIM)
    buy(client, trips, 1, headers=KIM)
    assert [m["order"]["parent_name"] for m in client.get("/shop/tickets", params=HOST, headers=KIM).json()] == ["Sunset kayak tour"]
    client.post("/businesses", json={"name": "Other", "slug": "other", "industry": "travel"}, headers=OTHER)
    body = {"session_id": trips["dep"]["id"], "lines": [{"type": "Adult", "quantity": 1}], "name": "x", "email": "x@mail.com"}
    assert client.post("/shop/tickets", params={"host": "other.kiki.localhost"}, json=body).status_code == 404
    assert client.get(f"{trips['url']}/tours", headers=OTHER).status_code == 404
