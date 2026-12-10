"""Checking out a booking at the KIKI Register, with a product and a tip, and counting it once."""

from datetime import datetime
from zoneinfo import ZoneInfo

from fastapi.testclient import TestClient

from tests.test_classes import DESK, MONDAY, OWNER, at, studio  # noqa: F401 (fixture)


def test_booking_paid_at_the_register(client: TestClient, studio: dict) -> None:  # noqa: F811
    url, ana, private = studio["url"], studio["ana"], studio["services"]["Private yoga session"]  # $90
    base = {k: v for k, v in private.items() if k != "id"}
    client.put(f"{url}/services/{private['id']}", json={**base, "staff_ids": [ana], "pay_mode": "deposit", "deposit_cents": 2000}, headers=OWNER)
    b = client.post("/shop/bookings", params={"host": "zen.kiki.localhost"},
                    json={"service_id": private["id"], "start": at(MONDAY, 10), "name": "Kim Lee", "email": "kim@mail.com"}).json()

    sale = {"bookings": [b["id"]], "custom": [{"name": "Yoga mat", "price_cents": 1000}], "tip_cents": 1500, "method": "cash"}
    q = client.post(f"{url}/pos/quote", json=sale, headers=DESK).json()
    assert {"name": "Private yoga session · Kim", "unit_price_cents": 7000} in [{k: line[k] for k in ("name", "unit_price_cents")} for line in q["lines"]]
    assert q["total_cents"] == 7000 + 1000 + 1500

    rung = client.post(f"{url}/pos/sales", json=sale, headers=DESK)
    assert rung.status_code == 201, rung.text
    rows = {r["id"]: r for r in client.get(f"{url}/bookings", params={"start": MONDAY.isoformat()}, headers=OWNER).json()}
    done = rows[b["id"]]
    assert (done["status"], done["visit_paid_cents"], done["tip_cents"], done["visit_method"]) == ("completed", 7000, 1500, "cash")
    assert done["checked_out_at"] is not None
    assert client.post(f"{url}/pos/sales", json=sale, headers=DESK).status_code == 409  # already checked out
    assert client.delete(f"{url}/bookings/{b['id']}/checkout", headers=DESK).status_code == 409  # refund the sale instead

    # Counted once: the deposit online, the rest in the Register sale.
    today = datetime.now(ZoneInfo("America/Chicago")).date()
    r = client.get(f"{url}/reports", params={"start": today.isoformat(), "end": MONDAY.isoformat()}, headers=OWNER).json()
    sources = {s["key"]: s["cents"] for s in r["sources"]}
    assert sources["bookings"] == 2000 and sources["pos"] == 9500 and r["total_cents"] == 11500

    # The service and the tip go to Ana (she did it); the mat to whoever rang it up.
    team = {x["user_id"]: x for x in client.get(f"{url}/reports/team", params={"start": today.isoformat(), "end": MONDAY.isoformat()}, headers=OWNER).json()["rows"]}
    desk = client.get("/me", headers=DESK).json()["id"]
    assert team[ana]["service_cents"] == 9000 and team[ana]["tips_cents"] == 1500
    assert team[desk]["in_store_cents"] == 1000 and team[desk]["tips_cents"] == 0
