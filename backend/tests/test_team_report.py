"""The team report: each person's appointments, classes, sales, tips, hours and pay."""

from datetime import datetime, timedelta
from zoneinfo import ZoneInfo

from fastapi.testclient import TestClient
from sqlalchemy import text

from tests.conftest import owner_engine
from tests.test_classes import DESK, MONDAY, OWNER, at, book, studio  # noqa: F401 (fixture)


def test_team_report(client: TestClient, studio: dict) -> None:  # noqa: F811
    url, ana, private = studio["url"], studio["ana"], studio["services"]["Private yoga session"]
    client.put(f"{url}/services/{private['id']}", json={**{k: v for k, v in private.items() if k != "id"}, "staff_ids": [ana]}, headers=OWNER)
    assert client.put(f"{url}/members/{ana}/pay", json={"pay_rate_cents": 2000, "commission_percent": 40}, headers=OWNER).status_code == 200
    one = client.post("/shop/bookings", params={"host": "zen.kiki.localhost"},
                      json={"service_id": private["id"], "start": at(MONDAY, 10), "staff_id": ana, "name": "Kim", "email": "kim@mail.com"}).json()
    assert "id" in one, one
    client.post(f"{url}/bookings/{one['id']}/checkout", json={"amount_cents": 9000, "tip_cents": 1500, "method": "cash"}, headers=DESK)
    book(client, studio, at(MONDAY, 18), party_size=2)  # Vinyasa Flow, taught by Ana: $22 × 2
    tz = ZoneInfo("America/Chicago")
    with owner_engine.begin() as conn:
        start = datetime.fromisoformat(at(MONDAY, 9))  # a 3-hour shift inside the period
        conn.execute(text("INSERT INTO time_entries (id, business_id, user_id, clock_in, clock_out) VALUES (gen_random_uuid(), :b, :u, :a, :z)"),
                     {"b": studio["id"], "u": ana, "a": start, "z": start + timedelta(hours=3)})

    assert client.get(f"{url}/reports/team", headers=DESK).status_code == 403  # owners and admins
    today = datetime.now(tz).date()
    r = client.get(f"{url}/reports/team", params={"start": today.isoformat(), "end": MONDAY.isoformat()}, headers=OWNER).json()
    row = next(x for x in r["rows"] if x["user_id"] == ana)
    assert (row["appointments"], row["classes"], row["attendees"], row["no_shows"]) == (1, 1, 2, 0)
    assert row["service_cents"] == 9000 + 4400 and row["tips_cents"] == 1500
    assert row["hours"] == 3.0 and row["wages_cents"] == 6000
    assert row["commission_cents"] == round(13400 * 0.4) and row["total_pay_cents"] == 6000 + 5360 + 1500
    members = {m["user_id"]: m for m in client.get(f"{url}/members", headers=OWNER).json()}
    assert members[ana]["commission_percent"] == 40.0
