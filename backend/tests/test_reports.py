"""Reports: sales across modules for a period, by source and day, compared with the period before."""

from datetime import datetime
from zoneinfo import ZoneInfo

from fastapi.testclient import TestClient
from sqlalchemy import text

from tests.conftest import owner_engine
from tests.test_classes import DESK, KIM, MONDAY, OWNER, at, book, studio  # noqa: F401 (fixture)
from tests.test_classes import HOST as STUDIO


def test_report_across_modules(client: TestClient, studio: dict) -> None:  # noqa: F811
    url = studio["url"]
    plan = next(p for p in client.get(f"{url}/pack-plans", headers=OWNER).json() if p["name"] == "5-class pack")
    client.post("/shop/packs", params=STUDIO, json={"plan_id": plan["id"]}, headers=KIM)  # a pack sold today
    paid = book(client, studio, at(MONDAY, 18), party_size=2).json()  # paid at the visit, next Monday
    book(client, studio, at(MONDAY, 7), headers=KIM, pack_id=client.get("/shop/packs/mine", params=STUDIO, headers=KIM).json()[0]["id"])  # with credits: not counted again

    assert client.get(f"{url}/reports", headers=DESK).status_code == 403  # owners and admins
    today = datetime.now(ZoneInfo("America/Chicago")).date()
    r = client.get(f"{url}/reports", params={"start": today.isoformat(), "end": MONDAY.isoformat()}, headers=OWNER).json()
    sources = {s["key"]: s for s in r["sources"]}
    assert sources["packs"]["cents"] == plan["price_cents"] and sources["bookings"]["cents"] == paid["price_cents"]
    assert r["total_cents"] == plan["price_cents"] + paid["price_cents"] and r["count"] == 2
    assert r["days"][0]["date"] == today.isoformat() and r["days"][0]["cents"] == plan["price_cents"]
    assert r["days"][-1]["cents"] == paid["price_cents"]
    assert r["customers"] == 1 and r["repeat_customers"] == 1  # Kim bought a pack and booked
    tops = {t["name"]: t for t in r["top_items"]}
    assert tops["Vinyasa Flow"]["quantity"] == 3 and tops["5-class pack"]["quantity"] == 1
    assert r["previous_total_cents"] == 0

    assert client.get(f"{url}/reports", params={"start": "2026-01-10", "end": "2026-01-01"}, headers=OWNER).status_code == 422


def test_reports_need_pro(client: TestClient, studio: dict) -> None:  # noqa: F811
    with owner_engine.begin() as conn:
        conn.execute(text("UPDATE businesses SET subscription_status = 'active', plan = 'growth' WHERE id = :id"), {"id": studio["id"]})
    assert client.get(f"{studio['url']}/reports", headers=OWNER).status_code == 402
    with owner_engine.begin() as conn:
        conn.execute(text("UPDATE businesses SET plan = 'pro' WHERE id = :id"), {"id": studio["id"]})
    assert client.get(f"{studio['url']}/reports", headers=OWNER).status_code == 200
