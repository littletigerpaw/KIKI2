"""Design packages: an order appears when one is paid for; brief, KIKI's work, preview, changes, approval."""

import pytest
from fastapi.testclient import TestClient

from app import stripe_pay
from app.emails import read_outbox
from tests.test_admin import ADMIN as KIKI
from tests.test_billing import OWNER, _sub, biz  # noqa: F401 (fixture)

BRIEF = {"about": "A family bakery famous for sourdough", "style": "Warm and rustic", "colors": "Cream and brown", "likes": "https://example.com"}


def _buy(client: TestClient, biz: str, monkeypatch: pytest.MonkeyPatch, design: str = "custom") -> dict:  # noqa: F811
    class Session:
        metadata = {"kiki_business": biz, "plan": "growth", "design": design}
        status, mode, subscription = "complete", "subscription", "sub_1"

    class Client:
        class v1:  # noqa: N801
            class checkout:  # noqa: N801
                class sessions:  # noqa: N801
                    retrieve = staticmethod(lambda sid: Session)

            class subscriptions:  # noqa: N801
                retrieve = staticmethod(lambda sid: _sub("growth", "month"))

    monkeypatch.setattr(stripe_pay, "_client", lambda: Client)
    client.get(f"/businesses/{biz}/billing", params={"checkout": "cs_test_1"}, headers=OWNER)
    return client.get(f"/businesses/{biz}/design-order", headers=OWNER).json()


def test_the_whole_design_order(client: TestClient, biz: str, monkeypatch: pytest.MonkeyPatch) -> None:  # noqa: F811
    assert client.get(f"/businesses/{biz}/design-order", headers=OWNER).json() is None  # nothing bought yet
    order = _buy(client, biz, monkeypatch)
    assert (order["kind"], order["status"], order["paid_cents"], order["name"]) == ("custom", "paid", 200000, "Custom design")
    assert any(e["kind"] == "design_team" and "New custom design order" in e["subject"] for e in read_outbox())
    _buy(client, biz, monkeypatch)  # coming back to the page again doesn't make a second order
    assert len(client.get("/admin/designs", headers=KIKI).json()) == 1

    oid = order["id"]
    assert client.patch(f"/admin/designs/{oid}", json={"status": "in_progress"}, headers=KIKI).status_code == 409  # no brief yet
    assert client.put(f"/businesses/{biz}/design-order/brief", json={"about": "short"}, headers=OWNER).status_code == 422
    o = client.put(f"/businesses/{biz}/design-order/brief", json=BRIEF, headers=OWNER).json()
    assert o["brief"]["style"] == "Warm and rustic" and o["brief_at"]

    a = client.patch(f"/admin/designs/{oid}", json={"status": "in_progress", "assigned_to": "maya@kiki.dev", "internal_notes": "Use their logo"}, headers=KIKI).json()
    assert a["status"] == "in_progress" and a["due_on"] and a["assigned_to"] == "maya@kiki.dev"
    assert client.get(f"/businesses/{biz}/billing", headers=OWNER).json()["design_status"] == "in_progress"
    assert "internal_notes" not in client.get(f"/businesses/{biz}/design-order", headers=OWNER).json()  # KIKI-only notes stay private
    assert client.patch(f"/admin/designs/{oid}", json={"status": "review"}, headers=KIKI).status_code == 422  # needs a preview link
    r = client.patch(f"/admin/designs/{oid}", json={"status": "review", "preview_url": "https://preview.kiki.dev/bakery", "message": "Here's a first look!"}, headers=KIKI).json()
    assert r["status"] == "review" and r["messages"][-1]["side"] == "kiki"
    mail = next(e for e in read_outbox() if e["kind"] == "design_update")
    assert mail["to"] == ["admin@plan.com", "owner@plan.com"] and "ready to review" in mail["subject"] and "first look" in mail["text"]

    assert client.post(f"/businesses/{biz}/design-order/changes", json={"body": "Bigger photos please"}, headers=OWNER).json()["status"] == "in_progress"
    client.patch(f"/admin/designs/{oid}", json={"status": "review"}, headers=KIKI)
    assert client.post(f"/businesses/{biz}/design-order/approve", headers={"Authorization": "Bearer dev:admin@plan.com"}).status_code == 403  # owners approve
    done = client.post(f"/businesses/{biz}/design-order/approve", headers=OWNER).json()
    assert done["status"] == "delivered" and done["delivered_at"] and done["revisions"] == 1
    assert client.get(f"/businesses/{biz}/billing", headers=OWNER).json()["design_status"] == "delivered"
    assert client.get("/admin/designs", headers=KIKI).json() == []  # nothing open
    assert client.get("/admin/designs", params={"state": "delivered"}, headers=KIKI).json()[0]["id"] == oid
    assert client.post(f"/businesses/{biz}/design-order/messages", json={"body": "Thank you!"}, headers=OWNER).json()["messages"][-1]["body"] == "Thank you!"


def test_kiki_can_add_one_by_hand_and_others_cant_see_it(client: TestClient, biz: str) -> None:  # noqa: F811
    o = client.post("/admin/designs", json={"business_id": biz, "kind": "quick", "reason": "Launch partner, free"}, headers=KIKI)
    assert o.status_code == 201 and o.json()["paid_cents"] == 0
    assert client.post("/admin/designs", json={"business_id": biz, "kind": "quick", "reason": "Again"}, headers=KIKI).status_code == 409
    assert client.get(f"/businesses/{biz}/design-order", headers=OWNER).json()["kind"] == "quick"
    assert client.get(f"/businesses/{biz}/design-order", headers={"Authorization": "Bearer dev:stranger@x.com"}).status_code == 404
    assert client.get("/admin/designs", headers=OWNER).status_code == 404
