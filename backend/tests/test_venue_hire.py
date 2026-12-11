"""Venue hire: private event requests on the store, the team's list, a quote made from a request, and
the request showing as booked once the quote is accepted."""

import re
from datetime import date, timedelta

from fastapi.testclient import TestClient

from app.emails import read_outbox
from tests.test_events import DOOR, HOST, OWNER, venue  # noqa: F401 (fixture)


def _ask(client: TestClient, **over):
    body = {"name": "Dana Cruz", "email": "Dana@Mail.com", "company": "Acme", "occasion": "corporate",
            "event_date": (date.today() + timedelta(days=30)).isoformat(), "start_time": "19:00", "hours": "4",
            "guests": 60, "budget_cents": 300000, "message": "Holiday party, DJ please", **over}
    return client.post("/shop/venue-hire", params=HOST, json=body)


def test_request_quote_and_booking(client: TestClient, venue: dict) -> None:  # noqa: F811
    url = venue["url"]
    assert client.get("/shop/venue-hire", params=HOST).json()["enabled"] is False
    assert _ask(client).status_code == 404  # off until the venue turns it on
    assert client.put(f"{url}/venue-hire/settings", json={"enabled": True, "min_guests": 20, "max_guests": 200}, headers=DOOR).status_code == 403
    client.put(f"{url}/venue-hire/settings", json={"enabled": True, "min_guests": 20, "max_guests": 200, "notice_days": 14}, headers=OWNER)
    shown = client.get("/shop/venue-hire", params=HOST).json()
    assert shown["enabled"] and shown["occasions"]["corporate"] == "Company event"

    assert _ask(client, guests=5).status_code == 422
    assert _ask(client, event_date=(date.today() + timedelta(days=3)).isoformat()).json()["detail"] == "Please ask at least 14 days ahead"
    assert _ask(client).json() == {"number": 1}
    kinds = {e["kind"]: e for e in read_outbox()}
    assert kinds["venue_request"]["to"] == ["dana@mail.com"] and "60 guests" in kinds["venue_request_alert"]["subject"]

    req = client.get(f"{url}/venue-hire", headers=DOOR).json()[0]
    assert (req["number"], req["guests"], req["status"], req["quote_id"]) == (1, 60, "new", None)
    q = client.post(f"{url}/venue-hire/{req['id']}/quote", headers=OWNER).json()
    assert q["status"] == "replied" and q["quote_status"] == "draft" and q["booked"] is False
    assert client.post(f"{url}/venue-hire/{req['id']}/quote", headers=OWNER).status_code == 409
    doc = client.get(f"{url}/documents/{q['quote_id']}", headers=OWNER).json()
    assert doc["customer_email"] == "dana@mail.com" and doc["deposit_percent"] == 30 and doc["total_cents"] == 300000
    assert doc["title"].startswith("Private event on") and "Company event".lower() in doc["lines"][0]["description"]

    sent = client.post(f"{url}/documents/{q['quote_id']}/send", headers=OWNER).json()
    m = re.search(r"/doc/([\w-]+)\?key=([\w-]+)", sent["link"])
    accepted = client.post(f"/shop/documents/{m.group(1)}/accept", params={**HOST, "key": m.group(2)}, json={"signed_name": "Dana Cruz"})
    assert accepted.status_code == 200, accepted.text
    after = client.get(f"{url}/venue-hire", headers=DOOR).json()[0]
    assert after["booked"] is True and after["quote_status"] == "accepted"

    client.patch(f"{url}/venue-hire/{req['id']}", json={"status": "declined", "notes": "Date taken"}, headers=OWNER)
    assert client.get(f"{url}/venue-hire", headers=OWNER).json() == []
    assert client.get(f"{url}/venue-hire", params={"state": "past"}, headers=OWNER).json()[0]["notes"] == "Date taken"
