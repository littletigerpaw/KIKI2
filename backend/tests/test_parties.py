"""Party packages: the price includes some guests, extra guests cost more, there's a most; with a
party room, add-ons, the birthday child and a deposit from the kids' starter."""

from fastapi.testclient import TestClient

from tests.conftest import auth

OWNER = auth("owner@jump.com")
HOST = {"host": "jump.kiki.localhost"}


def test_a_birthday_party(client: TestClient) -> None:
    bid = client.post("/businesses", json={"name": "Jump Zone", "slug": "jump", "industry": "kids"}, headers=OWNER).json()["id"]
    party = next(s for s in client.get("/shop/services", params=HOST).json() if s["name"] == "Birthday party package")
    assert (party["included_guests"], party["extra_guest_cents"], party["max_guests"]) == (10, 1500, 25)
    assert party["pay_mode"] == "deposit" and {a["name"] for a in party["add_ons"]} >= {"Pizza for the group"}

    day = client.get(f"/shop/services/{party['id']}/days", params=HOST).json()["days"][1]
    start = client.get(f"/shop/services/{party['id']}/availability", params={**HOST, "date": day}).json()["slots"][0]["start"]
    body = {"service_id": party["id"], "start": start, "name": "Kim Lee", "email": "kim@mail.com",
            "new_profile": {"name": "Mia", "details": {"birthday": "2019-03-04", "allergies": "Peanuts"}}}
    assert client.post("/shop/bookings", params=HOST, json=body).json()["detail"] == "How many guests are coming?"
    assert client.post("/shop/bookings", params=HOST, json={**body, "guests": 30}).json()["detail"] == "Up to 25 guests"
    made = client.post("/shop/bookings", params=HOST, json={**body, "guests": 14, "add_ons": ["Pizza for the group"]})
    assert made.status_code == 201, made.text
    b = made.json()
    assert b["price_cents"] == 35000 + 6000 + 4 * 1500 and b["guests"] == 14
    assert b["room_name"] in ("Party room 1", "Party room 2") and "⚠️ Peanuts" in b["profile_summary"]
    assert b["paid_cents"] == 10000  # the deposit (test payments)
