"""The KIKI platform admin: every business, platform totals, suspending and restoring a store."""

from fastapi.testclient import TestClient

from app.emails import read_outbox
from tests.test_classes import HOST, KIM, MONDAY, OWNER, at, book, studio  # noqa: F401 (fixture)
from tests.conftest import auth

ADMIN = auth("admin@kiki.dev")  # the local fallback admin (settings.kiki_admins)


def test_only_kiki_admins_can_open_it(client: TestClient, studio: dict) -> None:  # noqa: F811
    assert client.get("/admin/businesses", headers=OWNER).status_code == 404
    assert client.get("/me", headers=OWNER).json()["kiki_admin"] is False
    assert client.get("/me", headers=ADMIN).json()["kiki_admin"] is True
    res = client.post(f"/admin/businesses/{studio['id']}/suspend", json={"reason": "Unpaid"}, headers=OWNER)
    assert res.status_code == 404


def test_lists_every_business_with_totals(client: TestClient, studio: dict) -> None:  # noqa: F811
    client.post("/businesses", json={"name": "Corner Café", "slug": "corner", "industry": "restaurant"}, headers=auth("cook@corner.com"))
    book(client, studio, at(MONDAY, 18), headers=KIM)
    data = client.get("/admin/businesses", headers=ADMIN).json()
    names = [b["name"] for b in data["businesses"]]
    assert set(names) >= {"Corner Café", "Zen Yoga"} and len(names) == data["totals"]["businesses"] == 2
    zen = next(b for b in data["businesses"] if b["id"] == studio["id"])
    assert zen["owner_email"] == "ana@zen.com" and zen["address"] == "zen.kiki.localhost" and zen["status"] == "active"
    assert "bookings" in zen["modules"] and zen["team"] >= 1
    t = data["totals"]
    assert t["active"] == 2 and t["suspended"] == 0 and t["new_30d"] == 2 and t["by_industry"]["restaurant"] == 1
    assert t["mrr_cents"] == 0  # nobody pays for a plan yet


def test_suspend_takes_the_store_offline_and_restore_brings_it_back(client: TestClient, studio: dict) -> None:  # noqa: F811
    bid = studio["id"]
    assert client.get("/public/business", params=HOST).status_code == 200
    res = client.post(f"/admin/businesses/{bid}/suspend", json={"reason": "Selling things KIKI doesn't allow"}, headers=ADMIN)
    assert res.status_code == 200 and res.json()["status"] == "suspended"
    assert client.post(f"/admin/businesses/{bid}/suspend", json={"reason": "Again"}, headers=ADMIN).status_code == 409

    assert client.get("/public/business", params=HOST).status_code == 404  # the store is offline
    detail = client.get(f"/businesses/{bid}", headers=OWNER).json()  # the owner can still sign in
    assert detail["status"] == "suspended" and detail["suspended_reason"] == "Selling things KIKI doesn't allow"
    mail = next(e for e in read_outbox() if e["kind"] == "business_suspended")
    assert mail["to"] == ["ana@zen.com"] and "doesn" in mail["text"]
    assert client.get("/admin/businesses", headers=ADMIN).json()["totals"]["suspended"] == 1

    res = client.post(f"/admin/businesses/{bid}/restore", headers=ADMIN)
    assert res.status_code == 200 and res.json()["status"] == "active" and res.json()["suspended_reason"] is None
    assert client.get("/public/business", params=HOST).status_code == 200
    assert any(e["kind"] == "business_restored" for e in read_outbox())
    assert client.post(f"/admin/businesses/{bid}/restore", headers=ADMIN).status_code == 409


def test_unexpected_errors_are_caught_grouped_and_resolved(client: TestClient) -> None:
    for _ in range(2):
        res = client.post("/admin/errors/test", headers=ADMIN)
        assert res.status_code == 500 and "Something went wrong" in res.json()["detail"] and res.json()["error_id"]
    data = client.get("/admin/errors", headers=ADMIN).json()
    assert data["open"] == 1
    err = data["errors"][0]
    assert (err["kind"], err["count"], err["source"], err["user_email"]) == ("RuntimeError", 2, "api", "admin@kiki.dev")
    assert err["where"] == "POST /admin/errors/test"
    detail = client.get(f"/admin/errors/{err['id']}", headers=ADMIN).json()
    assert "Traceback" in detail["traceback"] and "admin.py" in detail["traceback"]

    res = client.post(f"/admin/errors/{err['id']}/resolve", json={"note": "Just a test"}, headers=ADMIN).json()
    assert res["resolved_by"] == "admin@kiki.dev" and res["note"] == "Just a test"
    assert client.get("/admin/errors", headers=ADMIN).json()["open"] == 0
    client.post("/admin/errors/test", headers=ADMIN)  # happens again: a new open error
    assert client.get("/admin/errors", headers=ADMIN).json()["open"] == 1
    assert len(client.get("/admin/errors", params={"state": "all"}, headers=ADMIN).json()["errors"]) == 2
    assert client.get("/admin/activity", headers=ADMIN).json()[0]["action"] == "error.resolve"


def test_browsers_report_errors_without_personal_query_strings(client: TestClient) -> None:
    body = {"kind": "TypeError", "message": "Cannot read properties of undefined (reading 'name')", "stack": "at Foo (page.js:1:2)",
            "url": "http://localhost:3000/dashboard/0b6f7a3e-1111-4222-8333-444455556666/orders?token=secret"}
    assert client.post("/errors", json=body).status_code == 204
    assert client.post("/errors", json={**body, "url": body["url"].replace("0b6f7a3e", "9c6f7a3e")}).status_code == 204
    errs = client.get("/admin/errors", params={"source": "web"}, headers=ADMIN).json()["errors"]
    assert len(errs) == 1 and errs[0]["count"] == 2 and "token" not in errs[0]["where"]


def test_jobs_run_from_the_admin_and_are_logged(client: TestClient) -> None:
    run = client.post("/admin/jobs/run", json={"only": ["reminders", "repeat_invoices"]}, headers=ADMIN).json()
    assert run["trigger"] == "admin" and set(run["results"]) == {"reminders", "repeat_invoices"} and run["failed"] == {}
    assert client.post("/admin/jobs/run", json={"only": ["nope"]}, headers=ADMIN).status_code == 422
    jobs = client.get("/admin/jobs", headers=ADMIN).json()
    assert "back_in_stock" in jobs["jobs"] and jobs["runs"][0]["id"] == run["id"]


def test_health(client: TestClient) -> None:
    h = client.get("/admin/health", headers=ADMIN).json()
    assert h["env"] == "test" and h["migration"].isdigit() and h["database_ms"] >= 0
    states = {c["key"]: c["state"] for c in h["checks"]}
    assert states["payments"] == "warn" and states["cron_running"] == "warn"  # not production: warnings, not failures


def test_bot_keys(client: TestClient, studio: dict) -> None:  # noqa: F811
    assert client.post("/admin/keys", json={"name": "Owner's key"}, headers=OWNER).status_code == 404
    reader = client.post("/admin/keys", json={"name": "Watcher", "scope": "read"}, headers=ADMIN).json()
    writer = client.post("/admin/keys", json={"name": "Fixer bot", "scope": "write"}, headers=ADMIN).json()
    assert reader["key"].startswith("kiki_adm_") and reader["prefix"] == reader["key"][:13]
    R, W = {"Authorization": f"Bearer {reader['key']}"}, {"Authorization": f"Bearer {writer['key']}"}

    assert client.get("/admin/whoami", headers=R).json() == {"who": "key: Watcher", "via_key": True, "role": "key:read"}
    assert client.get("/admin/health", headers=R).status_code == 200
    assert client.post("/admin/jobs/run", json={}, headers=R).status_code == 403  # read-only
    assert client.post("/admin/jobs/run", json={"only": ["reminders"]}, headers=W).status_code == 200
    assert client.post(f"/admin/businesses/{studio['id']}/suspend", json={"reason": "Bot test"}, headers=W).status_code == 200
    assert client.post("/admin/keys", json={"name": "More"}, headers=W).status_code == 403  # keys can't make keys
    assert client.get("/admin/keys", headers=W).status_code == 403

    keys = client.get("/admin/keys", headers=ADMIN).json()
    assert all("key" not in k and "key_hash" not in k for k in keys) and next(k for k in keys if k["name"] == "Watcher")["last_used_at"]
    assert client.delete(f"/admin/keys/{writer['id']}", headers=ADMIN).status_code == 204
    assert client.get("/admin/whoami", headers=W).status_code == 401  # revoked
    actions = [(a["who"], a["action"]) for a in client.get("/admin/activity", headers=ADMIN).json()]
    assert ("key: Fixer bot", "business.suspend") in actions and ("admin@kiki.dev", "key.revoke") in actions


def test_support_view_is_read_only_and_expires(client: TestClient, studio: dict) -> None:  # noqa: F811
    bid = studio["id"]
    assert client.get(f"/businesses/{bid}", headers=ADMIN).status_code == 404  # no access without a reason
    assert client.post(f"/admin/businesses/{bid}/support", json={"reason": "Owner says bookings page crashes"}, headers=OWNER).status_code == 404
    g = client.post(f"/admin/businesses/{bid}/support", json={"reason": "Owner says bookings page crashes"}, headers=ADMIN)
    assert g.status_code == 201

    detail = client.get(f"/businesses/{bid}", headers=ADMIN).json()
    assert detail["role"] == "owner" and detail["support_until"] and detail["name"] == "Zen Yoga"
    assert client.get(f"/businesses/{bid}/services", headers=ADMIN).status_code == 200
    blocked = client.patch(f"/businesses/{bid}", json={"name": "Hacked"}, headers=ADMIN)
    assert blocked.status_code == 403 and "read-only" in blocked.json()["detail"]
    assert client.get(f"/businesses/{bid}", headers=OWNER).json()["support_until"] is None  # the owner's own view is normal
    assert client.get(f"/businesses/{bid}", headers=OWNER).json()["name"] == "Zen Yoga"

    actions = [a["action"] for a in client.get("/admin/activity", headers=ADMIN).json()]
    assert "support.open" in actions
    assert client.delete(f"/admin/businesses/{bid}/support", headers=ADMIN).status_code == 204
    assert client.get(f"/businesses/{bid}", headers=ADMIN).status_code == 404  # ended

    client.post(f"/admin/businesses/{bid}/support", json={"reason": "Again"}, headers=ADMIN)
    from sqlalchemy import text

    from tests.conftest import owner_engine
    with owner_engine.begin() as conn:
        conn.execute(text("UPDATE support_grants SET expires_at = now() - interval '1 minute'"))
    assert client.get(f"/businesses/{bid}", headers=ADMIN).status_code == 404  # expired


def test_business_detail_notes_and_email(client: TestClient, studio: dict) -> None:  # noqa: F811
    bid = studio["id"]
    assert client.get(f"/admin/businesses/{bid}", headers=OWNER).status_code == 404
    d = client.get(f"/admin/businesses/{bid}", headers=ADMIN).json()
    assert d["business"]["name"] == "Zen Yoga" and {"email": "ana@zen.com", "role": "owner"} in d["team"]
    assert d["payments"] == {"connected": False, "ready": False, "needs_info": None, "problem": None}
    assert d["domains"][0]["hostname"] == "zen.kiki.localhost" and d["notes"] == [] and d["design"] is None

    n = client.post(f"/admin/businesses/{bid}/notes", json={"body": "Called about the schedule page"}, headers=ADMIN)
    assert n.status_code == 201 and n.json()["author"] == "admin@kiki.dev"
    res = client.post(f"/admin/businesses/{bid}/email", json={"subject": "Quick question", "body": "Hi Ana,\n\nHow's the new schedule?"}, headers=ADMIN)
    assert res.status_code == 202 and res.json()["sent_to"] == ["ana@zen.com"]
    mail = next(e for e in read_outbox() if e["kind"] == "kiki_message")
    assert mail["subject"] == "Quick question" and "new schedule" in mail["text"]
    notes = client.get(f"/admin/businesses/{bid}", headers=ADMIN).json()["notes"]
    assert notes[0]["body"].startswith("✉️ Emailed ana@zen.com: Quick question") and len(notes) == 2

    client.post(f"/admin/businesses/{bid}/support", json={"reason": "Checking the schedule"}, headers=ADMIN)
    d = client.get(f"/admin/businesses/{bid}", headers=ADMIN).json()
    assert d["support_visits"][0] == {**d["support_visits"][0], "admin": "admin@kiki.dev", "reason": "Checking the schedule"}
    assert client.delete(f"/admin/businesses/{bid}/notes/{n.json()['id']}", headers=ADMIN).status_code == 204
    assert len(client.get(f"/admin/businesses/{bid}", headers=ADMIN).json()["notes"]) == 1


def test_growth_weeks_and_snapshots(client: TestClient, studio: dict) -> None:  # noqa: F811
    g = client.get("/admin/growth", params={"weeks": 8}, headers=ADMIN).json()
    assert len(g["weeks"]) == 8 and g["tracking_since"] is None
    this_week = g["weeks"][-1]
    assert this_week["signups"] == 1 and this_week["businesses"] == 1 and this_week["paying"] == 0  # live
    assert g["weeks"][0]["paying"] is None  # no history yet
    client.post("/admin/jobs/run", json={"only": ["growth_snapshot"]}, headers=ADMIN)
    assert client.get("/admin/growth", headers=ADMIN).json()["tracking_since"] is not None
    assert client.post("/admin/jobs/run", json={"only": ["growth_snapshot"]}, headers=ADMIN).json()["results"]["growth_snapshot"] == 0  # once a day
