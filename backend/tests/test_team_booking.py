"""The team books for a customer: once, or repeating every few weeks."""

from datetime import datetime, timedelta

from fastapi.testclient import TestClient

from app.emails import clear_outbox, read_outbox
from tests.test_classes import DESK, MONDAY, OWNER, at, studio  # noqa: F401 (fixture)


def test_team_books_once_and_repeating(client: TestClient, studio: dict) -> None:  # noqa: F811
    url, private = studio["url"], studio["services"]["Private yoga session"]
    times = client.get(f"{url}/services/{private['id']}/times", params={"date": MONDAY.isoformat()}, headers=DESK).json()
    assert times and all(t["seats_left"] is None for t in times)

    clear_outbox()
    one = client.post(f"{url}/bookings", json={"service_id": private["id"], "start": at(MONDAY, 10), "name": "Pat Phone", "phone": "512-555-0101"}, headers=DESK)
    assert one.status_code == 201, one.text
    assert one.json()["created"][0]["email"] == "" and read_outbox() == []  # no email given: nothing sent
    assert client.post(f"{url}/bookings", json={"service_id": private["id"], "start": at(MONDAY, 10), "name": "Again"}, headers=DESK).status_code == 409

    # A regular, every 2 weeks, 4 times; one of those dates is already taken.
    taken = MONDAY + timedelta(weeks=4)
    client.post(f"{url}/bookings", json={"service_id": private["id"], "start": at(taken, 14), "name": "Someone"}, headers=DESK)
    clear_outbox()
    series = client.post(f"{url}/bookings", json={"service_id": private["id"], "start": at(MONDAY, 14), "name": "Rita Regular", "email": "Rita@Mail.com",
                                                   "repeat": {"every_weeks": 2, "times": 4}}, headers=DESK)
    assert series.status_code == 201, series.text
    body = series.json()
    dates = [datetime.fromisoformat(b["starts_at"]).date() for b in body["created"]]
    assert dates == [MONDAY, MONDAY + timedelta(weeks=2), MONDAY + timedelta(weeks=6)]
    assert [datetime.fromisoformat(s["start"]).date() for s in body["skipped"]] == [taken]
    assert all(datetime.fromisoformat(b["starts_at"]).hour == 14 and b["email"] == "rita@mail.com" for b in body["created"])
    mail = [e for e in read_outbox() if e["kind"] == "booking_confirmed"]
    assert len(mail) == 1 and "All 3 bookings" in mail[0]["html"] and "(+2 more)" in mail[0]["subject"]

    bad = client.post(f"{url}/bookings", json={"service_id": private["id"], "start": at(MONDAY, 16), "name": "X", "email": "not-an-email"}, headers=DESK)
    assert bad.status_code == 422


def test_cancel_this_and_following(client: TestClient, studio: dict) -> None:  # noqa: F811
    url, private = studio["url"], studio["services"]["Private yoga session"]
    body = {"service_id": private["id"], "start": at(MONDAY, 9), "name": "Rita", "email": "rita@mail.com", "repeat": {"every_weeks": 1, "times": 4}}
    made = client.post(f"{url}/bookings", json=body, headers=DESK).json()["created"]
    assert len(made) == 4 and len({b["series_id"] for b in made}) == 1 and made[0]["series_id"]

    clear_outbox()
    gone = client.post(f"{url}/bookings/{made[2]['id']}/cancel-following", json={}, headers=DESK).json()
    assert [b["id"] for b in gone] == [made[2]["id"], made[3]["id"]] and all(b["status"] == "cancelled" for b in gone)
    mail = next(e for e in read_outbox() if e["kind"] == "booking_cancelled")
    assert "All 2 cancelled" in mail["html"]
    kept = client.get(f"{url}/bookings", params={"start": MONDAY.isoformat(), "days": 10}, headers=DESK).json()
    assert sum(1 for b in kept if b.get("series_id") == made[0]["series_id"] and b["status"] == "confirmed") == 2
    assert client.post(f"{url}/bookings/{made[3]['id']}/cancel-following", json={}, headers=DESK).status_code == 409  # nothing left after it
    single = client.post(f"{url}/bookings", json={**body, "start": at(MONDAY, 15), "repeat": None}, headers=DESK).json()["created"][0]
    assert single["series_id"] is None
    assert client.post(f"{url}/bookings/{single['id']}/cancel-following", json={}, headers=DESK).status_code == 409
