"""The dashboard home: today's agenda and counts across modules, and the setup checklist."""

from sqlalchemy import text
from fastapi.testclient import TestClient

from tests.conftest import owner_engine
from tests.test_classes import DESK, MONDAY, OWNER, at, book, studio  # noqa: F401 (fixture)
from tests.test_events import OWNER as VENUE_OWNER
from tests.test_events import buy, venue  # noqa: F401 (fixture)
from tests.test_restaurant import OWNER as CHEF
from tests.test_restaurant import large_pizza, order, osteria  # noqa: F401 (fixture)


def move_to_now(table: str, ids: list[str], minutes: int = 60) -> None:
    """Moves rows to start right now (all at the same moment)."""
    with owner_engine.begin() as conn:
        extra = ", blocked_until = now() + make_interval(mins => :m)" if table == "bookings" else ""
        conn.execute(text(f"UPDATE {table} SET starts_at = now(), ends_at = now() + make_interval(mins => :m){extra} WHERE id::text = ANY(:ids)"),
                     {"ids": ids, "m": minutes})


def test_setup_checklist_fits_the_business(client: TestClient, studio: dict) -> None:  # noqa: F811
    steps = {s["key"]: s for s in client.get(f"{studio['url']}/setup", headers=DESK).json()}
    assert steps["hours"]["done"] and steps["hours"]["page"] == "bookings"
    assert steps["first_bookings"]["done"] and steps["first_packs"]["done"] and steps["first_memberships"]["done"]
    assert not steps["first_products"]["done"]  # fitness sells products too; none yet
    assert not steps["payments"]["done"] and not steps["website"]["done"]
    assert steps["team"]["done"] and steps["team"]["optional"]
    assert "first_menu" not in steps and "first_rentals" not in steps


def test_today_agenda_for_a_studio(client: TestClient, studio: dict) -> None:  # noqa: F811
    url = studio["url"]
    kim = book(client, studio, at(MONDAY, 18), party_size=2).json()
    book(client, studio, at(MONDAY, 18), name="Leo", email="leo@mail.com")
    move_to_now("bookings", [b["id"] for b in client.get(f"{url}/bookings", params={"start": MONDAY.isoformat(), "days": 1}, headers=OWNER).json()])
    client.patch(f"{url}/bookings/{kim['id']}", json={"status": "completed"}, headers=DESK)

    today = client.get(f"{url}/today", headers=DESK).json()
    # (on Mondays the fixture's timetabled Vinyasa classes are on today's list too, with nobody booked)
    flow = [a for a in today["agenda"] if a["title"] == "Vinyasa Flow" and not a["detail"].startswith("0 of")]
    assert len(flow) == 1 and flow[0]["kind"] == "class" and flow[0]["page"] == "bookings"
    assert flow[0]["detail"].startswith("3 of 20 booked · 2 here")
    assert {c["label"]: c["value"] for c in today["counts"]}["Bookings today"] == 3


def test_today_for_a_venue_and_a_restaurant(client: TestClient, venue: dict, osteria: dict) -> None:  # noqa: F811
    buy(client, venue, 2)
    move_to_now("sessions", [venue["date"]["id"]], 150)
    today = client.get(f"{venue['url']}/today", headers=VENUE_OWNER).json()
    assert [(a["kind"], a["title"], a["detail"]) for a in today["agenda"]] == [("event", "Jazz on the patio", "2 of 10 tickets sold")]

    assert order(client, osteria, [large_pizza(osteria)]).status_code == 201
    counts = {c["label"]: c for c in client.get(f"{osteria['url']}/today", headers=CHEF).json()["counts"]}
    assert counts["Food orders in progress"]["value"] == 1 and counts["Food orders in progress"]["attention"]


def test_customer_sees_whats_next(client: TestClient, studio: dict, venue: dict) -> None:  # noqa: F811
    from tests.test_classes import HOST as STUDIO
    from tests.test_classes import KIM

    plan = next(p for p in client.get(f"{studio['url']}/pack-plans", headers=OWNER).json() if p["name"] == "5-class pack")
    pack = client.post("/shop/packs", params=STUDIO, json={"plan_id": plan["id"]}, headers=KIM).json()
    book(client, studio, at(MONDAY, 18), headers=KIM, pack_id=pack["id"])
    book(client, studio, at(MONDAY, 7), headers=KIM, pack_id=pack["id"])
    mine = client.get("/shop/upcoming", params=STUDIO, headers=KIM).json()
    assert [(u["kind"], u["title"]) for u in mine["upcoming"]] == [("booking", "Vinyasa Flow"), ("booking", "Vinyasa Flow")]
    assert mine["upcoming"][0]["at"] < mine["upcoming"][1]["at"] and mine["pack_credits"] == 3
    assert client.get("/shop/upcoming", params=STUDIO).status_code == 401
    other = client.get("/shop/upcoming", params={"host": "venue.kiki.localhost"}, headers=KIM).json()
    assert other["upcoming"] == [] and other["pack_credits"] == 0  # another store knows nothing of it
