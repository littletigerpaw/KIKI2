"""Side-by-side appointments (a couples massage): two team members at once, for two people."""

from fastapi.testclient import TestClient

from tests.test_bookings import DAY, HOST, OWNER, at, book, salon, slots  # noqa: F401 (fixture)


def test_couples_need_two_free_and_block_both(client: TestClient, salon: dict) -> None:  # noqa: F811
    svc = f"/businesses/{salon['id']}/services"
    base = {"name": "Couples massage", "duration_minutes": 60, "price_cents": 9000, "staff_needed": 2}
    assert client.post(svc, json={**base, "staff_ids": [salon["ana"]]}, headers=OWNER).status_code == 422  # needs two people who can
    assert client.post(svc, json={**base, "capacity": 4}, headers=OWNER).status_code == 422  # not for classes
    couples = client.post(svc, json={**base, "staff_ids": [salon["ana"], salon["owner"]]}, headers=OWNER).json()
    shown = next(s for s in client.get("/shop/services", params=HOST).json() if s["name"] == "Couples massage")
    assert shown["staff_needed"] == 2

    # Ana is busy with a haircut at 11: a couples massage can't start at 11 (only one of them is free).
    assert book(client, salon["cut"], at(11), staff_id=salon["ana"]).status_code == 201
    times = [s["start"][11:16] for s in slots(client, couples)]
    assert "10:00" in times and "11:00" not in times

    assert book(client, couples, at(10)).status_code == 422  # it's for two
    made = book(client, couples, at(10), party_size=2)
    assert made.status_code == 201, made.text
    b = made.json()
    assert b["price_cents"] == 18000 and b["party_size"] == 2
    assert len(b["extra_staff_names"]) == 1 and "Ana" in {b["staff_name"], *b["extra_staff_names"]}  # public names for customers
    team_view = client.get(f"/businesses/{salon['id']}/bookings", params={"start": DAY.isoformat()}, headers=OWNER).json()
    mine = next(x for x in team_view if x["id"] == b["id"])
    assert {mine["staff_name"], *mine["extra_staff_names"]} == {"Ana Lopez", "glow@salon.com"}  # full names for the team

    # Both are busy 10-11 now: nobody is free for a haircut then, and the time is gone for another couple.
    assert "10:00" not in [s["start"][11:16] for s in slots(client, salon["cut"])]
    assert book(client, couples, at(10), party_size=2).status_code == 409
