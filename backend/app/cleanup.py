"""The storage cleaner: what a business is storing, and clearing out what it no longer needs.

Cleanable: photos and files nothing uses any more, old site versions, old saved checkpoints, archived contact messages,
abandoned carts, old reminder and "back in stock" logs, marketing visit counts, AI usage counts, and results of A/B
tests that have ended. Each has an "older than" (the defaults keep recent things).

Never cleaned: money records (orders, payments, refunds, invoices, gift cards, bookings, tickets, rentals, packs,
time clock) — tax rules usually require keeping them for years, they take little space, and every finished month is
also kept as an archive file (app/books.py).
"""

import re
import time as clock
import uuid
from collections.abc import Callable
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta

from sqlalchemy import Table, delete, func, literal_column, select, text
from sqlalchemy.orm import Session

from app import firewall, live, storage
from app.models import (
    Base,
    AbStat, AiUsage, Booking, CheckoutCart, Document, FoodOrder, GiftCard, MarketingVisit, Order, OrderRefund, Pack, ReminderLog, Rental, Site,
    SiteMessage, SiteVersion, StockAlert, TicketOrder, TimeEntry, Tour,
)

FILE_NAME = re.compile(r"[0-9a-f]{32}\.[a-z0-9]{2,5}")
NEW_FILE_GRACE = timedelta(days=1)  # just-uploaded files may not be saved anywhere yet


@dataclass
class Category:
    key: str
    label: str
    description: str
    days: int  # default "older than"
    model: type
    when: Callable  # the column the age is measured by
    extra: Callable[[uuid.UUID], list] = lambda b: []  # more conditions


def _ended_tests(session: Session, business_id: uuid.UUID) -> list[str]:
    live_ids: set[str] = set()
    for design, published in session.execute(select(Site.design, Site.published_design).where(Site.business_id == business_id)):
        for d in (design, published):
            for e in (d or {}).get("experiments") or []:
                if isinstance(e, dict):
                    live_ids.add(re.sub(r"[^A-Za-z0-9_-]", "", str(e.get("id", ""))))
    return [x for x in session.scalars(select(AbStat.experiment).where(AbStat.business_id == business_id).distinct()) if x not in live_ids]


CATEGORIES: list[Category] = [
    Category("site_versions", "Old published site versions", "Earlier versions of your website kept in History. The 10 newest are always kept.",
             180, SiteVersion, lambda: SiteVersion.created_at, lambda b: [SiteVersion.kind == "publish"]),
    Category("checkpoints", "Old saved versions", "Versions you saved by name in KIKI Studio's History.",
             365, SiteVersion, lambda: SiteVersion.created_at, lambda b: [SiteVersion.kind == "checkpoint"]),
    Category("messages", "Archived contact messages", "Messages from your site's forms that you archived.",
             365, SiteMessage, lambda: SiteMessage.created_at, lambda b: [SiteMessage.status == "archived"]),
    Category("carts", "Abandoned carts", "Carts people left without buying (used for cart reminders).",
             60, CheckoutCart, lambda: CheckoutCart.updated_at, lambda b: [CheckoutCart.order_id.is_(None)]),
    Category("reminder_log", "Sent reminder log", "The record of appointment and event reminders already sent.",
             180, ReminderLog, lambda: ReminderLog.sent_at),
    Category("stock_alerts", "Sent \"back in stock\" alerts", "Back-in-stock requests that were already emailed.",
             180, StockAlert, lambda: StockAlert.notified_at, lambda b: [StockAlert.notified_at.is_not(None)]),
    Category("marketing_visits", "Old marketing visit counts", "Daily counts of visits from your links and campaigns.",
             730, MarketingVisit, lambda: MarketingVisit.day),
    Category("ai_usage", "AI writing usage counts", "How many AI writing requests were made each day (for the daily limit).",
             30, AiUsage, lambda: AiUsage.day),
]
KEPT = [
    ("Orders and in-store sales", Order), ("Refunds", OrderRefund), ("Food orders", FoodOrder), ("Bookings", Booking), ("Tickets", TicketOrder),
    ("Rentals", Rental), ("Class packs", Pack), ("Gift cards", GiftCard), ("Quotes and invoices", Document), ("Time clock", TimeEntry),
]


def _business_tables() -> list[Table]:
    return [t for t in Base.metadata.sorted_tables if "business_id" in t.c]


def used_files(session: Session, business_id: uuid.UUID) -> set[str]:
    """Every uploaded file name the business's records mention anywhere (designs, products, posts, galleries…)."""
    found: set[str] = set()
    for row in session.execute(text("SELECT b::text FROM businesses b WHERE id = :b"), {"b": business_id}):
        found.update(FILE_NAME.findall(row[0]))
    for table in _business_tables():
        q = text(f'SELECT t::text FROM "{table.name}" t WHERE business_id = :b')  # table names come from our own models
        for row in session.execute(q, {"b": business_id}):
            found.update(FILE_NAME.findall(row[0]))
    return found


def unused_files(session: Session, business_id: uuid.UUID) -> list[tuple[str, int]]:
    used = used_files(session, business_id)
    cutoff = clock.time() - NEW_FILE_GRACE.total_seconds()
    return [(name, size) for name, size, modified in storage.list_files(business_id) if name not in used and modified < cutoff]


def _condition(c: Category, business_id: uuid.UUID, days: int) -> list:
    col = c.when()
    cutoff = datetime.now(UTC) - timedelta(days=days)
    age = col < (cutoff.date() if c.key in ("marketing_visits", "ai_usage") else cutoff)
    conds = [c.model.business_id == business_id, age, *c.extra(business_id)]  # type: ignore[attr-defined]
    if c.key == "site_versions":  # always keep the 10 newest
        keep = select(SiteVersion.id).where(SiteVersion.business_id == business_id, SiteVersion.kind == "publish").order_by(SiteVersion.created_at.desc()).limit(10)
        conds.append(SiteVersion.id.not_in(keep))
    return conds


def _size(session: Session, model: type, conds: list) -> tuple[int, int]:
    table = model.__table__  # type: ignore[attr-defined]
    whole_row = literal_column(f'"{table.name}"')  # pg_column_size(<table>) = the size of each whole row
    count, size = session.execute(select(func.count(), func.coalesce(func.sum(func.pg_column_size(whole_row)), 0)).select_from(table).where(*conds)).one()
    return int(count), int(size)


def overview(session: Session, business_id: uuid.UUID) -> dict:
    files = storage.list_files(business_id)
    unused = unused_files(session, business_id)
    cats = [{"key": "unused_files", "label": "Photos and files nothing uses", "description": "Uploads that no page, product, post, gallery or setting uses any more (anything uploaded in the last day is left alone).",
             "days": None, "count": len(unused), "bytes": sum(s for _, s in unused)}]
    for c in CATEGORIES:
        count, size = _size(session, c.model, _condition(c, business_id, c.days))
        cats.append({"key": c.key, "label": c.label, "description": c.description, "days": c.days, "count": count, "bytes": size})
    ended = _ended_tests(session, business_id)
    if ended:
        count, size = _size(session, AbStat, [AbStat.business_id == business_id, AbStat.experiment.in_(ended)])
        cats.append({"key": "ab_results", "label": "Results of ended A/B tests", "description": "Counts for tests no longer on your site.", "days": None, "count": count, "bytes": size})
    data_bytes = 0
    for table in _business_tables():
        data_bytes += int(session.scalar(text(f'SELECT coalesce(sum(pg_column_size(t.*)), 0) FROM "{table.name}" t WHERE business_id = :b'), {"b": business_id}) or 0)
    kept = [{"label": label, "count": int(session.scalar(select(func.count()).select_from(m).where(m.business_id == business_id)) or 0)} for label, m in KEPT]  # type: ignore[attr-defined]
    return {
        "files": {"count": len(files), "bytes": sum(s for _, s, _ in files)},
        "data_bytes": data_bytes,
        "records_bytes": storage.records_size(business_id),
        "categories": cats,
        "kept": kept,
    }


def clean(session: Session, business_id: uuid.UUID, key: str, days: int | None) -> int:
    """Removes one category's old things; returns how many."""
    if key == "unused_files":
        return storage.delete_files(business_id, [n for n, _ in unused_files(session, business_id)])
    if key == "ab_results":
        ended = _ended_tests(session, business_id)
        n = session.execute(delete(AbStat).where(AbStat.business_id == business_id, AbStat.experiment.in_(ended))).rowcount if ended else 0
        session.commit()
        return n
    c = next((x for x in CATEGORIES if x.key == key), None)
    if c is None:
        raise KeyError(key)
    n = session.execute(delete(c.model).where(*_condition(c, business_id, max(days if days is not None else c.days, 7)))).rowcount  # type: ignore[arg-type]
    session.commit()
    return n


def clear_caches(session: Session, business_id: uuid.UUID) -> int:
    """Forgets what KIKI's servers keep in memory for the business (firewall rules, partner tour times)."""
    firewall.forget_store(str(business_id))
    cleared = 1
    for tour_id in session.scalars(select(Tour.id).where(Tour.business_id == business_id)):
        if live._cache.pop(tour_id, None) is not None:
            cleared += 1
    return cleared
