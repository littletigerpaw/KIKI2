"""Restaurants: menu with choices, pricing, ordering rules, the kitchen, and table reservations."""

from datetime import datetime, timedelta
from zoneinfo import ZoneInfo

import pytest
from fastapi.testclient import TestClient

from app.emails import read_outbox
from tests.conftest import auth

OWNER = auth("chef@osteria.com")
COOK = auth("cook@osteria.com")
OTHER = auth("leo@luna.com")
KIM = {"Authorization": "Bearer dev-customer:kim@mail.com"}
HOST = {"host": "osteria.kiki.localhost"}
TZ = ZoneInfo("America/Chicago")
ADDRESS = {"line1": "1 Main St", "city": "Austin", "postal_code": "78701", "country": "US"}

PIZZA_CHOICES = [
    {"name": "Size", "min": 1, "max": 1, "options": [{"name": "Regular"}, {"name": "Large", "price_cents": 400}]},
    {"name": "Extras", "min": 0, "max": 2, "options": [{"name": "Burrata", "price_cents": 350}, {"name": "Basil"}, {"name": "Chili oil", "price_cents": 100}]},
]


@pytest.fixture
def osteria(client: TestClient) -> dict:
    bid = client.post("/businesses", json={"name": "Osteria", "slug": "osteria", "industry": "restaurant"}, headers=OWNER).json()["id"]
    client.post(f"/businesses/{bid}/members", json={"email": "cook@osteria.com", "role": "staff"}, headers=OWNER)
    url = f"/businesses/{bid}"
    mains = client.post(f"{url}/menu/sections", json={"name": "Pizza"}, headers=OWNER).json()
    pizza = client.post(
        f"{url}/menu/items",
        json={"section_id": mains["id"], "name": "Margherita", "price_cents": 1400, "tags": ["vegetarian"], "choices": PIZZA_CHOICES},
        headers=OWNER,
    ).json()
    tiramisu = client.post(f"{url}/menu/items", json={"section_id": mains["id"], "name": "Tiramisu", "price_cents": 900}, headers=OWNER).json()
    settings = {"ordering_paused": False, "pickup_enabled": True, "delivery_enabled": True, "delivery_fee_cents": 500, "delivery_min_cents": 2000, "delivery_area": "Within 3 miles", "prep_minutes": 20}
    assert client.put(f"{url}/ordering-settings", json=settings, headers=OWNER).status_code == 200
    return {"id": bid, "url": url, "pizza": pizza, "tiramisu": tiramisu}


def large_pizza(osteria: dict, qty: int = 1, extras: list[str] | None = None) -> dict:
    return {"item_id": osteria["pizza"]["id"], "quantity": qty, "choices": [{"group": "Size", "options": ["Large"]}, {"group": "Extras", "options": extras or []}]}


def order(client: TestClient, osteria: dict, lines: list, kind: str = "pickup", headers: dict | None = None, **extra):
    body = {"lines": lines, "kind": kind, "name": "Kim Lee", "email": "kim@mail.com", "phone": "512-555-0100", **extra}
    if kind == "delivery":
        body.setdefault("address", ADDRESS)
    return client.post("/shop/food-orders", params=HOST, json=body, headers=headers or {})


def test_menu_choices_are_checked(client: TestClient, osteria: dict) -> None:
    item = {"section_id": osteria["pizza"]["section_id"], "name": "Bad", "price_cents": 100}
    assert client.post(f"{osteria['url']}/menu/items", json={**item, "choices": [{"name": "Size", "min": 2, "max": 1, "options": [{"name": "A"}]}]}, headers=OWNER).status_code == 422
    assert client.post(f"{osteria['url']}/menu/items", json={**item, "tags": ["deep-fried"]}, headers=OWNER).status_code == 422
    assert client.post(f"{osteria['url']}/menu/items", json=item, headers=COOK).status_code == 403
    menu = client.get("/shop/menu", params=HOST).json()
    assert [i["name"] for i in menu["sections"][0]["items"]] == ["Margherita", "Tiramisu"]
    assert menu["ordering"]["delivery_fee_cents"] == 500


def test_bag_is_priced_on_the_server(client: TestClient, osteria: dict) -> None:
    bag = {"lines": [large_pizza(osteria, 2, ["Burrata", "Chili oil"]), {"item_id": osteria["tiramisu"]["id"], "quantity": 1}], "kind": "delivery", "tip_cents": 300}
    q = client.post("/shop/menu/quote", params=HOST, json=bag).json()
    assert q["lines"][0]["unit_price_cents"] == 1400 + 400 + 350 + 100
    assert (q["subtotal_cents"], q["delivery_fee_cents"], q["total_cents"]) == (2 * 2250 + 900, 500, 5400 + 500 + 300)

    def problems(line: dict) -> list[str]:
        return client.post("/shop/menu/quote", params=HOST, json={"lines": [line], "kind": "pickup"}).json()["problems"]

    assert problems({"item_id": osteria["pizza"]["id"], "quantity": 1}) == ["Margherita: choose exactly 1 for Size"]
    assert problems(large_pizza(osteria, extras=["Burrata", "Basil", "Chili oil"])) == ["Margherita: choose 0 to 2 for Extras"]
    assert problems({**large_pizza(osteria), "choices": [{"group": "Size", "options": ["Huge"]}]})
    small = client.post("/shop/menu/quote", params=HOST, json={"lines": [{"item_id": osteria["tiramisu"]["id"], "quantity": 1}], "kind": "delivery"}).json()
    assert small["problems"] == ["Delivery orders need at least $20.00 of food"]


def test_ordering_and_the_kitchen(client: TestClient, osteria: dict) -> None:
    placed = order(client, osteria, [large_pizza(osteria)], tip_cents=200).json()
    o = placed["order"]
    assert (o["number"], o["status"], o["total_cents"]) == (101, "new", 1800 + 200)
    kinds = [e["kind"] for e in read_outbox()]
    assert "food_received" in kinds and "new_food_order" in kinds

    # Guests follow their order with its private link only.
    assert client.get(f"/shop/food-orders/{o['id']}", params={**HOST, "key": placed["access_key"]}).json()["status"] == "new"
    assert client.get(f"/shop/food-orders/{o['id']}", params={**HOST, "key": "guess"}).status_code == 404

    url = f"{osteria['url']}/food-orders/{o['id']}"
    assert [x["id"] for x in client.get(f"{osteria['url']}/food-orders", headers=COOK).json()] == [o["id"]]
    assert client.patch(url, json={"status": "preparing"}, headers=COOK).status_code == 200
    assert client.patch(url, json={"status": "out_for_delivery"}, headers=COOK).status_code == 409  # pickup order
    assert client.patch(url, json={"status": "ready"}, headers=COOK).status_code == 200
    assert any(e["kind"] == "food_ready" for e in read_outbox())
    assert client.patch(url, json={"status": "completed"}, headers=COOK).status_code == 200
    assert client.get(f"{osteria['url']}/food-orders", headers=COOK).json() == []  # off the active board
    assert client.get(f"{osteria['url']}/food-orders", params={"view": "day"}, headers=OWNER).json()[0]["status"] == "completed"
    assert client.get(f"{osteria['url']}/food-orders", headers=OTHER).status_code == 404


def test_sold_out_paused_and_closed(client: TestClient, osteria: dict) -> None:
    client.patch(f"{osteria['url']}/menu/items/{osteria['tiramisu']['id']}/sold-out", json={"sold_out": True}, headers=COOK)
    res = order(client, osteria, [{"item_id": osteria["tiramisu"]["id"], "quantity": 1}])
    assert res.status_code == 409 and "sold out" in res.json()["detail"]

    client.put(f"{osteria['url']}/ordering-settings/pause", json={"paused": True}, headers=COOK)
    assert order(client, osteria, [large_pizza(osteria)]).status_code == 409
    client.put(f"{osteria['url']}/ordering-settings/pause", json={"paused": False}, headers=COOK)

    # With opening hours set and none of them now, only later times can be chosen.
    now = datetime.now(TZ)
    tomorrow = (now + timedelta(days=1)).weekday()
    hours = [{"weekday": tomorrow, "opens": "11:00", "closes": "14:00"}]
    client.put(f"{osteria['url']}/booking-settings", json={"timezone": "America/Chicago", "slot_minutes": 30, "min_notice_minutes": 0, "max_days_ahead": 30, "hours": hours}, headers=OWNER)
    res = order(client, osteria, [large_pizza(osteria)])
    assert res.status_code == 409 and "closed" in res.json()["detail"]
    times = client.get("/shop/menu", params=HOST).json()["ordering"]["later_times"]
    assert times and times[0].endswith("11:30:00-06:00")  # opens 11:00 + 20 min prep, on the quarter hour
    assert order(client, osteria, [large_pizza(osteria)], scheduled_for=times[0]).status_code == 201
    assert order(client, osteria, [large_pizza(osteria)], scheduled_for=times[0].replace("11:30", "11:37")).status_code == 409


def test_delivery_needs_an_address_and_customers_see_their_orders(client: TestClient, osteria: dict) -> None:
    body = {"lines": [large_pizza(osteria, 2)], "kind": "delivery", "name": "Kim", "email": "kim@mail.com", "phone": "512-555-0100"}
    assert client.post("/shop/food-orders", params=HOST, json=body).status_code == 422
    client.post("/shop/account", params=HOST, json={"display_name": "Kim"}, headers=KIM)
    placed = order(client, osteria, [large_pizza(osteria, 2)], kind="delivery", headers=KIM).json()
    assert placed["order"]["delivery_fee_cents"] == 500
    mine = client.get("/shop/food-orders", params=HOST, headers=KIM).json()
    assert [m["order"]["number"] for m in mine] == [101] and mine[0]["access_key"] == placed["access_key"]


def test_table_reservations(client: TestClient, osteria: dict) -> None:
    url = osteria["url"]
    hours = [{"weekday": d, "opens": "17:00", "closes": "22:00"} for d in range(7)]
    client.put(f"{url}/booking-settings", json={"timezone": "America/Chicago", "slot_minutes": 30, "min_notice_minutes": 0, "max_days_ahead": 30, "hours": hours}, headers=OWNER)
    assert client.get("/shop/reservations", params=HOST).status_code == 404  # not set up yet
    settings = {"enabled": True, "duration_minutes": 90, "guests_per_slot": 10, "max_party": 6}
    assert client.put(f"{url}/reservation-settings", json={**settings, "max_party": 12}, headers=OWNER).status_code == 422
    assert client.put(f"{url}/reservation-settings", json=settings, headers=COOK).status_code == 403
    assert client.put(f"{url}/reservation-settings", json=settings, headers=OWNER).status_code == 200

    info = client.get("/shop/reservations", params=HOST).json()
    assert info["max_party"] == 6
    assert client.get("/shop/services", params=HOST).status_code == 404  # bookings module is off; tables stay separate
    day = datetime.now(TZ).date() + timedelta(days=2)
    seven = datetime(day.year, day.month, day.day, 19, tzinfo=TZ).isoformat()

    def reserve(party: int):
        body = {"service_id": info["service_id"], "start": seven, "party_size": party, "name": "Kim", "email": "kim@mail.com"}
        return client.post("/shop/bookings", params=HOST, json=body)

    assert reserve(7).status_code == 422  # over the online limit
    assert reserve(6).status_code == 201
    assert reserve(4).status_code == 201
    assert reserve(1).status_code == 409  # 10 guests already arriving at 7:00
    schedule = client.get(f"{url}/bookings", params={"start": day.isoformat()}, headers=COOK).json()
    assert [(b["service_name"], b["party_size"]) for b in schedule] == [("Table reservation", 6), ("Table reservation", 4)]
    assert client.get(f"{url}/services", headers=OWNER).json() == []  # the table isn't listed as a service


def test_ordering_at_the_table(client: TestClient, osteria: dict) -> None:
    url = osteria["url"]
    assert client.put(f"{url}/table-ordering", json={"on": True, "tables": []}, headers=OWNER).status_code == 422
    assert client.put(f"{url}/table-ordering", json={"on": True, "tables": ["1", "2", " Patio  2 ", "patio 2", ""]}, headers=COOK).status_code == 403
    saved = client.put(f"{url}/table-ordering", json={"on": True, "tables": ["1", "2", " Patio  2 ", "patio 2", ""]}, headers=OWNER).json()
    assert saved["tables"] == ["1", "2", "Patio 2"]
    assert client.get("/shop/menu", params=HOST).json()["ordering"]["tables"] == ["1", "2", "Patio 2"]

    body = {"lines": [large_pizza(osteria)], "kind": "table", "table": "Patio 2", "name": "Kim", "email": "kim@mail.com", "tip_cents": 300}
    res = client.post("/shop/food-orders", params=HOST, json=body)
    assert res.status_code == 201, res.text
    placed = res.json()["order"]
    assert (placed["kind"], placed["table_label"], placed["phone"]) == ("table", "Patio 2", "")
    kitchen = client.get(f"{url}/food-orders", headers=COOK).json()
    assert any(o["table_label"] == "Patio 2" for o in kitchen)

    assert client.post("/shop/food-orders", params=HOST, json={**body, "table": "99"}).status_code == 409  # not one of theirs
    later = client.post("/shop/food-orders", params=HOST, json={**body, "scheduled_for": "2030-01-01T12:00:00-06:00"})
    assert later.status_code == 422
    assert client.post("/shop/food-orders", params=HOST, json={**body, "kind": "pickup", "table": None}).status_code == 422  # pickup needs a phone
    client.put(f"{url}/table-ordering", json={"on": False, "tables": ["1"]}, headers=OWNER)
    assert client.post("/shop/food-orders", params=HOST, json={**body, "table": "1"}).status_code == 409
