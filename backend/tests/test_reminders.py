"""Reminders: sent once, at the right time, by email (and text only with opt-in), never for
something booked inside the window or cancelled, with the waiver link when someone hasn't signed."""

from datetime import UTC, datetime, timedelta

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import text

from app.config import get_settings
from app.emails import read_outbox
from tests.conftest import auth, owner_engine

OWNER = auth("owner@remind.com")
HOST = {"host": "remind.kiki.localhost"}


@pytest.fixture
def biz(client: TestClient) -> dict:
    bid = client.post("/businesses", json={"name": "Remind Tours", "slug": "remind", "industry": "travel"}, headers=OWNER).json()["id"]
    url = f"/businesses/{bid}"
    client.put(f"{url}/modules", json={"enabled": ["tours", "reminders", "waivers"]}, headers=OWNER)
    client.put(f"{url}/booking-settings", json={"timezone": "America/Chicago", "slot_minutes": 30, "min_notice_minutes": 0, "max_days_ahead": 60, "hours": []}, headers=OWNER)
    tour = client.post(f"{url}/tours", json={"name": "Bat cruise", "duration_minutes": 90, "meeting_point": "Dock 3", "ticket_types": [{"name": "Adult", "price_cents": 3000}]}, headers=OWNER).json()
    return {"id": bid, "url": url, "tour": tour}


def departure(client: TestClient, biz: dict, hours_from_now: float) -> str:
    starts = (datetime.now(UTC) + timedelta(hours=hours_from_now)).replace(microsecond=0)
    return client.post(f"{biz['url']}/tours/{biz['tour']['id']}/departures", json={"starts_at": starts.isoformat(), "capacity": 20}, headers=OWNER).json()[0]["id"]


def book(client: TestClient, session_id: str, booked_hours_ago: float = 72, **extra) -> dict:
    placed = client.post("/shop/tickets", params=HOST, json={"session_id": session_id, "lines": [{"type": "Adult", "quantity": 1}], "name": "Kim Lee",
                                                             "email": "kim@mail.com", **extra}).json()
    with owner_engine.begin() as conn:  # pretend it was booked earlier
        conn.execute(text("UPDATE ticket_orders SET created_at = now() - make_interval(secs => :s) WHERE id = :o"), {"s": booked_hours_ago * 3600, "o": placed["order"]["id"]})
    return placed


def sent(kind: str) -> list[dict]:
    return [e for e in read_outbox() if e["kind"] == kind]


def run(client: TestClient, biz: dict) -> list[dict]:
    return client.get(f"{biz['url']}/reminders", headers=OWNER).json()


def test_email_once_at_the_right_time(client: TestClient, biz: dict) -> None:
    book(client, departure(client, biz, 30))  # 30 hours away: not yet
    assert run(client, biz) == []
    book(client, departure(client, biz, 20))
    log = run(client, biz)
    assert [(r["channel"], r["lead_hours"]) for r in log] == [("email", 24)]
    email = sent("reminder")[0]
    assert "Bat cruise" in email["subject"] and "Dock 3" in email["html"] and "/ticket/" in email["html"]
    run(client, biz)
    assert len(sent("reminder")) == 1  # only once


def test_texts_need_opt_in_and_late_bookings_are_skipped(client: TestClient, biz: dict) -> None:
    dep = departure(client, biz, 1.5)
    book(client, dep, phone="(512) 555-0100")  # no opt-in: email only
    book(client, dep, phone="512-555-0199", sms_ok=True)
    book(client, dep, booked_hours_ago=0.5, phone="512-555-0123", sms_ok=True)  # booked inside both windows: nothing
    run(client, biz)
    texts = sent("sms")
    assert [t["to"] for t in texts] == [["+15125550199"]]
    assert "Remind Tours: reminder, Bat cruise" in texts[0]["text"] and "Reply STOP" in texts[0]["text"]
    assert len(sent("reminder")) == 2


def test_waiver_link_cancelled_and_settings(client: TestClient, biz: dict) -> None:
    client.post(f"{biz['url']}/waiver-forms", json={"name": "Waiver", "ask_age": False, "applies_to": [{"kind": "tour"}]}, headers=OWNER)
    placed = book(client, departure(client, biz, 10))
    cancelled = book(client, departure(client, biz, 11))
    client.post(f"{biz['url']}/ticket-orders/{cancelled['order']['id']}/cancel", headers=OWNER)
    run(client, biz)
    reminders = sent("reminder")
    assert len(reminders) == 1 and "/waiver/" in reminders[0]["html"] and "sign" in reminders[0]["html"].lower()
    assert placed["order"]["id"]
    # Owners choose the timing; empty = off.
    assert client.put(f"{biz['url']}/reminder-settings", json={"email_hours": [100]}, headers=OWNER).status_code == 422
    off = client.put(f"{biz['url']}/reminder-settings", json={"email_hours": [], "sms_hours": []}, headers=OWNER).json()
    assert (off["email_hours"], off["sms_hours"], off["texting_live"]) == ([], [], False)
    book(client, departure(client, biz, 5))
    run(client, biz)
    assert len(sent("reminder")) == 1


def test_scheduled_job(client: TestClient, biz: dict, monkeypatch: pytest.MonkeyPatch) -> None:
    book(client, departure(client, biz, 20))
    assert client.post("/cron/run").status_code == 404
    monkeypatch.setattr(get_settings(), "cron_secret", "s3cret")
    assert client.post("/cron/run", headers={"X-Cron-Secret": "wrong"}).status_code == 404
    assert client.post("/cron/run", headers={"X-Cron-Secret": "s3cret"}).json() == {"reminders": 1, "review_requests": 0, "released_payments": 0, "waitlist_offers": 0, "loyalty_rewards": 0, "cart_reminders": 0, "back_in_stock": 0, "repeat_invoices": 0, "monthly_records": 0, "growth_snapshot": 1}
