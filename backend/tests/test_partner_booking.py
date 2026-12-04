"""Partner-operated tours booked inside KIKI: instant (allotment) and on request."""

from datetime import datetime, timedelta
from zoneinfo import ZoneInfo

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import text

from app.emails import read_outbox
from tests.conftest import auth, owner_engine

OWNER = auth("owner@agency.com")
AGENT = auth("agent@agency.com")
HOST = {"host": "agency.kiki.localhost"}
TZ = ZoneInfo("Pacific/Honolulu")

PARTNER = {
    "name": "North Shore snorkel",
    "duration_minutes": 240,
    "ticket_types": [{"name": "Adult", "price_cents": 15900}],
    "operator_name": "Go Tours Hawaii",
    "supplier": "direct",
    "supplier_ref": "Call Leilani 808-555-0199, agent code KIKI10",
    "commission_percent": 20,
    "booking_mode": "request",
    "confirm_hours": 12,
}


@pytest.fixture
def agency(client: TestClient) -> dict:
    bid = client.post("/businesses", json={"name": "Island Travel", "slug": "agency", "industry": "travel"}, headers=OWNER).json()["id"]
    client.post(f"/businesses/{bid}/members", json={"email": "agent@agency.com", "role": "staff"}, headers=OWNER)
    client.put(f"/businesses/{bid}/booking-settings", json={"timezone": "Pacific/Honolulu", "slot_minutes": 30, "min_notice_minutes": 0, "max_days_ahead": 60, "hours": []}, headers=OWNER)
    url = f"/businesses/{bid}"
    tour = client.post(f"{url}/tours", json=PARTNER, headers=OWNER).json()
    day = datetime.now(TZ).date() + timedelta(days=5)
    start = datetime(day.year, day.month, day.day, 8, 0, tzinfo=TZ).isoformat()
    dep = client.post(f"{url}/tours/{tour['id']}/departures", json={"starts_at": start, "capacity": 6}, headers=OWNER).json()[0]
    return {"id": bid, "url": url, "tour": tour, "dep": dep}


def request(client: TestClient, agency: dict, qty: int):
    body = {"session_id": agency["dep"]["id"], "lines": [{"type": "Adult", "quantity": qty}], "name": "Kim Lee", "email": "kim@mail.com"}
    return client.post("/shop/tickets", params=HOST, json=body)


def test_customers_see_the_operator_but_not_the_agency_details(client: TestClient, agency: dict) -> None:
    shown = client.get(f"/shop/tours/{agency['tour']['id']}", params=HOST).json()
    assert (shown["operator_name"], shown["booking_mode"], shown["confirm_hours"]) == ("Go Tours Hawaii", "request", 12)
    assert "supplier_ref" not in shown and "commission_percent" not in shown and "KIKI10" not in str(shown)
    # Your own tours are always instant and have no supplier details.
    own = client.post(f"{agency['url']}/tours", json={**PARTNER, "operator_name": "", "name": "Our walk"}, headers=OWNER).json()
    assert (own["booking_mode"], own["supplier"], own["supplier_ref"]) == ("instant", None, None)


def test_a_request_holds_seats_until_the_team_confirms(client: TestClient, agency: dict) -> None:
    placed = request(client, agency, 4).json()
    order, key = placed["order"], placed["access_key"]
    assert order["status"] == "requested" and order["confirm_by"]
    assert "tickets_requested" in [e["kind"] for e in read_outbox()]
    page = client.get(f"/shop/tickets/{order['id']}", params={**HOST, "key": key}).json()
    assert page["order"]["tickets"] == [] and page["operator_name"] == "Go Tours Hawaii"  # no codes until confirmed
    assert request(client, agency, 3).status_code == 409  # 4 of 6 seats are held

    code = order["tickets"][0]["code"]
    assert client.post(f"{agency['url']}/tickets/check-in", json={"code": code}, headers=AGENT).status_code == 409

    waiting = client.get(f"{agency['url']}/booking-requests", headers=AGENT).json()
    assert [(w["name"], w["supplier_ref"]) for w in waiting] == [("Kim Lee", PARTNER["supplier_ref"])]
    done = client.post(f"{agency['url']}/ticket-orders/{order['id']}/confirm", json={"supplier_confirmation": "GTH-55821"}, headers=AGENT).json()
    assert (done["status"], done["supplier_confirmation"]) == ("confirmed", "GTH-55821")
    email = next(e for e in read_outbox() if e["kind"] == "tickets_confirmed")
    assert "GTH-55821" in email["html"] and code in email["html"]
    assert client.get(f"/shop/tickets/{order['id']}", params={**HOST, "key": key}).json()["order"]["tickets"]
    assert client.post(f"{agency['url']}/ticket-orders/{order['id']}/confirm", json={}, headers=AGENT).status_code == 409


def test_declining_frees_the_seats(client: TestClient, agency: dict) -> None:
    order = request(client, agency, 6).json()["order"]
    declined = client.post(f"{agency['url']}/ticket-orders/{order['id']}/decline", json={"reason": "Boat is full"}, headers=AGENT).json()
    assert (declined["status"], declined["decline_reason"]) == ("declined", "Boat is full")
    assert any(e["kind"] == "tickets_declined" and "Boat is full" in e["html"] for e in read_outbox())
    assert request(client, agency, 6).status_code == 201


def test_unanswered_requests_are_declined_in_time(client: TestClient, agency: dict) -> None:
    placed = request(client, agency, 2).json()
    with owner_engine.begin() as conn:
        conn.execute(text("UPDATE ticket_orders SET confirm_by = now() - interval '1 minute' WHERE id = :id"), {"id": placed["order"]["id"]})
    page = client.get(f"/shop/tickets/{placed['order']['id']}", params={**HOST, "key": placed["access_key"]}).json()
    assert page["order"]["status"] == "declined" and "in time" in page["order"]["decline_reason"]
    assert client.get(f"{agency['url']}/booking-requests", headers=AGENT).json() == []


def test_customers_can_withdraw_a_request(client: TestClient, agency: dict) -> None:
    placed = request(client, agency, 2).json()
    res = client.post(f"/shop/tickets/{placed['order']['id']}/cancel", params={**HOST, "key": placed["access_key"]})
    assert res.json()["order"]["status"] == "cancelled"
    assert client.post(f"/shop/tickets/{placed['order']['id']}/cancel", params={**HOST, "key": placed["access_key"]}).status_code == 409


def test_instant_partner_tours_book_like_your_own(client: TestClient, agency: dict) -> None:
    client.put(f"{agency['url']}/tours/{agency['tour']['id']}", json={**PARTNER, "booking_mode": "instant"}, headers=OWNER)
    order = request(client, agency, 2).json()["order"]
    assert order["status"] == "confirmed" and len(order["tickets"]) == 2
