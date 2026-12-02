"""Time clock: punching, timesheets, manager fixes, pay rates and who can see what."""

from datetime import UTC, datetime, timedelta

import pytest
from fastapi.testclient import TestClient

from tests.conftest import auth

OWNER = auth("maya@boutique.com")
ADMIN = auth("ana@boutique.com")
STAFF = auth("sam@boutique.com")
OTHER = auth("leo@luna.com")
TZ = "America/Chicago"


@pytest.fixture
def shop(client: TestClient) -> dict:
    bid = client.post("/businesses", json={"name": "Mayas", "slug": "mayas", "industry": "retail"}, headers=OWNER).json()["id"]
    ana = client.post(f"/businesses/{bid}/members", json={"email": "ana@boutique.com", "role": "admin"}, headers=OWNER).json()
    sam = client.post(f"/businesses/{bid}/members", json={"email": "sam@boutique.com", "role": "staff"}, headers=OWNER).json()
    return {"id": bid, "ana": ana["user_id"], "sam": sam["user_id"], "url": f"/businesses/{bid}/timeclock"}


def iso(dt: datetime) -> str:
    return dt.isoformat()


def add_shift(client: TestClient, shop: dict, who: str, start: datetime, hours: float, headers: dict = OWNER):
    body = {"user_id": shop[who], "clock_in": iso(start), "clock_out": iso(start + timedelta(hours=hours))}
    return client.post(f"{shop['url']}/entries", json=body, headers=headers)


def test_punching_in_and_out(client: TestClient, shop: dict) -> None:
    url = shop["url"]
    assert client.get(f"{url}/me", params={"tz": TZ}, headers=STAFF).json()["open_entry"] is None
    assert client.post(f"{url}/punch-out", json={}, headers=STAFF).status_code == 409  # not in yet
    assert client.post(f"{url}/punch-in", json={"note": "Opening"}, headers=STAFF).status_code == 201
    assert client.post(f"{url}/punch-in", json={}, headers=STAFF).status_code == 409  # already in

    me = client.get(f"{url}/me", params={"tz": TZ}, headers=STAFF).json()
    assert me["open_entry"]["note"] == "Opening" and me["open_entry"]["clock_out"] is None

    out = client.post(f"{url}/punch-out", json={"note": "Closed register"}, headers=STAFF).json()
    assert out["clock_out"] and out["note"] == "Opening · Closed register"
    assert client.get(f"{url}/me", params={"tz": TZ}, headers=STAFF).json()["open_entry"] is None

    assert client.post(f"{url}/punch-in", json={}, headers=OTHER).status_code == 404  # not on the team


def test_timesheet_totals_and_estimated_pay(client: TestClient, shop: dict) -> None:
    client.put(f"/businesses/{shop['id']}/members/{shop['sam']}/pay", json={"pay_rate_cents": 1800}, headers=OWNER)
    monday = datetime(2026, 11, 23, 9, 0, tzinfo=UTC)
    assert add_shift(client, shop, "sam", monday, 8).status_code == 201
    assert add_shift(client, shop, "sam", monday + timedelta(days=1), 4.5).status_code == 201
    assert add_shift(client, shop, "ana", monday, 6).status_code == 201
    assert add_shift(client, shop, "sam", monday + timedelta(hours=2), 1).status_code == 409  # overlaps

    sheet = client.get(f"{shop['url']}/timesheet", params={"start": "2026-11-23", "end": "2026-11-29", "tz": "UTC"}, headers=ADMIN).json()
    people = {p["name"]: p for p in sheet["people"]}
    assert people["sam@boutique.com"]["minutes"] == 750  # 12.5 hours
    assert people["sam@boutique.com"]["est_pay_cents"] == 22500  # 12.5 × $18
    assert people["ana@boutique.com"]["minutes"] == 360 and people["ana@boutique.com"]["est_pay_cents"] is None
    assert len(sheet["entries"]) == 3 and all(e["edited_by_name"] == "maya@boutique.com" for e in sheet["entries"])

    # Only the part of a shift inside the period counts.
    late = datetime(2026, 11, 29, 22, 0, tzinfo=UTC)
    add_shift(client, shop, "ana", late, 4)  # 2 hours on the 29th, 2 on the 30th
    sheet = client.get(f"{shop['url']}/timesheet", params={"start": "2026-11-23", "end": "2026-11-29", "tz": "UTC"}, headers=OWNER).json()
    assert next(p for p in sheet["people"] if p["name"] == "ana@boutique.com")["minutes"] == 360 + 120


def test_staff_see_only_their_own_hours_and_no_pay(client: TestClient, shop: dict) -> None:
    client.put(f"/businesses/{shop['id']}/members/{shop['sam']}/pay", json={"pay_rate_cents": 1800}, headers=OWNER)
    monday = datetime(2026, 11, 23, 9, 0, tzinfo=UTC)
    add_shift(client, shop, "sam", monday, 8)
    add_shift(client, shop, "ana", monday, 6)

    sheet = client.get(f"{shop['url']}/timesheet", params={"start": "2026-11-23", "end": "2026-11-29", "tz": "UTC"}, headers=STAFF).json()
    assert [p["name"] for p in sheet["people"]] == ["sam@boutique.com"]
    assert sheet["people"][0]["pay_rate_cents"] is None and sheet["people"][0]["est_pay_cents"] is None
    assert {e["name"] for e in sheet["entries"]} == {"sam@boutique.com"}

    team = client.get(f"/businesses/{shop['id']}/members", headers=STAFF).json()
    assert all(m["pay_rate_cents"] is None for m in team)
    assert any(m["pay_rate_cents"] == 1800 for m in client.get(f"/businesses/{shop['id']}/members", headers=ADMIN).json())


def test_only_managers_fix_shifts_and_only_the_owner_sets_pay(client: TestClient, shop: dict) -> None:
    url = shop["url"]
    client.post(f"{url}/punch-in", json={}, headers=STAFF)
    entry = client.get(f"{url}/me", params={"tz": TZ}, headers=STAFF).json()["open_entry"]
    fixed = {"clock_in": entry["clock_in"], "clock_out": iso(datetime.now(UTC)), "note": "Forgot to punch out"}

    assert client.put(f"{url}/entries/{entry['id']}", json=fixed, headers=STAFF).status_code == 403
    res = client.put(f"{url}/entries/{entry['id']}", json=fixed, headers=ADMIN)
    assert res.status_code == 200 and res.json()["edited_by_name"] == "ana@boutique.com"
    assert add_shift(client, shop, "ana", datetime(2026, 11, 1, 9, tzinfo=UTC), 2, headers=STAFF).status_code == 403
    assert client.delete(f"{url}/entries/{entry['id']}", headers=STAFF).status_code == 403
    assert client.delete(f"{url}/entries/{entry['id']}", headers=ADMIN).status_code == 204

    pay = f"/businesses/{shop['id']}/members/{shop['sam']}/pay"
    assert client.put(pay, json={"pay_rate_cents": 5000}, headers=ADMIN).status_code == 403
    assert client.put(pay, json={"pay_rate_cents": 5000}, headers=STAFF).status_code == 403
    assert client.put(pay, json={"pay_rate_cents": 2000}, headers=OWNER).json()["pay_rate_cents"] == 2000


def test_bad_times_are_refused(client: TestClient, shop: dict) -> None:
    start = datetime(2026, 11, 23, 9, tzinfo=UTC)
    url = f"{shop['url']}/entries"
    backwards = {"user_id": shop["sam"], "clock_in": iso(start), "clock_out": iso(start - timedelta(hours=1))}
    future = {"user_id": shop["sam"], "clock_in": iso(datetime.now(UTC) + timedelta(days=1))}
    no_zone = {"user_id": shop["sam"], "clock_in": "2026-11-23T09:00:00"}
    for body in (backwards, future, no_zone):
        assert client.post(url, json=body, headers=OWNER).status_code == 422, body
    outsider = client.get("/me", headers=OTHER).json()["id"]
    assert client.post(url, json={"user_id": outsider, "clock_in": iso(start)}, headers=OWNER).status_code == 404
    params = {"start": "2026-01-01", "end": "2026-12-01", "tz": "UTC"}
    assert client.get(f"{shop['url']}/timesheet", params=params, headers=OWNER).status_code == 422  # too long


def test_hours_stay_after_someone_leaves_and_other_stores_cant_see_them(client: TestClient, shop: dict) -> None:
    add_shift(client, shop, "sam", datetime(2026, 11, 23, 9, tzinfo=UTC), 8)
    client.delete(f"/businesses/{shop['id']}/members/{shop['sam']}", headers=OWNER)
    sheet = client.get(f"{shop['url']}/timesheet", params={"start": "2026-11-23", "end": "2026-11-29", "tz": "UTC"}, headers=OWNER).json()
    former = next(p for p in sheet["people"] if p["name"] == "sam@boutique.com")
    assert former["role"] is None and former["minutes"] == 480

    other = client.post("/businesses", json={"name": "Luna", "slug": "luna", "industry": "retail"}, headers=OTHER).json()["id"]
    assert client.get(f"{shop['url']}/timesheet", params={"start": "2026-11-23", "end": "2026-11-29"}, headers=OTHER).status_code == 404
    theirs = client.get(f"/businesses/{other}/timeclock/timesheet", params={"start": "2026-11-23", "end": "2026-11-29"}, headers=OTHER).json()
    assert theirs["entries"] == []
