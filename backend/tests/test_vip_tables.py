"""VIP tables / bottle service: a ticket type for a group (one code admits them all), with a minimum
spend; each table takes as many places of the night as it seats."""

from fastapi.testclient import TestClient

from tests.test_events import DOOR, HOST, JAZZ, OWNER, venue  # noqa: F401 (fixture)

TABLES = [{"name": "General", "price_cents": 2000},
          {"name": "VIP booth", "price_cents": 10000, "capacity": 2, "guests": 6, "min_spend_cents": 50000, "description": "By the DJ, one bottle included"}]


def test_tables_take_their_places_and_admit_the_group(client: TestClient, venue: dict) -> None:  # noqa: F811
    url = venue["url"]
    assert client.put(f"{url}/events/{venue['event']['id']}", json={**JAZZ, "ticket_types": TABLES}, headers=OWNER).status_code == 200
    page = client.get(f"/shop/events/{venue['event']['id']}", params=HOST).json()
    booth = next(t for t in page["ticket_types"] if t["name"] == "VIP booth")
    assert (booth["guests"], booth["min_spend_cents"], booth["description"]) == (6, 50000, "By the DJ, one bottle included")

    def buy(general: int, booths: int):
        return client.post("/shop/tickets", params=HOST, json={"session_id": venue["date"]["id"], "name": "Kim Lee", "email": "kim@mail.com",
                                                               "lines": [{"type": "General", "quantity": general}, {"type": "VIP booth", "quantity": booths}]})

    first = buy(0, 1)
    assert first.status_code == 201, first.text
    assert first.json()["order"]["total_cents"] == 10000  # the deposit
    # The date holds 10 people: the booth takes 6, so 4 places are left (not 9).
    assert buy(0, 1).json()["detail"] == "Only 4 spots left on this date"
    assert buy(5, 0).json()["detail"] == "Only 4 spots left on this date"
    assert buy(4, 0).status_code == 201

    manifest = client.get(f"{url}/sessions/{venue['date']['id']}/manifest", headers=DOOR).json()
    ticket = next(t for o in manifest for t in o["tickets"] if t["type_name"] == "VIP booth")
    assert ticket["guests"] == 6 and ticket["min_spend_cents"] == 50000
    res = client.post(f"{url}/tickets/check-in", json={"code": ticket["code"]}, headers=DOOR).json()
    assert res["ticket"]["guests"] == 6
