"""Live partner tours: real times from the operator's system, booked there at checkout."""

import uuid
from datetime import date, timedelta

import pytest
from fastapi.testclient import TestClient

from app import live
from app.emails import read_outbox
from app.suppliers import test_operator
from tests.conftest import auth

OWNER = auth("owner@agency.com")
AGENT = auth("agent@agency.com")
HOST = {"host": "agency.kiki.localhost"}

LIVE = {
    "name": "Live snorkel",
    "duration_minutes": 180,
    "ticket_types": [{"name": "Adult", "price_cents": 12000}],
    "operator_name": "Test Snorkel Co",
    "supplier": "test",
    "supplier_ref": "snorkel-123",
    "booking_mode": "live",
}


@pytest.fixture(autouse=True)
def fresh_operator() -> None:
    test_operator.TAKEN.clear()
    test_operator.BOOKINGS.clear()
    live._cache.clear()


@pytest.fixture
def agency(client: TestClient) -> dict:
    bid = client.post("/businesses", json={"name": "Island Travel", "slug": "agency", "industry": "travel"}, headers=OWNER).json()["id"]
    client.post(f"/businesses/{bid}/members", json={"email": "agent@agency.com", "role": "staff"}, headers=OWNER)
    client.put(f"/businesses/{bid}/booking-settings", json={"timezone": "Pacific/Honolulu", "slot_minutes": 30, "min_notice_minutes": 0, "max_days_ahead": 60, "hours": []}, headers=OWNER)
    tour = client.post(f"/businesses/{bid}/tours", json=LIVE, headers=OWNER).json()
    return {"id": bid, "url": f"/businesses/{bid}", "tour": tour}


def detail(client: TestClient, agency: dict) -> dict:
    return client.get(f"/shop/tours/{agency['tour']['id']}", params=HOST).json()


def roomy(client: TestClient, agency: dict, seats: int = 3, days_out: int = 0) -> dict:
    """A departure with at least `seats` seats left at the operator, starting `days_out` days or more from now."""
    after = (date.today() + timedelta(days=days_out)).isoformat()
    return next(d for d in detail(client, agency)["departures"] if d["left"] >= seats and d["starts_at"][:10] >= after)


def slot_ref(agency: dict, departure: dict, product: str = "snorkel-123") -> str:
    """The operator's own id for a departure KIKI shows."""
    slots = test_operator.TestOperator().availability(product, date.today(), date.today() + timedelta(days=30), "Pacific/Honolulu")
    return next(s.ref for s in slots if live.departure_id(uuid.UUID(agency["tour"]["id"]), s.ref) == uuid.UUID(departure["id"]))


def book(client: TestClient, agency: dict, departure: dict, qty: int):
    body = {"session_id": departure["id"], "tour_id": agency["tour"]["id"], "lines": [{"type": "Adult", "quantity": qty}], "name": "Kim", "email": "kim@mail.com"}
    return client.post("/shop/tickets", params=HOST, json=body)


def test_live_needs_a_connected_platform(client: TestClient, agency: dict) -> None:
    url = f"{agency['url']}/tours"
    res = client.post(url, json={**LIVE, "supplier": "bokun"}, headers=OWNER)
    assert res.status_code == 422 and "isn't connected" in res.text
    assert client.post(url, json={**LIVE, "supplier_ref": " "}, headers=OWNER).status_code == 422
    connections = {c["id"]: c["connected"] for c in client.get(f"{agency['url']}/supplier-connections", headers=AGENT).json()}
    assert connections["test"] is True and connections["bokun"] is False and connections["fareharbor"] is False


def test_customers_see_the_operators_real_times(client: TestClient, agency: dict) -> None:
    shown = detail(client, agency)
    assert shown["live_status"] == "ok" and shown["booking_mode"] == "instant"
    first = shown["departures"][0]
    assert first["left"] == test_operator.seats_left("snorkel-123", slot_ref(agency, first))  # straight from the operator
    assert "snorkel-123" not in str(shown)  # the operator's product id stays private


def test_booking_happens_in_the_operators_system(client: TestClient, agency: dict) -> None:
    departure = roomy(client, agency)
    before = departure["left"]
    res = book(client, agency, departure, 1)
    assert res.status_code == 201
    order = res.json()["order"]
    assert order["status"] == "confirmed" and order["supplier_confirmation"].startswith("TEST-")
    assert len(order["tickets"]) == 1
    assert sum(test_operator.TAKEN.values()) == 1  # the seat was taken in the operator's system
    after = next(d for d in detail(client, agency)["departures"] if d["id"] == departure["id"])
    assert after["left"] == before - 1  # the page shows the operator's new count right away
    manifest = client.get(f"{agency['url']}/sessions/{departure['id']}/manifest", headers=AGENT).json()
    assert [m["name"] for m in manifest] == ["Kim"]  # passenger lists work like any tour


def test_sold_out_between_viewing_and_booking(client: TestClient, agency: dict) -> None:
    departure = roomy(client, agency)
    # Someone else books the last seats in the operator's system meanwhile.
    test_operator.TAKEN[("snorkel-123", slot_ref(agency, departure))] = 99
    res = book(client, agency, departure, 1)
    assert res.status_code == 409 and "sold out" in res.json()["detail"]
    assert client.get(f"{agency['url']}/booking-requests", headers=AGENT).json() == []


def test_operator_down_asks_customers_to_try_again(client: TestClient, agency: dict) -> None:
    departure = roomy(client, agency)
    assert book(client, agency, departure, 1).status_code == 201
    client.put(f"{agency['url']}/tours/{agency['tour']['id']}", json={**LIVE, "supplier_ref": "snorkel-123-down"}, headers=OWNER)
    live._cache.clear()
    shown = detail(client, agency)
    assert (shown["live_status"], shown["departures"]) == ("down", [])  # nobody is left waiting for a confirmation
    res = book(client, agency, departure, 1)
    assert res.status_code == 503 and "try again" in res.json()["detail"]
    assert client.get(f"{agency['url']}/booking-requests", headers=AGENT).json() == []


def test_operator_down_can_take_requests_if_the_agency_wants(client: TestClient, agency: dict) -> None:
    departure = roomy(client, agency)
    assert book(client, agency, departure, 1).status_code == 201  # the departure is now known locally
    client.put(f"{agency['url']}/tours/{agency['tour']['id']}", json={**LIVE, "supplier_ref": "snorkel-123-down", "fallback_to_request": True}, headers=OWNER)
    live._cache.clear()
    shown = detail(client, agency)
    assert (shown["live_status"], shown["booking_mode"]) == ("down", "request")
    assert [d["id"] for d in shown["departures"]] == [departure["id"]]
    res = book(client, agency, departure, 2)
    assert res.status_code == 201 and res.json()["order"]["status"] == "requested"
    assert client.get(f"{agency['url']}/booking-requests", headers=AGENT).json()[0]["name"] == "Kim"


def test_operator_fails_while_booking(client: TestClient, agency: dict) -> None:
    client.put(f"{agency['url']}/tours/{agency['tour']['id']}", json={**LIVE, "supplier_ref": "snorkel-flaky"}, headers=OWNER)
    departure = roomy(client, agency)
    res = book(client, agency, departure, 1)
    assert res.status_code == 503 and "haven't been charged" in res.json()["detail"]
    assert client.get(f"{agency['url']}/booking-requests", headers=AGENT).json() == []
    # With requests switched on, the team checks with the operator and confirms instead.
    client.put(f"{agency['url']}/tours/{agency['tour']['id']}", json={**LIVE, "supplier_ref": "snorkel-flaky", "fallback_to_request": True}, headers=OWNER)
    res = book(client, agency, departure, 1)
    assert res.status_code == 201 and res.json()["order"]["status"] == "requested"
    assert any(e["kind"] == "tickets_requested" for e in read_outbox())


def test_cancelling_releases_the_seat_at_the_operator(client: TestClient, agency: dict) -> None:
    departure = roomy(client, agency, days_out=3)  # outside the 24-hour cancellation cutoff
    placed = book(client, agency, departure, 2).json()
    assert sum(test_operator.TAKEN.values()) == 2
    res = client.post(f"/shop/tickets/{placed['order']['id']}/cancel", params={**HOST, "key": placed["access_key"]})
    assert res.json()["order"]["status"] == "cancelled"
    assert sum(test_operator.TAKEN.values()) == 0


def test_sold_out_times_stay_on_the_calendar(client: TestClient, agency: dict) -> None:
    departure = roomy(client, agency)
    test_operator.TAKEN[("snorkel-123", slot_ref(agency, departure))] = 99
    live._cache.clear()
    shown = next(d for d in detail(client, agency)["departures"] if d["id"] == departure["id"])
    assert shown["left"] == 0  # greyed out, not hidden
