"""Progress notes: a tutor writes notes after a lesson; shared ones are emailed to the parent and show in
their account under the child; private ones stay with the team; only the author or a manager edits."""

from fastapi.testclient import TestClient

from app.emails import read_outbox
from tests.conftest import auth

OWNER = auth("owner@brightminds.com")
TUTOR = auth("tutor@brightminds.com")
HOST = {"host": "brightminds.kiki.localhost"}
KIM = {"Authorization": "Bearer dev-customer:kim@mail.com"}
LEO = {"Authorization": "Bearer dev-customer:leo@mail.com"}


def test_lesson_notes_reach_the_family(client: TestClient) -> None:
    bid = client.post("/businesses", json={"name": "Bright Minds Tutoring", "slug": "brightminds", "industry": "education"}, headers=OWNER).json()["id"]
    client.post(f"/businesses/{bid}/members", json={"email": "tutor@brightminds.com", "role": "staff"}, headers=OWNER)
    service = next(s for s in client.get("/shop/services", params=HOST).json() if s["capacity"] == 1)
    day = client.get(f"/shop/services/{service['id']}/days", params=HOST).json()["days"][1]
    start = client.get(f"/shop/services/{service['id']}/availability", params={**HOST, "date": day}).json()["slots"][0]["start"]
    b = client.post("/shop/bookings", params=HOST, headers=KIM, json={"service_id": service["id"], "start": start, "name": "Kim Lee",
                                                                       "email": "kim@mail.com", "new_profile": {"name": "Mia", "details": {}}}).json()
    url = f"/businesses/{bid}/progress"

    assert client.post(url, json={"booking_id": b["id"]}, headers=TUTOR).status_code == 422  # nothing written
    n = client.post(url, json={"booking_id": b["id"], "topic": "Fractions", "body": "Mia added unlike fractions on her own.",
                               "homework": "Worksheet 4, questions 1-10"}, headers=TUTOR)
    assert n.status_code == 201, n.text
    n = n.json()
    assert n["student"] == "Mia" and n["email"] == "kim@mail.com" and n["profile_id"] and n["lesson_at"] and n["notified"]
    mail = next(e for e in read_outbox() if e["kind"] == "progress_note")
    assert mail["subject"].startswith("Lesson notes for Mia") and "Worksheet 4" in mail["text"]

    client.post(url, json={"email": "kim@mail.com", "profile_id": n["profile_id"], "body": "Seems tired lately; mention to mum?", "shared": False}, headers=TUTOR)
    team = client.get(url, params={"profile_id": n["profile_id"]}, headers=OWNER).json()
    assert len(team) == 2 and len(client.get(url, params={"booking_id": b["id"]}, headers=OWNER).json()) == 1
    assert client.get(url, headers=OWNER).status_code == 422

    family = client.get("/shop/progress", params=HOST, headers=KIM).json()
    assert [x["topic"] for x in family] == ["Fractions"] and family[0]["profile_id"] == n["profile_id"]
    assert client.get("/shop/progress", params=HOST, headers=LEO).json() == []

    # Someone else's profile can't be attached.
    assert client.post(url, json={"email": "leo@mail.com", "profile_id": n["profile_id"], "body": "x"}, headers=TUTOR).status_code == 404

    # Only the author or a manager changes a note.
    client.post(f"/businesses/{bid}/members", json={"email": "other@brightminds.com", "role": "staff"}, headers=OWNER)
    edit = {"topic": "Fractions", "body": "Great work.", "homework": "", "shared": True}
    assert client.put(f"{url}/{n['id']}", json=edit, headers=auth("other@brightminds.com")).status_code == 403
    assert client.put(f"{url}/{n['id']}", json=edit, headers=TUTOR).json()["body"] == "Great work."
    assert client.delete(f"{url}/{n['id']}", headers=OWNER).status_code == 204
    assert client.get("/shop/progress", params=HOST, headers=KIM).json() == []
