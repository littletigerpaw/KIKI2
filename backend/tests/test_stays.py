"""Stays: night-by-night prices (seasons, weekends), a cleaning fee once per stay, the room's own tax
rate, and guest limits."""

from datetime import date, timedelta

from fastapi.testclient import TestClient

from tests.conftest import auth

OWNER = auth("owner@inn.com")
HOST = {"host": "inn.kiki.localhost"}


def _next(weekday: int, after: date | None = None) -> date:
    d = (after or date.today()) + timedelta(days=14)
    return d + timedelta(days=(weekday - d.weekday()) % 7)


def test_prices_by_night_fees_and_tax(client: TestClient) -> None:
    bid = client.post("/businesses", json={"name": "The Inn", "slug": "inn", "industry": "stays"}, headers=OWNER).json()["id"]
    items = {i["name"]: i for i in client.get("/shop/rentals", params=HOST).json()}
    cottage = items["Garden cottage"]
    assert cottage["kind"] == "lodging" and cottage["cleaning_fee_cents"] == 7500 and cottage["max_guests"] == 4

    thursday = _next(3)
    while 6 <= thursday.month <= 8 or (thursday + timedelta(days=3)).month in (6, 7, 8):  # keep the summer season out of this check
        thursday = _next(3, thursday)
    q = client.get(f"/shop/rentals/{cottage['id']}/quote", params={**HOST, "start_date": thursday.isoformat(), "length": 3}).json()
    assert [(n["price_cents"], n["label"]) for n in q["nights"]] == [(24900, ""), (27900, "Weekend"), (27900, "Weekend")]
    assert q["cleaning_fee_cents"] == 7500 and q["subtotal_cents"] == 24900 + 2 * 27900 + 7500

    # The room type's own lodging tax applies to the whole stay.
    body = {k: cottage[k] for k in ("name", "category", "description", "images", "rate_unit", "kind", "price_cents", "units", "min_length", "max_length",
                                    "deposit_cents", "pickup_time", "return_time", "location", "cancel_hours", "weekend_price_cents", "seasons",
                                    "cleaning_fee_cents", "max_guests")}
    saved = client.put(f"/businesses/{bid}/rental-items/{cottage['id']}", json={**body, "tax_percent": "12.5"}, headers=OWNER)
    assert saved.status_code == 200, saved.text
    q = client.get(f"/shop/rentals/{cottage['id']}/quote", params={**HOST, "start_date": thursday.isoformat(), "length": 3}).json()
    assert q["tax_cents"] == round(q["subtotal_cents"] * 0.125)

    stay = {"item_id": cottage["id"], "start_date": thursday.isoformat(), "length": 3, "name": "Kim Lee", "email": "kim@mail.com"}
    assert client.post("/shop/rentals", params=HOST, json={**stay, "guests": 6}).json()["detail"] == "Up to 4 guests"
    booked = client.post("/shop/rentals", params=HOST, json={**stay, "guests": 3})
    assert booked.status_code == 201, booked.text
    assert booked.json()["rental"]["total_cents"] == q["total_cents"] and booked.json()["rental"]["guests"] == 3


def test_seasons_win_and_can_wrap_the_new_year(client: TestClient) -> None:
    from app.models import RentalItem
    from app.rentals import nightly
    room = RentalItem(rate_unit="night", price_cents=10000, weekend_price_cents=12000,
                      seasons=[{"name": "Holidays", "start": "12-20", "end": "01-05", "price_cents": 20000}])
    assert nightly(room, date(2027, 12, 31)) == (20000, "Holidays")
    assert nightly(room, date(2028, 1, 3)) == (20000, "Holidays")
    friday = date(2027, 3, 5)
    assert friday.weekday() == 4 and nightly(room, friday) == (12000, "Weekend")
    assert nightly(room, date(2027, 3, 3)) == (10000, "")
