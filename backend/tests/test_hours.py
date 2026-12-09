"""Hours & rules for every module: shared opening hours and closed days, a module keeping its
own hours, and each module's rules (notice, how far ahead, cancellation, order ahead, ticket
sales cutoff)."""

from datetime import datetime, timedelta

from fastapi.testclient import TestClient

from tests.test_classes import DESK, KIM, MONDAY, OWNER, studio  # noqa: F401 (fixture)
from tests.test_classes import HOST as STUDIO
from tests.test_events import HOST as VENUE
from tests.test_events import OWNER as VENUE_OWNER
from tests.test_events import buy, venue  # noqa: F401 (fixture)
from tests.test_rentals import DAY, at, rent, shop  # noqa: F401 (fixture)
from tests.test_rentals import OWNER as RENT_OWNER
from tests.test_restaurant import HOST as OSTERIA
from tests.test_restaurant import OWNER as CHEF
from tests.test_restaurant import TZ, large_pizza, order, osteria  # noqa: F401 (fixture)

ALL_WEEK = [{"weekday": d, "opens": "00:00", "closes": "23:59"} for d in range(7)]


def module(out: dict, key: str) -> dict:
    return next(m for m in out["modules"] if m["module"] == key)


def test_settings_and_checks(client: TestClient, studio: dict) -> None:  # noqa: F811
    url = f"{studio['url']}/hours"
    out = client.get(url, headers=DESK).json()
    assert out["timezone"] == "America/Chicago" and len(out["hours"]) == 7
    bookings = module(out, "bookings")
    assert bookings["enabled"] and bookings["timed"] and not bookings["own_hours"]
    assert {r["key"]: r["value"] for r in bookings["rules"]} == {"min_notice_minutes": 0, "max_days_ahead": 30, "slot_minutes": 30, "cancel_hours": 0}
    assert module(out, "gift_cards")["rules"] == [] and not module(out, "gift_cards")["timed"]

    assert client.put(f"{url}/bookings", json={"rules": {"cancel_hours": 24}}, headers=DESK).status_code == 403
    assert client.put(f"{url}/bookings", json={"rules": {"cancel_hours": 9999}}, headers=OWNER).status_code == 422
    assert client.put(f"{url}/bookings", json={"rules": {"nope": 1}}, headers=OWNER).status_code == 422
    assert client.put(f"{url}/events", json={"own_hours": True, "hours": ALL_WEEK}, headers=OWNER).status_code == 422
    assert client.put(f"{url}/nope", json={}, headers=OWNER).status_code == 404
    overlap = [{"weekday": 0, "opens": "09:00", "closes": "12:00"}, {"weekday": 0, "opens": "11:00", "closes": "13:00"}]
    assert client.put(f"{url}/menu", json={"own_hours": True, "hours": overlap}, headers=OWNER).status_code == 422

    out = client.put(f"{url}/bookings", json={"rules": {"max_days_ahead": 14}}, headers=OWNER).json()
    assert {r["key"]: r["value"] for r in module(out, "bookings")["rules"]}["max_days_ahead"] == 14
    assert client.get(f"{studio['url']}/booking-settings", headers=OWNER).json()["max_days_ahead"] == 14  # the same setting

    # Shared hours and closed days.
    out = client.put(url, json={"timezone": "America/Denver", "hours": overlap[:1], "closures": [{"day": MONDAY.isoformat(), "reason": "Holiday"}]}, headers=OWNER).json()
    assert out["timezone"] == "America/Denver" and len(out["hours"]) == 1 and out["closures"][0]["reason"] == "Holiday"


def test_bookings_own_hours_and_cancellation(client: TestClient, studio: dict) -> None:  # noqa: F811
    url, private = studio["url"], studio["services"]["Private yoga session"]

    def times() -> list[str]:
        slots = client.get(f"/shop/services/{private['id']}/availability", params={**STUDIO, "date": MONDAY.isoformat()}).json()["slots"]
        return [datetime.fromisoformat(s["start"]).strftime("%H:%M") for s in slots]

    assert len(times()) > 10  # the business's hours, 6am to 9pm
    own = [{"weekday": 0, "opens": "10:00", "closes": "12:00"}]
    client.put(f"{url}/hours/bookings", json={"own_hours": True, "hours": own, "rules": {"cancel_hours": 720}}, headers=OWNER)
    assert times() == ["10:00", "10:30", "11:00"]
    # The timetabled classes still run at their own times.
    flow = client.get(f"/shop/services/{studio['flow']['id']}/availability", params={**STUDIO, "date": MONDAY.isoformat()}).json()["slots"]
    assert len(flow) == 2

    start = next(s["start"] for s in client.get(f"/shop/services/{private['id']}/availability", params={**STUDIO, "date": MONDAY.isoformat()}).json()["slots"])
    booked = client.post("/shop/bookings", params=STUDIO, json={"service_id": private["id"], "start": start, "name": "Kim", "email": "kim@mail.com"}, headers=KIM).json()
    res = client.post(f"/shop/bookings/{booked['id']}/cancel", params=STUDIO, headers=KIM)
    assert res.status_code == 409 and "720 hours" in res.json()["detail"]

    # Back to the business's hours: the module's own are cleared.
    out = client.put(f"{url}/hours/bookings", json={"own_hours": False, "rules": {"cancel_hours": 0}}, headers=OWNER).json()
    assert module(out, "bookings")["hours"] == [] and len(times()) > 10
    assert client.post(f"/shop/bookings/{booked['id']}/cancel", params=STUDIO, headers=KIM).status_code == 200


def test_online_ordering_hours_and_closed_days(client: TestClient, osteria: dict) -> None:  # noqa: F811
    url = osteria["url"]
    client.put(f"{url}/hours", json={"timezone": "America/Chicago", "hours": ALL_WEEK}, headers=CHEF)
    if datetime.now(TZ).strftime("%H:%M") < "23:30":
        assert order(client, osteria, [large_pizza(osteria)]).status_code == 201

    # The kitchen takes orders only tomorrow lunchtime, though the restaurant is open.
    tomorrow = (datetime.now(TZ) + timedelta(days=1)).weekday()
    kitchen = [{"weekday": tomorrow, "opens": "11:00", "closes": "14:00"}]
    client.put(f"{url}/hours/menu", json={"own_hours": True, "hours": kitchen}, headers=CHEF)
    res = order(client, osteria, [large_pizza(osteria)])
    assert res.status_code == 409 and "closed" in res.json()["detail"]
    menu = client.get("/shop/menu", params=OSTERIA).json()["ordering"]
    assert not menu["open_now"] and menu["later_times"][0].endswith("11:30:00-06:00")

    client.put(f"{url}/hours/menu", json={"own_hours": True, "hours": kitchen, "rules": {"schedule_days": 0}}, headers=CHEF)
    assert client.get("/shop/menu", params=OSTERIA).json()["ordering"]["later_times"] == []  # today only

    # A closed day closes online ordering too.
    client.put(f"{url}/hours/menu", json={"own_hours": False}, headers=CHEF)
    today = datetime.now(TZ).date().isoformat()
    client.put(f"{url}/hours", json={"timezone": "America/Chicago", "hours": ALL_WEEK, "closures": [{"day": today}]}, headers=CHEF)
    assert not client.get("/shop/menu", params=OSTERIA).json()["ordering"]["open_now"]


def test_ticket_sales_close_before_the_date(client: TestClient, venue: dict) -> None:  # noqa: F811
    assert client.get("/shop/events", params=VENUE).json()
    client.put(f"{venue['url']}/hours/events", json={"rules": {"sales_close_minutes": 10080}}, headers=VENUE_OWNER)  # a week; the date is in 5 days
    assert client.get("/shop/events", params=VENUE).json() == []
    res = buy(client, venue, 1)
    assert res.status_code == 409 and "closed" in res.json()["detail"]
    client.put(f"{venue['url']}/hours/events", json={"rules": {"sales_close_minutes": 60}}, headers=VENUE_OWNER)
    assert buy(client, venue, 1).status_code == 201


def test_rentals_follow_open_days_and_notice(client: TestClient, shop: dict) -> None:  # noqa: F811
    url, kayak = shop["url"], shop["kayak"]
    others = [{"weekday": d, "opens": "08:00", "closes": "18:00"} for d in range(7) if d != DAY.weekday()]
    client.put(f"{url}/hours", json={"timezone": "America/Chicago", "hours": others}, headers=RENT_OWNER)
    assert client.get(f"/shop/rentals/{kayak['id']}/times", params={"host": "rent.kiki.localhost", "day": DAY.isoformat(), "hours": 2}).json() == []
    res = rent(client, kayak, start=at(9), length=2, quantity=1)
    assert res.status_code == 409 and "closed" in res.json()["detail"]

    # Rentals keep their own hours: open every day.
    client.put(f"{url}/hours/rentals", json={"own_hours": True, "hours": ALL_WEEK}, headers=RENT_OWNER)
    assert client.get(f"/shop/rentals/{kayak['id']}/times", params={"host": "rent.kiki.localhost", "day": DAY.isoformat(), "hours": 2}).json()
    client.put(f"{url}/hours/rentals", json={"own_hours": True, "hours": ALL_WEEK, "rules": {"min_notice_hours": 720}}, headers=RENT_OWNER)
    res = rent(client, kayak, start=at(9), length=2, quantity=1)
    assert res.status_code == 409 and "720 hours ahead" in res.json()["detail"]
    client.put(f"{url}/hours/rentals", json={"own_hours": True, "hours": ALL_WEEK, "rules": {"min_notice_hours": 0}}, headers=RENT_OWNER)
    assert rent(client, kayak, start=at(9), length=2, quantity=1).status_code == 201


def test_store_shows_its_hours(client: TestClient, osteria: dict) -> None:  # noqa: F811
    url = osteria["url"]
    lunch = [{"weekday": 0, "opens": "11:00", "closes": "14:00"}, {"weekday": 0, "opens": "17:00", "closes": "22:00"}]
    holiday = (datetime.now(TZ).date() + timedelta(days=3)).isoformat()
    client.put(f"{url}/hours", json={"timezone": "America/Chicago", "hours": lunch, "closures": [{"day": holiday, "reason": "Staff party"}]}, headers=CHEF)
    client.put(f"{url}/hours/menu", json={"own_hours": True, "hours": lunch[1:]}, headers=CHEF)
    store = client.get("/public/business", params=OSTERIA).json()
    assert store["hours"] == [{"weekday": 0, "opens": "11:00", "closes": "14:00"}, {"weekday": 0, "opens": "17:00", "closes": "22:00"}]
    assert store["closures"] == [{"day": holiday, "reason": "Staff party"}]
    assert store["own_hours"] == [{"label": "Online ordering", "hours": [{"weekday": 0, "opens": "17:00", "closes": "22:00"}]}]
