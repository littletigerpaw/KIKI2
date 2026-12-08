"""Class packs and the Fitness starter template: buying a pack, spending credits on classes and
event tickets, getting them back on cancel, expiry, and the team's counter tools."""

from datetime import UTC, datetime, timedelta
from zoneinfo import ZoneInfo

import pytest
from fastapi.testclient import TestClient

from app.emails import read_outbox
from tests.conftest import auth

OWNER = auth("owner@flow.com")
STAFF = auth("desk@flow.com")
KIM = {"Authorization": "Bearer dev-customer:kim@mail.com"}
LEO = {"Authorization": "Bearer dev-customer:leo@mail.com"}
HOST = {"host": "flow.kiki.localhost"}
TZ = ZoneInfo("America/Chicago")
DAY = datetime.now(TZ).date() + timedelta(days=3)


def at(hour: int) -> str:
    return datetime(DAY.year, DAY.month, DAY.day, hour, 0, tzinfo=TZ).isoformat()


@pytest.fixture
def studio(client: TestClient) -> dict:
    res = client.post("/businesses", json={"name": "Flow Yoga", "slug": "flow", "industry": "fitness", "style": "yoga"}, headers=OWNER)
    assert res.status_code == 201, res.text
    bid = res.json()["id"]
    url = f"/businesses/{bid}"
    client.post(f"{url}/members", json={"email": "desk@flow.com", "role": "staff"}, headers=OWNER)
    hours = [{"weekday": d, "opens": "06:00", "closes": "21:00"} for d in range(7)]
    client.put(f"{url}/booking-settings", json={"timezone": "America/Chicago", "slot_minutes": 60, "min_notice_minutes": 0, "max_days_ahead": 30, "hours": hours}, headers=OWNER)
    for who in (KIM, LEO):
        client.post("/shop/account", params=HOST, json={"display_name": "Kim" if who is KIM else "Leo"}, headers=who)
    services = {s["name"]: s for s in client.get(f"{url}/services", headers=OWNER).json()}
    # Bookable at any free time here (the timetable has its own tests).
    flow = {**services["Vinyasa Flow"], "class_times": []}
    services["Vinyasa Flow"] = client.put(f"{url}/services/{flow['id']}", json={k: v for k, v in flow.items() if k != "id"}, headers=OWNER).json()
    plans = {p["name"]: p for p in client.get(f"{url}/pack-plans", headers=OWNER).json()}
    return {"id": bid, "url": url, "flow": services["Vinyasa Flow"], "plans": plans}


def buy_pack(client: TestClient, plan_id: str, who: dict = KIM):
    return client.post("/shop/packs", params=HOST, json={"plan_id": plan_id}, headers=who)


def book(client: TestClient, studio: dict, hour: int, who: dict | None = KIM, **extra):
    body = {"service_id": studio["flow"]["id"], "start": at(hour), "name": "Kim Lee", "email": "kim@mail.com", **extra}
    return client.post("/shop/bookings", params=HOST, json=body, headers=who or {})


def test_fitness_template_starts_with_classes_packs_membership_and_waiver(client: TestClient, studio: dict) -> None:
    url = studio["url"]
    business = client.get(url, headers=OWNER).json()
    on = {m["module"] for m in business["modules"] if m["enabled"]}
    assert {"bookings", "packs", "memberships", "waivers"} <= on
    services = client.get(f"{url}/services", headers=OWNER).json()
    assert {s["name"] for s in services} == {"Vinyasa Flow", "Gentle Yoga", "Private yoga session"}
    assert studio["flow"]["capacity"] == 20
    plans = studio["plans"]
    assert plans["10-class pack"]["credits"] == 10 and plans["10-class pack"]["price_cents"] == 17600  # $22 drop-in, 20% off
    assert plans["Intro offer: 3 classes"]["expires_days"] == 30
    assert [p["name"] for p in client.get("/shop/packs", params=HOST).json()][0] == "Intro offer: 3 classes"
    assert client.get("/shop/packs", params=HOST).json()[0]["covers"] == ["All classes & appointments"]
    assert any(p["name"] == "Unlimited monthly" for p in client.get(f"{url}/member-plans", headers=OWNER).json())
    assert [w["name"] for w in client.get(f"{url}/waiver-forms", headers=OWNER).json()] == ["Liability waiver"]
    # Other styles get their own classes; other industries get no sample content.
    gym = client.post("/businesses", json={"name": "Iron Box", "slug": "ironbox", "industry": "fitness", "style": "boxing"}, headers=OWNER).json()
    assert "Boxing Fundamentals" in {s["name"] for s in client.get(f"/businesses/{gym['id']}/services", headers=OWNER).json()}
    shop = client.post("/businesses", json={"name": "Plain", "slug": "plainshop", "industry": "retail"}, headers=OWNER).json()
    assert client.get(f"/businesses/{shop['id']}/pack-plans", headers=OWNER).json() == []


def test_buying_and_using_a_pack_for_classes(client: TestClient, studio: dict) -> None:
    plan = studio["plans"]["5-class pack"]
    assert client.post("/shop/packs", params=HOST, json={"plan_id": plan["id"]}).status_code == 401  # must be signed in
    pack = buy_pack(client, plan["id"]).json()
    assert pack["credits_left"] == 5 and pack["usable"] and pack["holder_email"] == "kim@mail.com"
    assert pack["expires_at"] is not None
    kinds = {e["kind"] for e in read_outbox()}
    assert {"pack", "pack_sold"} <= kinds

    usable = client.get("/shop/packs/usable", params={**HOST, "kind": "service", "id": studio["flow"]["id"]}, headers=KIM).json()
    assert [u["id"] for u in usable] == [pack["id"]]
    assert client.get("/shop/packs/usable", params={**HOST, "kind": "service", "id": studio["flow"]["id"]}).json() == []  # guests

    booked = book(client, studio, 9, pack_id=pack["id"], party_size=2)
    assert booked.status_code == 201, booked.text
    assert booked.json()["pack_credits"] == 2
    mine = client.get("/shop/packs/mine", params=HOST, headers=KIM).json()[0]
    assert mine["credits_left"] == 3 and mine["history"][0]["kind"] == "use" and "Vinyasa Flow" in mine["history"][0]["label"]

    # Not enough credits, someone else's pack, and guests can't use it; nothing is booked or spent.
    assert book(client, studio, 10, pack_id=pack["id"], party_size=4).status_code == 409
    assert book(client, studio, 10, who=LEO, pack_id=pack["id"]).status_code == 404
    assert book(client, studio, 10, who=None, pack_id=pack["id"]).status_code == 401
    assert client.get("/shop/packs/mine", params=HOST, headers=KIM).json()[0]["credits_left"] == 3

    # Cancelling gives the credits back, once.
    cancelled = client.post(f"/shop/bookings/{booked.json()['id']}/cancel", params=HOST, headers=KIM)
    assert cancelled.status_code == 200
    assert client.get("/shop/packs/mine", params=HOST, headers=KIM).json()[0]["credits_left"] == 5
    client.patch(f"{studio['url']}/bookings/{booked.json()['id']}", json={"status": "cancelled"}, headers=OWNER)
    assert client.get("/shop/packs/mine", params=HOST, headers=KIM).json()[0]["credits_left"] == 5

    # The team cancelling also gives credits back.
    again = book(client, studio, 11, pack_id=pack["id"]).json()
    assert client.patch(f"{studio['url']}/bookings/{again['id']}", json={"status": "cancelled"}, headers=OWNER).status_code == 200
    assert client.get("/shop/packs/mine", params=HOST, headers=KIM).json()[0]["credits_left"] == 5


def test_expired_and_switched_off_packs_cant_be_used(client: TestClient, studio: dict) -> None:
    url = studio["url"]
    pack = buy_pack(client, studio["plans"]["Intro offer: 3 classes"]["id"]).json()
    past = (datetime.now(UTC) - timedelta(days=1)).isoformat()
    assert client.post(f"{url}/packs/{pack['id']}/expiry", json={"expires_at": past}, headers=STAFF).status_code == 403
    assert client.post(f"{url}/packs/{pack['id']}/expiry", json={"expires_at": past}, headers=OWNER).json()["usable"] is False
    assert book(client, studio, 9, pack_id=pack["id"]).status_code == 409
    assert client.get("/shop/packs/usable", params={**HOST, "kind": "service", "id": studio["flow"]["id"]}, headers=KIM).json() == []
    client.post(f"{url}/packs/{pack['id']}/expiry", json={"expires_at": None}, headers=OWNER)
    client.post(f"{url}/packs/{pack['id']}/status", json={"status": "disabled"}, headers=OWNER)
    assert book(client, studio, 9, pack_id=pack["id"]).status_code == 409
    client.post(f"{url}/packs/{pack['id']}/status", json={"status": "active"}, headers=OWNER)
    assert book(client, studio, 9, pack_id=pack["id"]).status_code == 201


def test_team_sells_uses_and_adjusts_packs(client: TestClient, studio: dict) -> None:
    url, plan = studio["url"], studio["plans"]["10-class pack"]
    give = {"plan_id": plan["id"], "name": "Ana Ruiz", "email": "Ana@Mail.com", "paid_in_person": True}
    assert client.post(f"{url}/packs", json=give, headers=STAFF).status_code == 403
    pack = client.post(f"{url}/packs", json=give, headers=OWNER).json()
    assert pack["source"] == "sold" and pack["credits_left"] == 10 and pack["holder_email"] == "ana@mail.com"

    used = client.post(f"{url}/packs/{pack['id']}/use", json={"credits": 1, "note": "6am walk-in"}, headers=STAFF).json()
    assert used["credits_left"] == 9 and used["history"][0]["by_email"] == "desk@flow.com"
    assert client.post(f"{url}/packs/{pack['id']}/adjust", json={"credits": 2}, headers=OWNER).status_code == 422  # needs a reason
    assert client.post(f"{url}/packs/{pack['id']}/adjust", json={"credits": -20, "note": "x"}, headers=OWNER).status_code == 409
    adjusted = client.post(f"{url}/packs/{pack['id']}/adjust", json={"credits": 2, "note": "Class cancelled by us"}, headers=OWNER).json()
    assert adjusted["credits_left"] == 11

    page = client.get(f"{url}/packs", params={"q": "ruiz"}, headers=STAFF).json()
    assert len(page["packs"]) == 1 and page["credits_outstanding"] == 11 and page["sold_cents"] == plan["price_cents"]
    assert client.get(f"{url}/pack-plans", headers=OWNER).json()[2]["sold"] == 1

    # The pack is on Ana's account, so she can use it online.
    ana = {"Authorization": "Bearer dev-customer:ana@mail.com"}
    assert book(client, studio, 9, who=ana, pack_id=pack["id"]).status_code == 201


def test_plans_and_event_tickets(client: TestClient, studio: dict) -> None:
    url = studio["url"]
    client.put(f"{url}/modules", json={"enabled": ["bookings", "packs", "events"]}, headers=OWNER)
    event = client.post(f"{url}/events", json={"name": "Full moon workshop", "venue_name": "Studio 1", "duration_minutes": 90,
                                              "ticket_types": [{"name": "General", "price_cents": 3500}], "max_per_order": 4, "cancel_hours": 24}, headers=OWNER).json()
    start = datetime(DAY.year, DAY.month, DAY.day, 19, 0, tzinfo=TZ).isoformat()
    date = client.post(f"{url}/events/{event['id']}/dates", json={"starts_at": start, "capacity": 10}, headers=OWNER).json()[0]

    bad = {"name": "X", "credits": 0, "price_cents": 100, "applies_to": [{"kind": "service"}]}
    assert client.post(f"{url}/pack-plans", json=bad, headers=OWNER).status_code == 422
    plan = {"name": "Workshop pass", "credits": 4, "price_cents": 10000, "applies_to": [{"kind": "event", "id": event["id"]}]}
    assert client.post(f"{url}/pack-plans", json=plan, headers=STAFF).status_code == 403
    created = client.post(f"{url}/pack-plans", json=plan, headers=OWNER).json()
    assert created["expires_days"] is None
    targets = client.get(f"{url}/pack-plans/targets", headers=OWNER).json()
    assert {"kind": "event", "id": event["id"], "name": "Full moon workshop"} in targets

    classes = buy_pack(client, studio["plans"]["5-class pack"]["id"]).json()
    workshop = buy_pack(client, created["id"]).json()
    assert workshop["covers"] == ["Full moon workshop"] and workshop["expires_at"] is None
    assert book(client, studio, 9, pack_id=workshop["id"]).status_code == 409  # doesn't cover classes

    tickets = {"session_id": date["id"], "lines": [{"type": "General", "quantity": 2}], "name": "Kim Lee", "email": "kim@mail.com"}
    assert client.post("/shop/tickets", params=HOST, json={**tickets, "pack_id": classes["id"]}, headers=KIM).status_code == 409
    assert client.post("/shop/tickets/pay", params=HOST, json={**tickets, "pack_id": workshop["id"]}, headers=KIM).json()["required"] is False
    bought = client.post("/shop/tickets", params=HOST, json={**tickets, "pack_id": workshop["id"]}, headers=KIM)
    assert bought.status_code == 201, bought.text
    order = bought.json()
    assert order["order"]["total_cents"] == 0 and order["order"]["pack_credits"] == 2
    mine = {p["id"]: p for p in client.get("/shop/packs/mine", params=HOST, headers=KIM).json()}
    assert mine[workshop["id"]]["credits_left"] == 2 and mine[classes["id"]]["credits_left"] == 5

    cancelled = client.post(f"/shop/tickets/{order['order']['id']}/cancel", params={**HOST, "key": order["access_key"]})
    assert cancelled.status_code == 200
    mine = {p["id"]: p for p in client.get("/shop/packs/mine", params=HOST, headers=KIM).json()}
    assert mine[workshop["id"]]["credits_left"] == 4

    # Deleting a plan stops sales; packs already bought keep working.
    assert client.delete(f"{url}/pack-plans/{created['id']}", headers=OWNER).status_code == 204
    assert buy_pack(client, created["id"]).status_code == 404
    assert client.post("/shop/tickets", params=HOST, json={**tickets, "pack_id": workshop["id"]}, headers=KIM).status_code == 201


def test_packs_need_the_module(client: TestClient, studio: dict) -> None:
    client.put(f"{studio['url']}/modules", json={"enabled": ["bookings"]}, headers=OWNER)
    assert client.get("/shop/packs", params=HOST).status_code == 404
    assert buy_pack(client, studio["plans"]["5-class pack"]["id"]).status_code == 404
