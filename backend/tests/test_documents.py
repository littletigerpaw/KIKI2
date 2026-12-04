"""Quotes & invoices: totals, sending, accepting with a deposit, invoicing the rest, paying online
and offline, reminders, and what customers can and can't do."""

import re
from datetime import date, timedelta

import pytest
from fastapi.testclient import TestClient

from app.emails import read_outbox
from tests.conftest import auth

OWNER = auth("owner@clean.com")
STAFF = auth("staff@clean.com")
HOST = {"host": "clean.kiki.localhost"}
JOB = {
    "kind": "quote", "customer_name": "Dana Cruz", "customer_email": "Dana@Mail.com", "title": "Move-out deep clean",
    "lines": [{"description": "Deep clean, 2 cleaners", "quantity": "4.5", "unit_cents": 4500}, {"description": "Oven & fridge", "quantity": 1, "unit_cents": 6000}],
    "discount_cents": 1250, "tax_percent": "8.25", "deposit_percent": 30, "notes": "Supplies included.",
}


@pytest.fixture
def biz(client: TestClient) -> dict:
    bid = client.post("/businesses", json={"name": "Sparkle Cleaning", "slug": "clean", "industry": "services"}, headers=OWNER).json()["id"]
    client.post(f"/businesses/{bid}/members", json={"email": "staff@clean.com", "role": "staff"}, headers=OWNER)
    return {"id": bid, "url": f"/businesses/{bid}/documents"}


def link_parts(link: str) -> tuple[str, dict]:
    m = re.search(r"/doc/([\w-]+)\?key=([\w-]+)", link)
    return m.group(1), {**HOST, "key": m.group(2)}


def test_totals_and_drafts(client: TestClient, biz: dict) -> None:
    assert client.post(biz["url"], json=JOB, headers=STAFF).status_code == 403
    q = client.post(biz["url"], json=JOB, headers=OWNER).json()
    # 4.5 × $45 = $202.50, + $60 = $262.50, − $12.50 = $250.00, + 8.25% tax = $20.63 → $270.63
    assert (q["label"], q["status"], q["subtotal_cents"], q["tax_cents"], q["total_cents"]) == ("Q-1001", "draft", 26250, 2063, 27063)
    assert q["deposit_cents"] == 8119 and q["customer_email"] == "dana@mail.com" and q["valid_until"] == (date.today() + timedelta(days=30)).isoformat()
    doc_id, keyed = link_parts(q["link"])
    assert client.get(f"/shop/documents/{doc_id}", params=keyed).status_code == 404  # drafts aren't visible
    assert client.post(biz["url"], json={**JOB, "lines": []}, headers=OWNER).status_code == 422
    assert client.delete(f"{biz['url']}/{q['id']}", headers=OWNER).status_code == 204


def test_quote_accepted_deposit_then_invoice(client: TestClient, biz: dict) -> None:
    q = client.post(biz["url"], json=JOB, headers=OWNER).json()
    sent = client.post(f"{biz['url']}/{q['id']}/send", headers=OWNER).json()
    assert sent["status"] == "sent" and [e for e in read_outbox() if e["kind"] == "quote_sent"][0]["to"] == ["dana@mail.com"]
    doc_id, keyed = link_parts(sent["link"])
    view = client.get(f"/shop/documents/{doc_id}", params=keyed).json()
    assert (view["can_accept"], view["business_name"], view["due_now_cents"]) == (True, "Sparkle Cleaning", 0)
    assert client.get(f"/shop/documents/{doc_id}", params={**HOST, "key": "nope"}).status_code == 404
    assert client.post(f"/shop/documents/{doc_id}/pay/start", params=keyed).status_code == 409  # nothing due before accepting

    accepted = client.post(f"/shop/documents/{doc_id}/accept", params=keyed, json={"signed_name": "Dana Cruz"}).json()
    assert (accepted["status"], accepted["signed_name"], accepted["due_now_cents"]) == ("accepted", "Dana Cruz", 8119)
    assert client.post(f"/shop/documents/{doc_id}/accept", params=keyed, json={"signed_name": "Dana Cruz"}).status_code == 409
    assert "document_alert" in [e["kind"] for e in read_outbox()]
    start = client.post(f"/shop/documents/{doc_id}/pay/start", params=keyed).json()
    assert (start["required"], start["amount_cents"]) == (False, 8119)  # test mode (no Stripe)
    paid = client.post(f"/shop/documents/{doc_id}/pay", params=keyed, json={}).json()
    assert (paid["paid_cents"], paid["due_now_cents"], paid["payments"][0]["method"]) == (8119, 0, "card")

    inv = client.post(f"{biz['url']}/{q['id']}/invoice", headers=OWNER).json()
    assert (inv["label"], inv["status"], inv["total_cents"], inv["paid_cents"]) == ("INV-1001", "draft", 27063, 8119)
    assert inv["payments"][0]["method"] == "deposit" and inv["from_quote_id"] == q["id"]
    assert client.get(f"{biz['url']}/{q['id']}", headers=OWNER).json()["status"] == "invoiced"
    assert client.post(f"{biz['url']}/{q['id']}/invoice", headers=OWNER).status_code == 409  # only once

    inv = client.post(f"{biz['url']}/{inv['id']}/send", headers=OWNER).json()
    inv_id, inv_key = link_parts(inv["link"])
    assert client.get(f"/shop/documents/{inv_id}", params=inv_key).json()["due_now_cents"] == 27063 - 8119
    # Part paid by check at the door, the rest online.
    part = client.post(f"{biz['url']}/{inv['id']}/payments", json={"amount_cents": 10000, "method": "check", "ref": "#2201"}, headers=OWNER).json()
    assert part["status"] == "sent" and part["paid_cents"] == 18119
    assert client.post(f"{biz['url']}/{inv['id']}/payments", json={"amount_cents": 999999, "method": "cash"}, headers=OWNER).status_code == 409
    done = client.post(f"/shop/documents/{inv_id}/pay", params=inv_key, json={}).json()
    assert (done["status"], done["paid_cents"], done["due_now_cents"]) == ("paid", 27063, 0)
    summary = client.get(biz["url"], headers=STAFF).json()
    assert (summary["unpaid_cents"], summary["paid_30_days_cents"]) == (0, 27063)


def test_overdue_reminders_decline_expiry_void(client: TestClient, biz: dict) -> None:
    inv = client.post(biz["url"], json={**JOB, "kind": "invoice", "due_date": (date.today() - timedelta(days=3)).isoformat()}, headers=OWNER).json()
    assert inv["deposit_percent"] == 0
    client.post(f"{biz['url']}/{inv['id']}/send", headers=OWNER)
    summary = client.get(biz["url"], params={"kind": "invoice"}, headers=OWNER).json()
    assert summary["documents"][0]["status"] == "overdue" and summary["overdue_cents"] == 27063
    client.post(f"{biz['url']}/{inv['id']}/remind", headers=OWNER)
    assert any(e["subject"].startswith("Reminder:") for e in read_outbox() if e["kind"] == "invoice_sent")
    assert client.post(f"{biz['url']}/{inv['id']}/void", headers=OWNER).json()["status"] == "void"
    assert client.post(f"{biz['url']}/{inv['id']}/remind", headers=OWNER).status_code == 409

    old = client.post(biz["url"], json={**JOB, "valid_until": (date.today() - timedelta(days=1)).isoformat()}, headers=OWNER).json()
    old_id, old_key = link_parts(client.post(f"{biz['url']}/{old['id']}/send", headers=OWNER).json()["link"])
    view = client.get(f"/shop/documents/{old_id}", params=old_key).json()
    assert (view["status"], view["can_accept"]) == ("expired", False)
    assert client.post(f"/shop/documents/{old_id}/accept", params=old_key, json={"signed_name": "Dana"}).status_code == 409

    q = client.post(biz["url"], json=JOB, headers=OWNER).json()
    q_id, q_key = link_parts(client.post(f"{biz['url']}/{q['id']}/send", headers=OWNER).json()["link"])
    assert client.post(f"/shop/documents/{q_id}/decline", params=q_key, json={"reason": "Went with another company"}).json()["status"] == "declined"
    assert client.put(f"{biz['url']}/{q['id']}", json=JOB, headers=OWNER).status_code == 409  # answered: can't change
