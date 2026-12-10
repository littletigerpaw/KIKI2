"""Help & support: a business asks, KIKI replies (emailed), notes stay private, closing and reopening."""

from fastapi.testclient import TestClient

from app.emails import read_outbox
from tests.test_admin import ADMIN as KIKI
from tests.test_classes import DESK, OWNER, studio  # noqa: F401 (fixture)


def test_a_request_from_start_to_finish(client: TestClient, studio: dict) -> None:  # noqa: F811
    base = f"/businesses/{studio['id']}/support"
    t = client.post(base, json={"topic": "problem", "subject": "Schedule page is blank", "body": "Since this morning", "page": "/dashboard/x/bookings"}, headers=DESK)
    assert t.status_code == 201 and t.json()["number"] >= 1001 and t.json()["status"] == "open"
    tid = t.json()["id"]
    assert any(e["kind"] == "support_kiki" and "Schedule page is blank" in e["subject"] for e in read_outbox())

    inbox = client.get("/admin/support", headers=KIKI).json()
    assert inbox["open"] == 1 and inbox["tickets"][0]["business_name"] == "Zen Yoga" and inbox["tickets"][0]["last_from"] == "business"

    client.post(f"/admin/support/{tid}", json={"body": "Looks like their browser blocked scripts", "internal": True}, headers=KIKI)
    r = client.post(f"/admin/support/{tid}", json={"body": "Try reloading with Cmd+Shift+R?", "assigned_to": "admin@kiki.dev"}, headers=KIKI).json()
    assert r["status"] == "waiting" and r["assigned_to"] == "admin@kiki.dev" and len(r["messages"]) == 3
    mail = next(e for e in read_outbox() if e["kind"] == "support_reply")
    assert mail["to"] == ["desk@zen.com"] and "Cmd+Shift+R" in mail["text"] and "blocked scripts" not in mail["text"]

    mine = client.get(base, headers=DESK).json()[0]
    assert [m["side"] for m in mine["messages"]] == ["business", "kiki"]  # the private note isn't shown
    assert len(client.get(base, headers=OWNER).json()) == 1  # owners see the team's requests
    assert client.post(f"{base}/{tid}/reply", json={"body": "That fixed it"}, headers=DESK).json()["status"] == "open"
    assert client.post(f"{base}/{tid}/close", headers=DESK).json()["status"] == "closed"
    assert client.get("/admin/support", params={"state": "closed"}, headers=KIKI).json()["tickets"][0]["id"] == tid


def test_staff_only_see_their_own_and_strangers_see_nothing(client: TestClient, studio: dict) -> None:  # noqa: F811
    base = f"/businesses/{studio['id']}/support"
    tid = client.post(base, json={"topic": "billing", "subject": "Invoice question", "body": "About December"}, headers=OWNER).json()["id"]
    assert client.get(base, headers=DESK).json() == []
    assert client.post(f"{base}/{tid}/reply", json={"body": "hi"}, headers=DESK).status_code == 404
    assert client.get(base, headers={"Authorization": "Bearer dev:stranger@x.com"}).status_code == 404
    assert client.get("/admin/support", headers=OWNER).status_code == 404
    closed = client.post(f"/admin/support/{tid}", json={"then": "closed"}, headers=KIKI).json()
    assert closed["status"] == "closed" and any(e["subject"].startswith("Re: Invoice question") for e in read_outbox())
