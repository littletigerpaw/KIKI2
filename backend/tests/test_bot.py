"""The maintenance bot's queue (ask, claim, progress, finish, cancel, auto) and the dashboard notice."""

from fastapi.testclient import TestClient

from tests.conftest import auth
from tests.test_admin import ADMIN


def _bot_key(client: TestClient, scope: str = "write") -> dict:
    key = client.post("/admin/keys", json={"name": "Fixer bot", "scope": scope}, headers=ADMIN).json()["key"]
    return {"Authorization": f"Bearer {key}"}


def _an_error(client: TestClient) -> str:
    client.post("/admin/errors/test", headers=ADMIN)
    return client.get("/admin/errors", headers=ADMIN).json()["errors"][0]["id"]


def test_ask_claim_finish(client: TestClient) -> None:
    bot = _bot_key(client)
    err = _an_error(client)
    assert client.post("/admin/bot/claim", headers=bot).json()["task"] is None  # nothing queued, auto off

    t = client.post(f"/admin/errors/{err}/bot", json={"instructions": "Check the admin router"}, headers=ADMIN)
    assert t.status_code == 201 and t.json()["status"] == "queued" and t.json()["error_kind"] == "RuntimeError"
    assert client.post(f"/admin/errors/{err}/bot", json={}, headers=ADMIN).status_code == 409  # already on it

    got = client.post("/admin/bot/claim", headers=bot).json()
    assert got["task"]["status"] == "working" and got["task"]["instructions"] == "Check the admin router"
    assert "Traceback" in got["error"]["traceback"] and got["settings"]["budget_cents"] == 500
    tid = got["task"]["id"]
    assert client.post("/admin/bot/claim", headers=bot).json()["task"] is None  # nothing else

    p = client.post(f"/admin/bot/tasks/{tid}/progress", json={"progress": "Reading the code", "session_id": "sesn_123"}, headers=bot).json()
    assert (p["progress"], p["session_id"]) == ("Reading the code", "sesn_123")
    done = client.post(f"/admin/bot/tasks/{tid}/finish", headers=bot, json={
        "status": "done", "diagnosis": "It raises on purpose", "fix_summary": "Nothing to fix", "files_changed": [],
        "tests": "tests/test_admin.py passed", "confidence": "high", "cost_cents": 42}).json()
    assert done["status"] == "done" and done["finished_at"] and done["cost_cents"] == 42
    assert client.post(f"/admin/bot/tasks/{tid}/finish", headers=bot, json={"status": "done"}).status_code == 409
    assert client.get("/admin/errors", headers=ADMIN).json()["open"] == 1  # a person resolves it after merging
    assert [t["id"] for t in client.get("/admin/bot/tasks", params={"error_id": err}, headers=ADMIN).json()] == [tid]
    assert client.post("/admin/bot/claim", headers=_bot_key(client, "read")).status_code == 403  # read keys can't work


def test_cancel_and_auto_and_pause(client: TestClient) -> None:
    bot = _bot_key(client)
    err = _an_error(client)
    tid = client.post(f"/admin/errors/{err}/bot", json={}, headers=ADMIN).json()["id"]
    client.post("/admin/bot/claim", headers=bot)
    assert client.post(f"/admin/bot/tasks/{tid}/cancel", headers=ADMIN).json()["status"] == "cancelled"
    assert client.post(f"/admin/bot/tasks/{tid}/progress", json={"progress": "still going"}, headers=bot).json()["status"] == "cancelled"

    assert client.put("/admin/bot/settings", json={"auto": True, "auto_min_count": 1}, headers=bot).status_code == 403  # people only
    assert client.put("/admin/bot/settings", json={"auto": True, "auto_min_count": 1}, headers=ADMIN).json()["auto"] is True
    assert client.post("/admin/bot/claim", headers=bot).json()["task"] is None  # it already had a (cancelled) look
    client.post("/errors", json={"kind": "TypeError", "message": "x is undefined", "url": "http://localhost:3000/dashboard"})
    assert client.post("/admin/bot/claim", headers=bot).json()["task"] is None  # browser errors aren't picked automatically
    client.post(f"/admin/errors/{err}/resolve", json={}, headers=ADMIN)
    new = _an_error(client)  # the same error again: a new open one
    got = client.post("/admin/bot/claim", headers=bot).json()["task"]
    assert got["error_id"] == new and got["requested_by"] == "auto"

    client.put("/admin/bot/settings", json={"paused": True}, headers=ADMIN)
    client.post(f"/admin/errors/{new}/bot", json={}, headers=ADMIN)  # 409 (already working) - ask about another
    other = client.post("/errors", json={"kind": "Error", "message": "boom", "url": "http://localhost:3000/x"})
    assert other.status_code == 204
    assert client.post("/admin/bot/claim", headers=bot).json()["task"] is None  # paused


def test_dashboard_notice(client: TestClient) -> None:
    assert client.get("/notice").json() is None
    body = {"message": "KIKI will be down for maintenance Sunday 2-3am", "level": "warning"}
    assert client.put("/admin/notice", json=body, headers=auth("ana@zen.com")).status_code == 404
    assert client.put("/admin/notice", json=body, headers=ADMIN).json() == body
    assert client.get("/notice").json() == body
    assert client.put("/admin/notice", content="null", headers={**ADMIN, "Content-Type": "application/json"}).status_code == 200
    assert client.get("/notice").json() is None
