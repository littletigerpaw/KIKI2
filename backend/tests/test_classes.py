"""Class timetables: classes run only at their weekly times with an instructor, the store's
Schedule page, and cancelling one session (bookings cancelled, credits back, emails)."""

from datetime import datetime, timedelta
from zoneinfo import ZoneInfo

import pytest
from fastapi.testclient import TestClient

from app.emails import clear_outbox, read_outbox
from tests.conftest import auth

OWNER = auth("ana@zen.com")
DESK = auth("desk@zen.com")
KIM = {"Authorization": "Bearer dev-customer:kim@mail.com"}
HOST = {"host": "zen.kiki.localhost"}
TZ = ZoneInfo("America/Chicago")
TODAY = datetime.now(TZ).date()
MONDAY = TODAY + timedelta(days=(7 - TODAY.weekday()) % 7 or 7)  # next Monday, at least a day away
TUESDAY = MONDAY + timedelta(days=1)


def at(day, hour: int, minute: int = 0) -> str:
    return datetime(day.year, day.month, day.day, hour, minute, tzinfo=TZ).isoformat()


@pytest.fixture
def studio(client: TestClient) -> dict:
    bid = client.post("/businesses", json={"name": "Zen Yoga", "slug": "zen", "industry": "fitness", "style": "yoga"}, headers=OWNER).json()["id"]
    url = f"/businesses/{bid}"
    client.patch("/me", json={"display_name": "Ana Lopez"}, headers=OWNER)
    client.post(f"{url}/members", json={"email": "desk@zen.com", "role": "staff"}, headers=OWNER)
    hours = [{"weekday": d, "opens": "06:00", "closes": "21:00"} for d in range(7)]
    client.put(f"{url}/booking-settings", json={"timezone": "America/Chicago", "slot_minutes": 30, "min_notice_minutes": 0, "max_days_ahead": 30, "hours": hours}, headers=OWNER)
    ana = client.get("/me", headers=OWNER).json()["id"]
    services = {s["name"]: s for s in client.get(f"{url}/services", headers=OWNER).json()}
    flow = services["Vinyasa Flow"]
    flow["class_times"] = [{"weekday": 0, "start": "18:00", "instructor_id": ana}, {"weekday": 0, "start": "07:00", "instructor_id": None}]
    res = client.put(f"{url}/services/{flow['id']}", json={k: v for k, v in flow.items() if k != "id"}, headers=OWNER)
    assert res.status_code == 200, res.text
    client.post("/shop/account", params=HOST, json={"display_name": "Kim"}, headers=KIM)
    return {"id": bid, "url": url, "flow": res.json(), "ana": ana, "services": services}


def book(client: TestClient, studio: dict, start: str, headers: dict | None = None, **extra):
    body = {"service_id": studio["flow"]["id"], "start": start, "name": "Kim Lee", "email": "kim@mail.com", **extra}
    return client.post("/shop/bookings", params=HOST, json=body, headers=headers or {})


def test_timetabled_classes_run_only_at_their_times(client: TestClient, studio: dict) -> None:
    flow = studio["flow"]
    assert [c["start"][:5] for c in flow["class_times"]] == ["07:00", "18:00"]  # sorted
    slots = client.get(f"/shop/services/{flow['id']}/availability", params={**HOST, "date": MONDAY.isoformat()}).json()["slots"]
    assert [datetime.fromisoformat(s["start"]).strftime("%H:%M") for s in slots] == ["07:00", "18:00"]
    assert client.get(f"/shop/services/{flow['id']}/availability", params={**HOST, "date": TUESDAY.isoformat()}).json()["slots"] == []
    days = client.get(f"/shop/services/{flow['id']}/days", params=HOST).json()["days"]
    assert all(datetime.fromisoformat(d).weekday() == 0 for d in days)

    assert book(client, studio, at(MONDAY, 9)).status_code == 409
    booked = book(client, studio, at(MONDAY, 18))
    assert booked.status_code == 201 and booked.json()["staff_name"] == "Ana"


def test_class_times_are_checked(client: TestClient, studio: dict) -> None:
    url, private = studio["url"], studio["services"]["Private yoga session"]
    body = {k: v for k, v in private.items() if k != "id"}
    assert client.put(f"{url}/services/{private['id']}", json={**body, "class_times": [{"weekday": 1, "start": "09:00"}]}, headers=OWNER).status_code == 422
    flow = {k: v for k, v in studio["flow"].items() if k != "id"}
    twice = [{"weekday": 1, "start": "09:00"}, {"weekday": 1, "start": "09:00"}]
    assert client.put(f"{url}/services/{studio['flow']['id']}", json={**flow, "class_times": twice}, headers=OWNER).status_code == 422
    stranger = [{"weekday": 1, "start": "09:00", "instructor_id": "00000000-0000-0000-0000-000000000001"}]
    assert client.put(f"{url}/services/{studio['flow']['id']}", json={**flow, "class_times": stranger}, headers=OWNER).status_code == 422


def test_store_schedule_and_team_view(client: TestClient, studio: dict) -> None:
    assert client.get("/public/business", params=HOST).json()["has_schedule"] is True
    week = client.get("/shop/schedule", params={**HOST, "start": MONDAY.isoformat(), "days": 7}).json()
    assert week["timezone"] == "America/Chicago" and week["waitlist"] is True
    names = [(s["name"], datetime.fromisoformat(s["starts_at"]).strftime("%a %H:%M")) for s in week["sessions"]]
    assert names[:2] == [("Vinyasa Flow", "Mon 07:00"), ("Vinyasa Flow", "Mon 18:00")]
    assert ("Gentle Yoga", "Tue 18:30") in names  # from the Fitness template's timetable
    evening = week["sessions"][1]
    assert evening["instructor"]["name"] == "Ana" and evening["spots_left"] == 20 and evening["status"] == "open"
    assert all(s["name"] != "Private yoga session" for s in week["sessions"])

    book(client, studio, at(MONDAY, 18), party_size=3)
    team = client.get(f"{studio['url']}/classes", params={"start": MONDAY.isoformat(), "days": 1}, headers=DESK).json()
    monday = {datetime.fromisoformat(s["starts_at"]).strftime("%H:%M"): s for s in team["sessions"] if s["name"] == "Vinyasa Flow"}
    assert monday["18:00"]["booked"] == 3 and monday["07:00"]["booked"] == 0 and monday["18:00"]["instructor"]["name"] == "Ana Lopez"


def test_cancelling_one_session(client: TestClient, studio: dict) -> None:
    url, flow = studio["url"], studio["flow"]
    plan = next(p for p in client.get(f"{url}/pack-plans", headers=OWNER).json() if p["name"] == "5-class pack")
    pack = client.post("/shop/packs", params=HOST, json={"plan_id": plan["id"]}, headers=KIM).json()
    mine = book(client, studio, at(MONDAY, 18), headers=KIM, pack_id=pack["id"], party_size=2).json()
    guest = book(client, studio, at(MONDAY, 18), name="Leo", email="leo@mail.com").json()
    morning = book(client, studio, at(MONDAY, 7), name="Mia", email="mia@mail.com").json()
    clear_outbox()

    cancel = {"service_id": flow["id"], "starts_at": at(MONDAY, 18), "reason": "Ana is unwell"}
    assert client.post(f"{url}/classes/cancel", json=cancel, headers=DESK).status_code == 403
    res = client.post(f"{url}/classes/cancel", json=cancel, headers=OWNER)
    assert res.status_code == 200, res.text
    assert next(s for s in res.json()["sessions"] if s["name"] == "Vinyasa Flow" and s["status"] == "cancelled")["cancel_reason"] == "Ana is unwell"
    assert client.post(f"{url}/classes/cancel", json=cancel, headers=OWNER).status_code == 409

    statuses = {b["id"]: b["status"] for b in client.get(f"{url}/bookings", params={"start": MONDAY.isoformat(), "days": 1}, headers=OWNER).json()}
    assert statuses[mine["id"]] == statuses[guest["id"]] == "cancelled" and statuses[morning["id"]] == "confirmed"
    assert client.get("/shop/packs/mine", params=HOST, headers=KIM).json()[0]["credits_left"] == 5
    sent = [e for e in read_outbox() if e["kind"] == "class_cancelled"]
    assert sorted(e["to"][0] for e in sent) == ["kim@mail.com", "leo@mail.com"]
    assert "Ana is unwell" in sent[0]["html"]

    week = client.get("/shop/schedule", params={**HOST, "start": MONDAY.isoformat(), "days": 1}).json()
    assert [s["status"] for s in week["sessions"] if s["name"] == "Vinyasa Flow"] == ["open", "cancelled"]
    assert book(client, studio, at(MONDAY, 18)).status_code == 409

    restored = client.delete(f"{url}/classes/cancel", params={"service_id": flow["id"], "starts_at": at(MONDAY, 18)}, headers=OWNER)
    assert restored.status_code == 200
    assert book(client, studio, at(MONDAY, 18)).status_code == 201


def test_roster_check_in_no_shows_and_walk_ins(client: TestClient, studio: dict) -> None:
    """A class that started 5 minutes ago (in a time zone where it's mid-day, whenever this runs)."""
    url, flow = studio["url"], studio["flow"]
    now = datetime.now(ZoneInfo("UTC"))
    tz = next(f"Etc/GMT{-o:+d}" if o else "Etc/GMT" for o in range(-12, 13) if 3 <= (now + timedelta(hours=o)).hour <= 20)
    local = now.astimezone(ZoneInfo(tz)) - timedelta(minutes=5)
    hours = [{"weekday": d, "opens": "06:00", "closes": "21:00"} for d in range(7)]
    client.put(f"{url}/booking-settings", json={"timezone": tz, "slot_minutes": 30, "min_notice_minutes": 0, "max_days_ahead": 30, "hours": hours}, headers=OWNER)
    start = local.strftime("%H:%M")
    at = local.replace(second=0, microsecond=0).isoformat()
    body = {k: v for k, v in flow.items() if k != "id"}
    body["class_times"] = [{"weekday": local.weekday(), "start": start, "instructor_id": studio["ana"]}]
    assert client.put(f"{url}/services/{flow['id']}", json=body, headers=OWNER).status_code == 200

    # Booked earlier (straight into the database: it's too late to book online now).
    assert book(client, studio, at).status_code == 409
    plan = next(p for p in client.get(f"{url}/pack-plans", headers=OWNER).json() if p["name"] == "5-class pack")
    client.post("/shop/packs", params=HOST, json={"plan_id": plan["id"]}, headers=KIM)
    q = {"service_id": flow["id"], "starts_at": at}
    first = client.post(f"{url}/classes/walk-in", json={**q, "name": "Kim Lee", "email": "kim@mail.com", "use_pack": True, "check_in": False}, headers=DESK)
    assert first.status_code == 201, first.text
    client.post(f"{url}/classes/walk-in", json={**q, "name": "Leo", "email": "leo@mail.com", "check_in": False}, headers=DESK)

    r = client.get(f"{url}/classes/roster", params=q, headers=DESK).json()
    assert r["instructor"] == "Ana Lopez" and r["booked"] == 2 and r["checked_in"] == 0
    kim, leo = r["people"]
    assert kim["name"] == "Kim Lee" and kim["pack_credits"] == 1 and kim["waiver"]["needed"] == 1 and kim["waiver"]["signed"] == 0
    assert leo["pack_credits"] == 0 and leo["price_cents"] == flow["price_cents"]
    assert client.get("/shop/packs/mine", params=HOST, headers=KIM).json()[0]["credits_left"] == 4

    # Check Kim in; the rest are no-shows. Checked-in and no-shows keep their places.
    assert client.patch(f"{url}/bookings/{kim['booking_id']}", json={"status": "completed"}, headers=DESK).status_code == 200
    r = client.post(f"{url}/classes/attendance", json={**q, "status": "no_show"}, headers=DESK).json()
    assert [p["status"] for p in r["people"]] == ["completed", "no_show"] and r["checked_in"] == 1 and r["booked"] == 2

    # A walk-in with no email, checked in straight away; no pack to use without one.
    assert client.post(f"{url}/classes/walk-in", json={**q, "name": "Sam", "use_pack": True}, headers=DESK).status_code == 409
    clear_outbox()
    r = client.post(f"{url}/classes/walk-in", json={**q, "name": "Sam", "party_size": 2}, headers=DESK).json()
    sam = next(p for p in r["people"] if p["name"] == "Sam")
    assert sam["status"] == "completed" and sam["email"] == "" and r["booked"] == 4 and r["checked_in"] == 3
    assert read_outbox() == []

    team = client.get(f"{url}/classes", params={"start": local.date().isoformat(), "days": 1}, headers=DESK).json()
    s = next(s for s in team["sessions"] if s["service_id"] == flow["id"])
    assert s["booked"] == 4 and s["checked_in"] == 3

    # Full: walk-ins can't go over the class size.
    client.post(f"{url}/classes/walk-in", json={**q, "name": "Group", "party_size": 16}, headers=DESK)
    assert client.post(f"{url}/classes/walk-in", json={**q, "name": "One more"}, headers=DESK).status_code == 409

    # Next visit counts the classes they came to.
    later = (local + timedelta(days=7)).replace(second=0, microsecond=0).isoformat()
    client.post(f"{url}/classes/walk-in", json={"service_id": flow["id"], "starts_at": later, "name": "Kim Lee", "email": "kim@mail.com"}, headers=DESK)
    nxt = client.get(f"{url}/classes/roster", params={"service_id": flow["id"], "starts_at": later}, headers=DESK).json()
    assert nxt["people"][0]["visits"] == 1
