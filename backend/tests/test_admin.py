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
