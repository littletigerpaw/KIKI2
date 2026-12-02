"""Bookings: free times, no double-booking, team members, groups, closed days, cancelling."""

from datetime import date, datetime, timedelta
from zoneinfo import ZoneInfo

import pytest
from fastapi.testclient import TestClient

from app.emails import read_outbox
from tests.conftest import auth

OWNER = auth("glow@salon.com")
STAFF = auth("ana@salon.com")
OTHER = auth("leo@luna.com")
KIM = {"Authorization": "Bearer dev-customer:kim@mail.com"}
HOST = {"host": "glow.kiki.localhost"}
TZ = ZoneInfo("America/Chicago")
DAY = datetime.now(TZ).date() + timedelta(days=2)  # always in the future


def at(hour: int, minute: int = 0, day: date = DAY) -> str:
    return datetime(day.year, day.month, day.day, hour, minute, tzinfo=TZ).isoformat()


@pytest.fixture
def salon(client: TestClient) -> dict:
    bid = client.post("/businesses", json={"name": "Glow", "slug": "glow", "industry": "beauty"}, headers=OWNER).json()["id"]
    ana = client.post(f"/businesses/{bid}/members", json={"email": "ana@salon.com", "role": "staff"}, headers=OWNER).json()["user_id"]
    client.patch("/me", json={"display_name": "Ana Lopez"}, headers=STAFF)
    owner = client.get("/me", headers=OWNER).json()["id"]
    settings = {
        "timezone": "America/Chicago", "slot_minutes": 30, "min_notice_minutes": 60, "max_days_ahead": 30,
        "hours": [{"weekday": d, "opens": "09:00", "closes": "12:00"} for d in range(7)],
        "closures": [{"day": (DAY + timedelta(days=1)).isoformat(), "reason": "Holiday"}],
    }
    assert client.put(f"/businesses/{bid}/booking-settings", json=settings, headers=OWNER).status_code == 200
    svc = f"/businesses/{bid}/services"
    cut = client.post(svc, json={"name": "Haircut", "duration_minutes": 60, "buffer_minutes": 30, "price_cents": 4500, "staff_ids": [ana, owner]}, headers=OWNER).json()
    tour = client.post(svc, json={"name": "Skincare class", "duration_minutes": 60, "price_cents": 2000, "capacity": 3}, headers=OWNER).json()
    return {"id": bid, "ana": ana, "owner": owner, "cut": cut, "tour": tour}


def slots(client: TestClient, service: dict, day: date = DAY) -> list[dict]:
    res = client.get(f"/shop/services/{service['id']}/availability", params={**HOST, "date": day.isoformat()})
    assert res.status_code == 200, res.text
    return res.json()["slots"]


def book(client: TestClient, service: dict, start: str, headers: dict | None = None, **extra):
    body = {"service_id": service["id"], "start": start, "name": "Kim Lee", "email": "kim@mail.com", **extra}
    return client.post("/shop/bookings", params=HOST, json=body, headers=headers or {})


def test_free_times_follow_hours_length_and_closed_days(client: TestClient, salon: dict) -> None:
    times = [s["start"][11:16] for s in slots(client, salon["cut"])]
    assert times == ["09:00", "09:30", "10:00", "10:30", "11:00"]  # a 60-minute cut must end by 12:00
    assert slots(client, salon["cut"], DAY + timedelta(days=1)) == []  # holiday
    assert slots(client, salon["cut"], DAY + timedelta(days=60)) == []  # beyond 30 days ahead
    services = client.get("/shop/services", params=HOST).json()
    cut = next(s for s in services if s["name"] == "Haircut")
    assert sorted(s["name"] for s in cut["staff"]) == ["Ana", "Team member"]  # first names only, never emails
    assert "glow@salon.com" not in str(services)


def test_two_people_cant_book_the_same_team_member(client: TestClient, salon: dict) -> None:
    assert book(client, salon["cut"], at(9), staff_id=salon["ana"]).status_code == 201
    # Ana is busy 9:00-10:30 (60 min + 30 min cleanup), but the owner is still free at 9:00.
    nine = next(s for s in slots(client, salon["cut"]) if s["start"] == at(9))
    assert nine["staff_ids"] == [salon["owner"]]
    assert book(client, salon["cut"], at(9), staff_id=salon["ana"]).status_code == 409
    assert book(client, salon["cut"], at(10), staff_id=salon["ana"]).status_code == 409  # still cleaning up
    assert book(client, salon["cut"], at(10, 30), staff_id=salon["ana"]).status_code == 201

    # "Anyone" takes whoever is free; when everyone's busy the time disappears.
    assert book(client, salon["cut"], at(9)).json()["staff_name"] == "Team member"
    assert all(s["start"] != at(9) for s in slots(client, salon["cut"]))
    assert book(client, salon["cut"], at(9)).status_code == 409


def test_group_classes_have_seats(client: TestClient, salon: dict) -> None:
    assert book(client, salon["tour"], at(10), party_size=2).json()["price_cents"] == 4000
    ten = next(s for s in slots(client, salon["tour"]) if s["start"] == at(10))
    assert ten["seats_left"] == 1
    res = book(client, salon["tour"], at(10), party_size=2)
    assert res.status_code == 409 and "Only 1 spot left" in res.json()["detail"]
    assert book(client, salon["tour"], at(10)).status_code == 201
    assert all(s["start"] != at(10) for s in slots(client, salon["tour"]))
    # A class doesn't take up a stylist.
    assert any(s["start"] == at(10) for s in slots(client, salon["cut"]))
    assert book(client, salon["cut"], at(10), party_size=2).status_code == 422  # appointments are for one


def test_times_must_be_real_free_slots(client: TestClient, salon: dict) -> None:
    assert book(client, salon["cut"], at(9, 15)).status_code == 409  # not on the 30-minute grid
    assert book(client, salon["cut"], at(11, 30)).status_code == 409  # would end after closing
    assert book(client, salon["cut"], at(7)).status_code == 409  # before opening
    assert book(client, salon["cut"], "2026-01-05T09:00:00").status_code == 422  # no time zone
    yesterday = datetime.now(TZ).date() - timedelta(days=1)
    assert book(client, salon["cut"], at(9, day=yesterday)).status_code == 409


def test_customers_see_and_cancel_their_bookings(client: TestClient, salon: dict) -> None:
    client.post("/shop/account", params=HOST, json={"display_name": "Kim"}, headers=KIM)
    booking = book(client, salon["cut"], at(9), headers=KIM, staff_id=salon["ana"]).json()
    kinds = [e["kind"] for e in read_outbox()]
    assert "booking_confirmed" in kinds and "new_booking" in kinds

    mine = client.get("/shop/bookings", params=HOST, headers=KIM).json()
    assert [(b["service_name"], b["staff_name"]) for b in mine] == [("Haircut", "Ana")]
    assert client.post(f"/shop/bookings/{booking['id']}/cancel", params=HOST, headers={"Authorization": "Bearer dev-customer:x@mail.com"}).status_code == 404
    assert client.post(f"/shop/bookings/{booking['id']}/cancel", params=HOST, headers=KIM).json()["status"] == "cancelled"
    assert client.post(f"/shop/bookings/{booking['id']}/cancel", params=HOST, headers=KIM).status_code == 409
    assert any(s["start"] == at(9) and salon["ana"] in s["staff_ids"] for s in slots(client, salon["cut"]))  # free again


def test_team_schedule_and_who_can_change_what(client: TestClient, salon: dict) -> None:
    booking = book(client, salon["cut"], at(9)).json()
    day = client.get(f"/businesses/{salon['id']}/bookings", params={"start": DAY.isoformat()}, headers=STAFF).json()
    assert [b["id"] for b in day] == [booking["id"]] and day[0]["email"] == "kim@mail.com"

    url = f"/businesses/{salon['id']}/bookings/{booking['id']}"
    assert client.patch(url, json={"status": "completed"}, headers=STAFF).json()["status"] == "completed"
    assert client.patch(url, json={"status": "cancelled"}, headers=OWNER).status_code == 200
    assert client.patch(url, json={"status": "confirmed"}, headers=OWNER).status_code == 409  # can't restore

    svc = {"name": "x", "duration_minutes": 30, "price_cents": 0}
    assert client.post(f"/businesses/{salon['id']}/services", json=svc, headers=STAFF).status_code == 403
    outsider = client.get("/me", headers=OTHER).json()["id"]
    assert client.post(f"/businesses/{salon['id']}/services", json={**svc, "staff_ids": [outsider]}, headers=OWNER).status_code == 422
    assert client.get(f"/businesses/{salon['id']}/bookings", params={"start": DAY.isoformat()}, headers=OTHER).status_code == 404


def test_settings_are_checked_and_bookings_need_the_module(client: TestClient, salon: dict) -> None:
    url = f"/businesses/{salon['id']}/booking-settings"
    base = client.get(url, headers=OWNER).json()
    assert client.put(url, json={**base, "timezone": "Mars/Base"}, headers=OWNER).status_code == 422
    overlap = [{"weekday": 0, "opens": "09:00", "closes": "13:00"}, {"weekday": 0, "opens": "12:00", "closes": "15:00"}]
    assert client.put(url, json={**base, "hours": overlap}, headers=OWNER).status_code == 422
    assert client.put(url, json=base, headers=STAFF).status_code == 403

    client.put(f"/businesses/{salon['id']}/modules", json={"enabled": ["products"]}, headers=OWNER)
    assert client.get("/shop/services", params=HOST).status_code == 404
    assert client.get("/public/business", params=HOST).json()["takes_bookings"] is False
