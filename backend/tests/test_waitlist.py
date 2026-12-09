"""Waitlists: joining a full class or sold-out date, offers to the next person in line with seats
held for them, claiming, leaving, expiry, and the team's view."""

from datetime import datetime, timedelta
from zoneinfo import ZoneInfo

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import text

from app.config import get_settings
from app.emails import clear_outbox, read_outbox
from tests.conftest import auth, owner_engine

OWNER = auth("owner@spin.com")
HOST = {"host": "spin.kiki.localhost"}
TZ = ZoneInfo("America/Chicago")
DAY = datetime.now(TZ).date() + timedelta(days=3)
START = datetime(DAY.year, DAY.month, DAY.day, 9, 0, tzinfo=TZ).isoformat()


@pytest.fixture
def studio(client: TestClient) -> dict:
    bid = client.post("/businesses", json={"name": "Spin Club", "slug": "spin", "industry": "fitness", "style": "cycling"}, headers=OWNER).json()["id"]
    url = f"/businesses/{bid}"
    client.put(f"{url}/modules", json={"enabled": ["bookings", "events", "waitlist", "packs"]}, headers=OWNER)
    hours = [{"weekday": d, "opens": "06:00", "closes": "21:00"} for d in range(7)]
    client.put(f"{url}/booking-settings", json={"timezone": "America/Chicago", "slot_minutes": 60, "min_notice_minutes": 0, "max_days_ahead": 30, "hours": hours}, headers=OWNER)
    ride = client.post(f"{url}/services", json={"name": "Sunrise Ride", "duration_minutes": 45, "price_cents": 2500, "capacity": 2}, headers=OWNER).json()
    return {"id": bid, "url": url, "ride": ride}


def book(client: TestClient, studio: dict, who: str, party: int = 1):
    body = {"service_id": studio["ride"]["id"], "start": START, "name": who.title(), "email": f"{who}@mail.com", "party_size": party}
    return client.post("/shop/bookings", params=HOST, json=body)


def join(client: TestClient, studio: dict, who: str, party: int = 1):
    body = {"service_id": studio["ride"]["id"], "start": START, "name": who.title(), "email": f"{who}@mail.com", "party_size": party}
    return client.post("/shop/waitlist", params=HOST, json=body)


def spot(client: TestClient, token: str) -> dict:
    return client.get(f"/shop/waitlist/{token}", params=HOST).json()


def offers() -> dict[str, list[str]]:
    return {e["to"][0]: e["html"] for e in read_outbox() if e["kind"] == "waitlist_offer"}


def test_class_waitlist_offers_hold_and_claim(client: TestClient, studio: dict) -> None:
    assert join(client, studio, "ann").status_code == 409  # room left: just book
    first, second = book(client, studio, "zoe").json(), book(client, studio, "yan").json()
    avail = client.get(f"/shop/services/{studio['ride']['id']}/availability", params={**HOST, "date": DAY.isoformat()}).json()
    assert START not in [s["start"] for s in avail["slots"]] and datetime.fromisoformat(avail["full"][0]) == datetime.fromisoformat(START)

    ann = join(client, studio, "ann").json()
    assert ann["status"] == "waiting" and ann["place"] == 1
    assert join(client, studio, "ann").status_code == 409  # already on it
    ben = join(client, studio, "ben", party=2).json()
    cid = join(client, studio, "cid").json()
    assert spot(client, cid["token"])["place"] == 3
    assert "waitlist_joined" in {e["kind"] for e in read_outbox()}
    clear_outbox()

    # One seat opens: Ann (first) is offered it; Ben's group of 2 doesn't fit and keeps its place.
    assert client.patch(f"{studio['url']}/bookings/{first['id']}", json={"status": "cancelled"}, headers=OWNER).status_code == 200
    assert spot(client, ann["token"])["status"] == "offered" and spot(client, ben["token"])["status"] == "waiting"
    assert list(offers()) == ["ann@mail.com"] and ann["token"] in offers()["ann@mail.com"]
    # The seat is held: nobody else can take it.
    assert book(client, studio, "dan").status_code == 409

    booked = client.post(f"/shop/waitlist/{ann['token']}/book", params=HOST, json={})
    assert booked.status_code == 201, booked.text
    assert booked.json()["name"] == "Ann" and spot(client, ann["token"])["status"] == "booked"
    assert client.post(f"/shop/waitlist/{ann['token']}/book", params=HOST, json={}).status_code == 409  # only once

    # Another seat opens: Cid is offered it, then turns it down; Ben's 2 still don't fit.
    clear_outbox()
    client.patch(f"{studio['url']}/bookings/{second['id']}", json={"status": "cancelled"}, headers=OWNER)
    assert spot(client, cid["token"])["status"] == "offered"
    assert client.post(f"/shop/waitlist/{cid['token']}/leave", params=HOST).json()["status"] == "left"
    assert spot(client, ben["token"])["status"] == "waiting"
    # Ann cancels: now 2 seats are free, and Ben's group gets them.
    client.patch(f"{studio['url']}/bookings/{booked.json()['id']}", json={"status": "cancelled"}, headers=OWNER)
    assert spot(client, ben["token"])["status"] == "offered"

    team = client.get(f"{studio['url']}/waitlist", headers=OWNER).json()
    assert [(e["name"], e["status"]) for e in team] == [("Ann", "booked"), ("Ben", "offered"), ("Cid", "left")]


def test_unclaimed_offers_expire_and_pass_on(client: TestClient, studio: dict, monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(get_settings(), "cron_secret", "s3cret")
    first = book(client, studio, "zoe", party=2).json()
    ann, ben = join(client, studio, "ann").json(), join(client, studio, "ben").json()
    # A seat opens without anyone announcing it (the team made the class bigger): the scheduled job finds it.
    client.put(f"{studio['url']}/services/{studio['ride']['id']}", json={**{k: studio["ride"][k] for k in ("name", "duration_minutes", "price_cents")}, "capacity": 3}, headers=OWNER)
    assert client.post("/cron/run", headers={"X-Cron-Secret": "s3cret"}).json()["waitlist_offers"] == 1
    assert spot(client, ann["token"])["status"] == "offered"
    with owner_engine.begin() as conn:
        conn.execute(text("UPDATE waitlist_entries SET offer_expires_at = now() - interval '1 minute' WHERE token = :t"), {"t": ann["token"]})
    assert client.post(f"/shop/waitlist/{ann['token']}/book", params=HOST, json={}).status_code == 409
    client.post("/cron/run", headers={"X-Cron-Secret": "s3cret"})
    assert spot(client, ann["token"])["status"] == "expired" and spot(client, ben["token"])["status"] == "offered"
    assert first["party_size"] == 2


def test_event_waitlist_claims_through_ticket_checkout(client: TestClient, studio: dict) -> None:
    url = studio["url"]
    event = client.post(f"{url}/events", json={"name": "Charity ride", "venue_name": "Studio", "duration_minutes": 60,
                                              "ticket_types": [{"name": "Rider", "price_cents": 2000}], "max_per_order": 4, "cancel_hours": 1}, headers=OWNER).json()
    start = datetime(DAY.year, DAY.month, DAY.day, 18, 0, tzinfo=TZ).isoformat()
    date = client.post(f"{url}/events/{event['id']}/dates", json={"starts_at": start, "capacity": 2}, headers=OWNER).json()[0]
    tickets = {"session_id": date["id"], "lines": [{"type": "Rider", "quantity": 2}], "name": "Zoe", "email": "zoe@mail.com"}
    order = client.post("/shop/tickets", params=HOST, json=tickets).json()

    ann = client.post("/shop/waitlist", params=HOST, json={"session_id": date["id"], "party_size": 1, "name": "Ann", "email": "ann@mail.com"}).json()
    assert ann["kind"] == "tickets" and ann["ticket_types"][0]["name"] == "Rider" and ann["parent_kind"] == "event"

    # Zoe cancels: 2 seats open; Ann's 1 is held, the other is free for anyone.
    client.post(f"/shop/tickets/{order['order']['id']}/cancel", params={**HOST, "key": order["access_key"]})
    assert spot(client, ann["token"])["status"] == "offered"
    one = {**tickets, "lines": [{"type": "Rider", "quantity": 1}], "name": "Dan", "email": "dan@mail.com"}
    assert client.post("/shop/tickets", params=HOST, json=one).status_code == 201
    assert client.post("/shop/tickets", params=HOST, json=one).status_code == 409  # the last seat is Ann's
    two = {**one, "lines": [{"type": "Rider", "quantity": 2}], "name": "Ann", "email": "ann@mail.com", "waitlist_token": ann["token"]}
    assert client.post("/shop/tickets", params=HOST, json=two).status_code == 409  # her spot is for 1
    mine = client.post("/shop/tickets", params=HOST, json={**two, "lines": [{"type": "Rider", "quantity": 1}]})
    assert mine.status_code == 201, mine.text
    assert spot(client, ann["token"])["status"] == "booked"
    dates = client.get(f"/shop/events/{event['id']}", params=HOST).json()["dates"]
    assert dates[0]["left"] == 0


def test_waitlist_needs_the_module(client: TestClient, studio: dict) -> None:
    book(client, studio, "zoe", party=2)
    client.put(f"{studio['url']}/modules", json={"enabled": ["bookings"]}, headers=OWNER)
    assert join(client, studio, "ann").status_code == 404
    avail = client.get(f"/shop/services/{studio['ride']['id']}/availability", params={**HOST, "date": DAY.isoformat()}).json()
    assert avail["full"] == []


def test_claiming_a_paid_class_takes_payment(client: TestClient, studio: dict) -> None:
    ride = studio["ride"]
    client.put(f"{studio['url']}/services/{ride['id']}", json={**{k: v for k, v in ride.items() if k != "id"}, "pay_mode": "deposit", "deposit_cents": 1000}, headers=OWNER)
    first = book(client, studio, "zoe").json()
    book(client, studio, "yan")
    assert first["paid_cents"] == 1000
    ann = join(client, studio, "ann").json()
    client.patch(f"{studio['url']}/bookings/{first['id']}", json={"status": "cancelled"}, headers=OWNER)
    offered = spot(client, ann["token"])
    assert offered["status"] == "offered" and offered["pay_now_cents"] == 1000
    start = client.post(f"/shop/waitlist/{ann['token']}/pay", params=HOST, json={}).json()
    assert start["required"] is False and start["amount_cents"] == 1000  # local test mode: no card form
    booked = client.post(f"/shop/waitlist/{ann['token']}/book", params=HOST, json={}).json()
    assert booked["paid_cents"] == 1000 and booked["name"] == "Ann"
