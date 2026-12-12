"""Term courses: dates added together are one term; enrolling once books every class; each class's
list shows who's enrolled (attendance per class); cancelling one class keeps the enrolment."""

from datetime import datetime, timedelta

from fastapi.testclient import TestClient

from app.emails import read_outbox
from tests.test_events import DOOR, HOST, JAZZ, OWNER, TZ, venue  # noqa: F401 (fixture)


def test_enrol_once_for_the_whole_term(client: TestClient, venue: dict) -> None:  # noqa: F811
    url = venue["url"]
    course = client.post(f"{url}/events", json={**JAZZ, "name": "Guitar for beginners", "course": True,
                                                  "ticket_types": [{"name": "Student", "price_cents": 24000}]}, headers=OWNER).json()
    first = datetime.now(TZ).date() + timedelta(days=7)
    term = {"first_day": first.isoformat(), "last_day": (first + timedelta(days=27)).isoformat(), "weekdays": [first.weekday()], "times": ["18:30"], "capacity": 2}
    classes = client.post(f"{url}/events/{course['id']}/dates", json=term, headers=OWNER).json()
    assert len(classes) == 4 and len({c["term_id"] for c in classes}) == 1

    page = client.get(f"/shop/events/{course['id']}", params=HOST).json()
    assert page["course"] is True and len(page["dates"]) == 1  # one term, booked from its first class
    assert page["dates"][0]["id"] == classes[0]["id"] and page["dates"][0]["classes"] == 4 and page["dates"][0]["left"] == 2

    body = {"name": "Kim Lee", "email": "kim@mail.com", "lines": [{"type": "Student", "quantity": 1}]}
    assert client.post("/shop/tickets", params=HOST, json={**body, "session_id": classes[1]["id"]}).json()["detail"] == "Enrol from the first class of the term"
    placed = client.post("/shop/tickets", params=HOST, json={**body, "session_id": classes[0]["id"]})
    assert placed.status_code == 201, placed.text
    assert placed.json()["order"]["total_cents"] == 24000  # once for the term
    client.post("/shop/tickets", params=HOST, json={**body, "name": "Leo", "email": "leo@mail.com", "session_id": classes[0]["id"]})
    full = client.post("/shop/tickets", params=HOST, json={**body, "name": "Ana", "email": "ana@mail.com", "session_id": classes[0]["id"]})
    assert full.status_code == 409  # 2 places, taken in every class

    assert client.get(f"/shop/events/{course['id']}", params=HOST).json()["dates"][0]["left"] == 0
    week3 = client.get(f"{url}/sessions/{classes[2]['id']}/manifest", headers=DOOR).json()
    assert sorted(o["name"] for o in week3) == ["Kim Lee", "Leo"] and all(len(o["tickets"]) == 1 for o in week3)
    code = week3[0]["tickets"][0]["code"]
    assert client.post(f"{url}/tickets/check-in", json={"code": code, "session_id": classes[2]["id"]}, headers=DOOR).status_code == 200

    client.post(f"{url}/sessions/{classes[1]['id']}/cancel", headers=OWNER)
    assert any(e["kind"] == "class_off" for e in read_outbox())
    order = client.get(f"{url}/sessions/{classes[3]['id']}/manifest", headers=DOOR).json()
    assert all(o["status"] == "confirmed" for o in order)  # enrolments stay
