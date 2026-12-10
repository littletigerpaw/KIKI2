"""Repeating invoices: a fresh copy sent every week/month/... until a date or until stopped."""

from datetime import date, timedelta

from fastapi.testclient import TestClient
from sqlalchemy import text

from app import documents as docs
from app.emails import clear_outbox, read_outbox
from tests.conftest import owner_engine
from tests.test_documents import JOB, OWNER, STAFF, biz  # noqa: F401 (fixture)

CRON = {"X-Cron-Secret": "s3cret"}


def test_advance_keeps_month_ends_sensible() -> None:
    assert docs.advance(date(2026, 1, 31), "month") == date(2026, 2, 28)
    assert docs.advance(date(2026, 11, 30), "quarter") == date(2027, 2, 28)
    assert docs.advance(date(2024, 2, 29), "year") == date(2025, 2, 28)
    assert docs.advance(date(2026, 12, 9), "2weeks") == date(2026, 12, 23)


def test_monthly_invoice(client: TestClient, biz: dict, monkeypatch) -> None:  # noqa: F811, ANN001
    from app.config import get_settings
    monkeypatch.setattr(get_settings(), "cron_secret", "s3cret")
    plan = {**JOB, "kind": "invoice", "title": "Weekly cleaning, December", "deposit_percent": 0}
    inv = client.post(biz["url"], json=plan, headers=OWNER).json()
    client.post(f"{biz['url']}/{inv['id']}/send", headers=OWNER)
    url = f"{biz['url']}/{inv['id']}/repeat"

    assert client.put(url, json={"every": "month"}, headers=STAFF).status_code == 403
    assert client.put(url, json={"every": "month", "starts_on": date.today().isoformat()}, headers=OWNER).status_code == 422
    set_up = client.put(url, json={"every": "month"}, headers=OWNER).json()
    assert set_up["repeat_every"] == "month" and set_up["next_issue_on"] > date.today().isoformat()

    # The date comes: a fresh invoice is sent, and the next one is a month later.
    first = date.today()
    with owner_engine.begin() as conn:
        conn.execute(text("UPDATE documents SET next_issue_on = :d, repeat_until = :u WHERE id = :id"),
                     {"d": first, "u": docs.advance(first, "month"), "id": inv["id"]})
    clear_outbox()
    assert client.post("/cron/run", headers=CRON).json()["repeat_invoices"] == 1
    mails = [e for e in read_outbox() if e["kind"] == "invoice_sent"]
    assert len(mails) == 1 and mails[0]["to"] == ["dana@mail.com"]
    listed = client.get(biz["url"], params={"kind": "invoice"}, headers=OWNER).json()
    copies = [d for d in listed["documents"] if d.get("repeat_of_id") == inv["id"]]
    assert len(copies) == 1 and copies[0]["status"] == "sent" and copies[0]["total_cents"] == inv["total_cents"] and copies[0]["number"] != inv["number"]
    template = client.get(f"{biz['url']}/{inv['id']}", headers=OWNER).json()
    assert template["next_issue_on"] == docs.advance(first, "month").isoformat()
    assert client.post("/cron/run", headers=CRON).json()["repeat_invoices"] == 0  # not twice the same day

    # The last one (until) goes out, then it stops by itself.
    with owner_engine.begin() as conn:
        conn.execute(text("UPDATE documents SET next_issue_on = :d, repeat_until = :d WHERE id = :id"), {"d": first, "id": inv["id"]})
    assert client.post("/cron/run", headers=CRON).json()["repeat_invoices"] == 1
    template = client.get(f"{biz['url']}/{inv['id']}", headers=OWNER).json()
    assert template["repeat_every"] is None and template["next_issue_on"] is None

    stopped = client.put(url, json={"every": "week", "until": (date.today() + timedelta(days=60)).isoformat()}, headers=OWNER).json()
    assert stopped["repeat_every"] == "week"
    assert client.put(url, json={"every": None}, headers=OWNER).json()["repeat_every"] is None
