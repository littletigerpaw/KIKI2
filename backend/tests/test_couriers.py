"""Courier delivery (with the test courier) and the menu file for delivery apps."""

import csv
import io

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import text

from app import couriers
from app.emails import read_outbox
from tests.conftest import auth, owner_engine

OWNER = auth("chef@osteria.com")
COOK = auth("cook@osteria.com")
HOST = {"host": "osteria.kiki.localhost"}
ADDRESS = {"line1": "1 Main St", "city": "Austin", "postal_code": "78701", "country": "US"}
SETTINGS = {
    "ordering_paused": False, "pickup_enabled": True, "delivery_enabled": True, "delivery_fee_cents": 500,
    "delivery_min_cents": 0, "prep_minutes": 20, "delivery_by": "courier", "courier_provider": "test", "courier_auto": True,
}


@pytest.fixture
def osteria(client: TestClient) -> dict:
    bid = client.post("/businesses", json={"name": "Osteria", "slug": "osteria", "industry": "restaurant"}, headers=OWNER).json()["id"]
    client.post(f"/businesses/{bid}/members", json={"email": "cook@osteria.com", "role": "staff"}, headers=OWNER)
    url = f"/businesses/{bid}"
    section = client.post(f"{url}/menu/sections", json={"name": "Pizza"}, headers=OWNER).json()["id"]
    pizza = client.post(
        f"{url}/menu/items",
        json={"section_id": section, "name": "=Margherita", "price_cents": 1400, "choices": [{"name": "Size", "min": 1, "max": 1, "options": [{"name": "Large", "price_cents": 400}]}]},
        headers=OWNER,
    ).json()
    assert client.put(f"{url}/ordering-settings", json=SETTINGS, headers=OWNER).status_code == 200
    return {"id": bid, "url": url, "pizza": pizza}


def deliver(client: TestClient, osteria: dict) -> dict:
    line = {"item_id": osteria["pizza"]["id"], "quantity": 2, "choices": [{"group": "Size", "options": ["Large"]}]}
    body = {"lines": [line], "kind": "delivery", "name": "Kim", "email": "kim@mail.com", "phone": "512-555-0100", "address": ADDRESS}
    res = client.post("/shop/food-orders", params=HOST, json=body)
    assert res.status_code == 201, res.text
    return res.json()


def age(order_id: str, column: str, seconds: int) -> None:
    """Pretend time passed: move a stored time back."""
    with owner_engine.begin() as conn:
        conn.execute(text(f"UPDATE food_orders SET {column} = {column} - make_interval(secs => :s) WHERE id = :id"), {"s": seconds, "id": order_id})


def test_the_courier_is_booked_and_moves_the_order_along(client: TestClient, osteria: dict) -> None:
    placed = deliver(client, osteria)
    oid, key = placed["order"]["id"], placed["access_key"]
    url = f"{osteria['url']}/food-orders/{oid}"

    started = client.patch(url, json={"status": "preparing"}, headers=COOK).json()
    assert (started["courier_provider"], started["courier_status"], started["courier_fee_cents"]) == ("test", "requested", 699)
    assert started["notice"] is None

    age(oid, "courier_requested_at", 31)
    board = client.get(f"{osteria['url']}/food-orders", headers=COOK).json()
    assert (board[0]["courier_status"], board[0]["courier_name"]) == ("assigned", "Alex (test courier)")

    # A courier is coming, so the team can't send it out themselves without cancelling first.
    client.patch(url, json={"status": "ready"}, headers=COOK)
    assert client.patch(url, json={"status": "out_for_delivery"}, headers=COOK).status_code == 409
    age(oid, "updated_at", 46)
    mine = client.get(f"/shop/food-orders/{oid}", params={**HOST, "key": key}).json()  # the customer's page syncs too
    assert (mine["status"], mine["courier_status"], mine["courier_fee_cents"]) == ("out_for_delivery", "picked_up", None)

    age(oid, "updated_at", 91)
    assert client.get(f"{osteria['url']}/food-orders", headers=COOK).json() == []  # delivered: off the board
    done = client.get(f"/shop/food-orders/{oid}", params={**HOST, "key": key}).json()
    assert (done["status"], done["courier_status"]) == ("completed", "delivered")
    assert "food_out_for_delivery" in [e["kind"] for e in read_outbox()]


def test_booking_cancelling_and_doing_it_yourself(client: TestClient, osteria: dict) -> None:
    client.put(f"{osteria['url']}/ordering-settings", json={**SETTINGS, "courier_auto": False}, headers=OWNER)
    oid = deliver(client, osteria)["order"]["id"]
    url = f"{osteria['url']}/food-orders/{oid}"
    assert client.patch(url, json={"status": "preparing"}, headers=COOK).json()["courier_status"] is None  # not automatic

    assert client.post(f"{url}/courier", headers=COOK).json()["courier_status"] == "requested"
    assert client.post(f"{url}/courier", headers=COOK).status_code == 409  # already booked
    assert client.delete(f"{url}/courier", headers=COOK).json()["courier_status"] == "cancelled"
    client.patch(url, json={"status": "ready"}, headers=COOK)
    assert client.patch(url, json={"status": "out_for_delivery"}, headers=COOK).status_code == 200  # own driver now

    client.post(f"{osteria['url']}/menu/items", json={"section_id": osteria["pizza"]["section_id"], "name": "x", "price_cents": 1}, headers=OWNER)
    line = {"item_id": osteria["pizza"]["id"], "quantity": 1, "choices": [{"group": "Size", "options": ["Large"]}]}
    pickup = client.post("/shop/food-orders", params=HOST, json={"lines": [line], "kind": "pickup", "name": "K", "email": "k@mail.com", "phone": "512-555-0100"}).json()
    assert client.post(f"{osteria['url']}/food-orders/{pickup['order']['id']}/courier", headers=COOK).status_code == 409  # pickup


def test_cancelling_an_order_cancels_its_courier(client: TestClient, osteria: dict) -> None:
    oid = deliver(client, osteria)["order"]["id"]
    url = f"{osteria['url']}/food-orders/{oid}"
    client.patch(url, json={"status": "preparing"}, headers=COOK)
    cancelled = client.patch(url, json={"status": "cancelled"}, headers=COOK).json()
    assert (cancelled["status"], cancelled["courier_status"]) == ("cancelled", "cancelled")


def test_real_services_say_they_arent_connected(client: TestClient, osteria: dict, monkeypatch: pytest.MonkeyPatch) -> None:
    options = {o["id"]: o["available"] for o in client.get(f"{osteria['url']}/couriers", headers=COOK).json()}
    assert options == {"test": True, "doordash": False, "uber": False}
    res = client.put(f"{osteria['url']}/ordering-settings", json={**SETTINGS, "courier_provider": "doordash"}, headers=OWNER)
    assert res.status_code == 422 and "isn't connected" in res.json()["detail"]
    assert client.put(f"{osteria['url']}/ordering-settings", json={**SETTINGS, "courier_provider": None}, headers=OWNER).status_code == 422

    # If the chosen service stops working, the kitchen still moves on and is told why.
    monkeypatch.setattr(couriers, "available", lambda: {"test": (False, ""), "doordash": (False, ""), "uber": (False, "")})
    oid = deliver(client, osteria)["order"]["id"]
    moved = client.patch(f"{osteria['url']}/food-orders/{oid}", json={"status": "preparing"}, headers=COOK).json()
    assert moved["status"] == "preparing" and "No courier was booked" in moved["notice"]


def test_menu_file_for_delivery_apps(client: TestClient, osteria: dict) -> None:
    res = client.get(f"{osteria['url']}/menu/export.csv", headers=OWNER)
    rows = list(csv.reader(io.StringIO(res.text)))
    assert rows[0][:4] == ["Section", "Item", "Description", "Price"]
    assert rows[1][1] == "'=Margherita" and rows[1][7:9] == ["Large", "4.00"]  # no spreadsheet formulas
    assert client.get(f"{osteria['url']}/menu/export.csv", headers=COOK).status_code == 403
