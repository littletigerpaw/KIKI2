"""The books: the ledger, summary and journal (balanced), monthly archives (zip with checksums, private), closing
months, tax filed, notes; bookkeepers see the books of every company they keep but nothing else; the monthly job."""

import csv
import hashlib
import io
import zipfile
from datetime import UTC, datetime, timedelta
from zoneinfo import ZoneInfo

from fastapi.testclient import TestClient
from sqlalchemy import text

from app.config import get_settings
from tests.conftest import auth, owner_engine

OWNER = auth("owner@books.com")
KEEPER = auth("keeper@accounts.com")


def _last_month() -> tuple[str, datetime]:
    today = datetime.now(ZoneInfo("America/Chicago")).date()
    last = today.replace(day=1) - timedelta(days=1)
    return last.strftime("%Y-%m"), datetime(last.year, last.month, 10, 15, tzinfo=UTC)


def test_books(client: TestClient) -> None:
    bid = client.post("/businesses", json={"name": "Corner Cafe", "slug": "cornercafe", "industry": "restaurant"}, headers=OWNER).json()["id"]
    url = f"/businesses/{bid}"
    for cents, tip in [(1000, 200), (2500, 0)]:
        r = client.post(f"{url}/pos/sales", json={"custom": [{"name": "Lunch", "price_cents": cents}], "method": "cash", "tip_cents": tip, "cash_given_cents": 10000}, headers=OWNER)
        assert r.status_code in (200, 201), r.text
    period, when = _last_month()
    with owner_engine.begin() as c:
        c.execute(text("UPDATE orders SET created_at = :w WHERE business_id = :b"), {"w": when, "b": bid})
        c.execute(text("UPDATE businesses SET created_at = :w WHERE id = :b"), {"w": when - timedelta(days=30), "b": bid})

    s = client.get(f"{url}/books/summary", headers=OWNER).json()
    assert s["totals"]["count"] == 2 and s["totals"]["gross"] == 3700 and s["totals"]["tips"] == 200
    assert s["sources"][0]["source"] == "in_store" and s["payment_methods"][0]["method"] == "cash"

    ledger = client.get(f"{url}/books/export", params={"kind": "ledger"}, headers=OWNER)
    assert ledger.status_code == 200 and "attachment" in ledger.headers["content-disposition"]
    rows = list(csv.DictReader(io.StringIO(ledger.text)))
    assert len(rows) == 2 and {r["total"] for r in rows} == {"12.00", "25.00"}
    journal = list(csv.DictReader(io.StringIO(client.get(f"{url}/books/export", params={"kind": "journal"}, headers=OWNER).text)))
    debit = sum(float(r["Debit"] or 0) for r in journal)
    credit = sum(float(r["Credit"] or 0) for r in journal)
    assert round(debit, 2) == round(credit, 2) == 37.0 and any(r["Account"] == "Tips owed to staff" for r in journal)

    # Months: last month is listed; build its archive
    months = client.get(f"{url}/books/periods", headers=OWNER).json()
    assert months[0]["period"] == period and not months[0]["archived"]
    built = client.post(f"{url}/books/periods/{period}/build", headers=OWNER).json()
    assert built["archived"] and built["lines"] == 2 and built["built_by"] == "owner@books.com"
    f = client.get(f"{url}/books/periods/{period}/file", headers=OWNER)
    assert f.status_code == 200 and hashlib.sha256(f.content).hexdigest() == built["sha256"] == f.headers["x-checksum-sha256"]
    z = zipfile.ZipFile(io.BytesIO(f.content))
    names = {n.split("/")[-1] for n in z.namelist()}
    assert names == {"README.txt", "ledger.csv", "journal.csv", "summary.json", "kiki-bills.csv", "checksums.txt"}
    sums = z.read(f"{period}/checksums.txt").decode()
    assert hashlib.sha256(z.read(f"{period}/ledger.csv")).hexdigest() in sums
    # Private: not under the public uploads folder
    assert get_settings().upload_dir not in get_settings().records_dir
    assert client.post(f"{url}/books/periods/2099-01/build", headers=OWNER).status_code == 422
    assert client.post(f"{url}/books/periods/nonsense/build", headers=OWNER).status_code == 422

    # A bookkeeper: the books, nothing else
    assert client.post(f"{url}/members", json={"email": "keeper@accounts.com", "role": "bookkeeper"}, headers=OWNER).status_code == 201
    assert client.get(f"{url}/books/summary", headers=KEEPER).status_code == 200
    assert client.get(f"{url}/tax-report", headers=KEEPER).status_code == 200
    assert client.get(f"{url}/orders", headers=KEEPER).status_code == 403
    assert client.get(f"{url}/customers", headers=KEEPER).status_code == 403
    closed = client.put(f"{url}/books/periods/{period}", json={"closed": True, "tax_filed_at": "2026-12-01", "tax_filed_ref": "Q4-123", "notes": "All good"}, headers=KEEPER).json()
    assert closed["closed_by"] == "keeper@accounts.com" and closed["tax_filed_ref"] == "Q4-123" and closed["notes"] == "All good"
    assert client.post(f"{url}/books/periods/{period}/build", headers=OWNER).status_code == 409  # closed months don't change
    assert client.put(f"{url}/books/periods/{period}", json={"closed": False}, headers=KEEPER).status_code == 403
    assert client.put(f"{url}/books/periods/{period}", json={"closed": False}, headers=OWNER).json()["closed_at"] is None
    mine = client.get("/me/books", headers=KEEPER).json()
    assert [(c["name"], c["role"]) for c in mine] == [("Corner Cafe", "bookkeeper")] and mine[0]["last_month"] == period
    # Strangers see nothing
    assert client.get(f"{url}/books/summary", headers=auth("stranger@x.com")).status_code == 404


def test_monthly_job_makes_missing_archives(client: TestClient, monkeypatch) -> None:  # type: ignore[no-untyped-def]
    bid = client.post("/businesses", json={"name": "Job Cafe", "slug": "jobcafe", "industry": "restaurant"}, headers=OWNER).json()["id"]
    period, when = _last_month()
    with owner_engine.begin() as c:
        c.execute(text("UPDATE businesses SET created_at = :w WHERE id = :b"), {"w": when, "b": bid})
    monkeypatch.setattr(get_settings(), "cron_secret", "s3cret")
    client.post("/cron/run", headers={"X-Cron-Secret": "s3cret"})
    assert client.get(f"/businesses/{bid}/books/periods", headers=OWNER).json()[0]["archived"] is True
