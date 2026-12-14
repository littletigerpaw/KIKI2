"""The books: every sale, refund and KIKI bill, in one consistent list (the ledger), a summary for a period (sales,
refunds, tax, tips, payment methods, gift cards), a journal export bookkeeping software imports (QuickBooks, Xero),
and each month's archive file.

Archive files are compressed (a month is usually a few kilobytes), kept in private records storage (app/storage.py)
and not counted against the business's own storage. Money records themselves are never deleted (see
app/cleanup.py): tax rules usually ask businesses to keep them for 5 to 7 years.
"""

import csv
import hashlib
import io
import json
import zipfile
from dataclasses import asdict, dataclass
from datetime import UTC, date, datetime, time, timedelta
from zoneinfo import ZoneInfo

from sqlalchemy import case, func, select
from sqlalchemy.orm import Session

from app import storage, stripe_pay
from app.models import Booking, BookPeriod, Business, Document, FoodOrder, GiftCard, Order, OrderRefund, Pack, Rental, TicketOrder

SOURCE_LABELS = {
    "online": "Online store", "in_store": "In store", "food": "Food orders", "tickets": "Tickets", "rentals": "Rentals",
    "bookings": "Appointments & classes", "packs": "Class packs", "gift_cards": "Gift cards sold", "invoices": "Invoices",
}
COLUMNS = ["date", "time", "kind", "source", "reference", "customer", "subtotal", "discount", "tax", "tip", "fees_and_shipping",
           "paid_with_gift_card", "total", "refunded", "net", "payment_method", "status"]


@dataclass
class Line:
    """One money movement (cents). Sales are positive; refunds are their own negative lines."""
    when: datetime
    kind: str  # sale | refund | gift_card_sold
    source: str
    reference: str
    customer: str
    subtotal: int
    discount: int
    tax: int
    tip: int
    fees: int  # shipping, delivery, damage charges
    gift_used: int  # paid with a gift card (that money was counted when the card was sold)
    total: int
    refunded: int  # refunded later (for sources without their own refund lines)
    payment_method: str
    status: str

    @property
    def net(self) -> int:
        return self.total - self.refunded


def window(business: Business, start: date, end: date) -> tuple[datetime, datetime]:
    """From the start of `start` to the end of `end`, in the business's time zone."""
    zone = ZoneInfo(business.timezone)
    return datetime.combine(start, time(0), tzinfo=zone), datetime.combine(end + timedelta(days=1), time(0), tzinfo=zone)


def ledger(session: Session, business: Business, start: date, end: date) -> list[Line]:
    """Every sale and refund between two dates (inclusive), oldest first."""
    since, until = window(business, start, end)
    b = business.id
    out: list[Line] = []
    for o in session.scalars(select(Order).where(Order.business_id == b, Order.status.not_in(["cancelled", "pending"]), Order.created_at >= since, Order.created_at < until)):
        out.append(Line(o.created_at, "sale", "in_store" if o.source == "pos" else "online", f"Order #{o.number}", o.email, o.subtotal_cents, o.discount_cents,
                        o.tax_cents, o.tip_cents, o.shipping_cents, o.gift_cents, o.total_cents, 0, o.pay_method or "card", o.status))
    for r, number, email, src in session.execute(
        select(OrderRefund, Order.number, Order.email, Order.source).join(Order, Order.id == OrderRefund.order_id)
        .where(OrderRefund.business_id == b, OrderRefund.created_at >= since, OrderRefund.created_at < until)
    ):
        how = "+".join(k for k, v in (("card", r.to_card_cents), ("gift card", r.to_gift_cents), ("by hand", r.by_hand_cents)) if v) or "card"
        out.append(Line(r.created_at, "refund", "in_store" if src == "pos" else "online", f"Refund, order #{number}", email, 0, 0, 0, 0, 0, 0, -r.amount_cents, 0, how, r.reason or ""))
    for f in session.scalars(select(FoodOrder).where(FoodOrder.business_id == b, FoodOrder.status != "cancelled", FoodOrder.created_at >= since, FoodOrder.created_at < until)):
        out.append(Line(f.created_at, "sale", "food", f"Food order #{f.number}", f.email, f.subtotal_cents, 0, f.tax_cents, f.tip_cents, f.delivery_fee_cents,
                        f.gift_cents, f.total_cents, 0, f.source if f.source != "online" else "card", f.status))
    for t in session.scalars(select(TicketOrder).where(TicketOrder.business_id == b, TicketOrder.status == "confirmed", TicketOrder.created_at >= since, TicketOrder.created_at < until)):
        out.append(Line(t.created_at, "sale", "tickets", f"Tickets #{t.number}", t.email, t.total_cents - t.tax_cents + t.discount_cents, t.discount_cents, t.tax_cents, 0, 0,
                        t.gift_cents, t.total_cents, 0, "card", t.payment_status))
    for r in session.scalars(select(Rental).where(Rental.business_id == b, Rental.status != "cancelled", Rental.created_at >= since, Rental.created_at < until)):
        out.append(Line(r.created_at, "sale", "rentals", f"Rental #{r.number}", r.email, r.total_cents - r.tax_cents + r.discount_cents - r.damage_cents, r.discount_cents,
                        r.tax_cents, 0, r.damage_cents, r.gift_cents, r.total_cents, 0, "card", r.status))
    taken = case(
        (Booking.settled_order_id.is_not(None), Booking.paid_cents),
        (Booking.checked_out_at.is_not(None), Booking.paid_cents + Booking.visit_paid_cents + Booking.tip_cents),
        (Booking.status.in_(["confirmed", "completed"]) & (Booking.pack_credits == 0), Booking.price_cents),
        else_=Booking.paid_cents)
    for bk, amount in session.execute(
        select(Booking, taken).where(Booking.business_id == b, Booking.starts_at >= since, Booking.starts_at < until,
                                     Booking.checked_out_at.is_not(None) | (Booking.status.in_(["confirmed", "completed"]) & (Booking.pack_credits == 0))
                                     | (Booking.paid_cents > Booking.refunded_cents))
    ):
        tip = bk.tip_cents if bk.checked_out_at is not None and bk.settled_order_id is None else 0
        out.append(Line(bk.starts_at, "sale", "bookings", f"Booking {str(bk.id)[:8]}", bk.email, int(amount or 0) - tip, bk.discount_cents, 0, tip, 0, 0, int(amount or 0),
                        bk.refunded_cents, "card" if bk.paid_cents else "at the visit", bk.status))
    for p in session.scalars(select(Pack).where(Pack.business_id == b, Pack.source == "sold", Pack.created_at >= since, Pack.created_at < until)):
        out.append(Line(p.created_at, "sale", "packs", f"Class pack {str(p.id)[:8]}", p.holder_email, p.price_cents, 0, 0, 0, 0, 0, p.price_cents, 0, "card", p.status))
    for g in session.scalars(select(GiftCard).where(GiftCard.business_id == b, GiftCard.source == "sold", GiftCard.created_at >= since, GiftCard.created_at < until)):
        out.append(Line(g.created_at, "gift_card_sold", "gift_cards", f"Gift card {str(g.id)[:8]}", g.purchaser_email or "", g.initial_cents, 0, 0, 0, 0, 0, g.initial_cents, 0, "card", g.status))
    for d in session.scalars(select(Document).where(Document.business_id == b, Document.paid_at.is_not(None), Document.paid_at >= since, Document.paid_at < until)):
        out.append(Line(d.paid_at, "sale", "invoices", f"Invoice #{d.number}", d.customer_email, d.subtotal_cents, d.discount_cents, d.tax_cents, 0, 0, 0, d.total_cents, 0, "invoice", d.status))  # type: ignore[arg-type]
    return sorted(out, key=lambda x: x.when)


def summary(business: Business, lines: list[Line], start: date, end: date) -> dict:
    """Totals for the period: by source, payment method, tax, tips, refunds and gift cards."""
    by_source: dict[str, dict[str, int]] = {}
    methods: dict[str, int] = {}
    t = {"gross": 0, "refunds": 0, "net": 0, "tax": 0, "tips": 0, "discounts": 0, "fees_and_shipping": 0, "gift_cards_sold": 0, "paid_with_gift_cards": 0, "count": 0}
    for x in lines:
        s = by_source.setdefault(x.source, {"count": 0, "gross": 0, "refunds": 0, "net": 0, "tax": 0, "tips": 0})
        if x.kind == "refund":
            s["refunds"] += -x.total
            t["refunds"] += -x.total
        else:
            s["count"] += 1
            s["gross"] += x.total
            s["refunds"] += x.refunded
            t["count"] += 1
            t["gross"] += x.total
            t["refunds"] += x.refunded
        s["net"] += x.net
        s["tax"] += x.tax
        s["tips"] += x.tip
        t["net"] += x.net
        t["tax"] += x.tax
        t["tips"] += x.tip
        t["discounts"] += x.discount
        t["fees_and_shipping"] += x.fees
        t["paid_with_gift_cards"] += x.gift_used
        if x.kind == "gift_card_sold":
            t["gift_cards_sold"] += x.total
        methods[x.payment_method] = methods.get(x.payment_method, 0) + x.net
    return {
        "business": business.name, "start": start.isoformat(), "end": end.isoformat(), "currency": "USD", "timezone": business.timezone,
        "tax_label": business.tax_label, "tax_rate": str(business.tax_rate),
        "totals": t,
        "sources": [{"source": k, "label": SOURCE_LABELS.get(k, k), **v} for k, v in sorted(by_source.items(), key=lambda kv: -kv[1]["gross"])],
        "payment_methods": [{"method": k, "net": v} for k, v in sorted(methods.items(), key=lambda kv: -kv[1])],
        # Gift cards are money held for customers (a liability) until they're used
        "gift_card_balance_change": t["gift_cards_sold"] - t["paid_with_gift_cards"],
    }


def _money(cents: int) -> str:
    return f"{cents / 100:.2f}"


def ledger_csv(business: Business, lines: list[Line]) -> str:
    zone = ZoneInfo(business.timezone)
    buf = io.StringIO()
    w = csv.writer(buf)
    w.writerow(COLUMNS)
    for x in lines:
        local = x.when.astimezone(zone)
        w.writerow([local.date().isoformat(), local.strftime("%H:%M"), x.kind, SOURCE_LABELS.get(x.source, x.source), x.reference, x.customer,
                    *(_money(v) for v in (x.subtotal, x.discount, x.tax, x.tip, x.fees, x.gift_used, x.total, x.refunded, x.net)), x.payment_method, x.status])
    return buf.getvalue()


def journal_csv(business: Business, lines: list[Line]) -> str:
    """Double-entry lines for bookkeeping software (QuickBooks / Xero journal import): one entry per sale or refund,
    with money in by payment method, sales income, sales tax owed, tips owed to staff and gift cards owed."""
    zone = ZoneInfo(business.timezone)
    buf = io.StringIO()
    w = csv.writer(buf)
    w.writerow(["JournalNo", "Date", "Account", "Description", "Debit", "Credit"])
    for n, x in enumerate(lines, start=1):
        day = x.when.astimezone(zone).date().isoformat()
        desc = f"{x.reference} ({SOURCE_LABELS.get(x.source, x.source)})"
        rows: list[tuple[str, int]] = []  # (account, amount: + debit / - credit)
        if x.kind == "refund":
            rows = [(f"Refunds ({x.payment_method})", -x.total), ("Cash and card payments" if "gift" not in x.payment_method else "Gift cards owed", x.total)]
        else:
            cash = x.total - x.gift_used
            income = x.total - x.tax - x.tip - (x.total if x.kind == "gift_card_sold" else 0)
            if cash:
                rows.append((f"Payments received ({x.payment_method})", cash))
            if x.gift_used:
                rows.append(("Gift cards owed", x.gift_used))
            if x.kind == "gift_card_sold":
                rows.append(("Gift cards owed", -x.total))
            if income:
                rows.append((f"Sales: {SOURCE_LABELS.get(x.source, x.source)}", -income))
            if x.tax:
                rows.append(("Sales tax owed", -x.tax))
            if x.tip:
                rows.append(("Tips owed to staff", -x.tip))
            if x.refunded:  # refunded later (appointments): money back out
                rows += [(f"Refunds ({x.payment_method})", x.refunded), (f"Payments received ({x.payment_method})", -x.refunded)]
        for account, amount in rows:
            w.writerow([n, day, account, desc, _money(amount) if amount > 0 else "", _money(-amount) if amount < 0 else ""])
    return buf.getvalue()


def kiki_bills(business: Business, start: date, end: date) -> list[dict]:
    """What KIKI charged the business (its plan and extras) in the period, from Stripe's official API."""
    if not (stripe_pay.enabled() and business.stripe_customer_id):
        return []
    since, until = window(business, start, end)
    out = []
    for inv in stripe_pay._client().v1.invoices.list({"customer": business.stripe_customer_id, "created": {"gte": int(since.timestamp()), "lt": int(until.timestamp())}, "limit": 100}).data:
        out.append({"date": datetime.fromtimestamp(inv.created, UTC).date().isoformat(), "number": inv.number or inv.id, "status": inv.status,
                    "total": _money(inv.total or 0), "tax": _money(getattr(inv, "tax", 0) or 0), "currency": (inv.currency or "usd").upper(),
                    "pdf": inv.invoice_pdf or ""})
    return out


def month_range(period: str) -> tuple[date, date]:
    y, m = (int(x) for x in period.split("-"))
    first = date(y, m, 1)
    nxt = date(y + (m == 12), m % 12 + 1, 1)
    return first, nxt - timedelta(days=1)


README = """{name}: books for {period}

Made by KIKI on {made} ({timezone}). Amounts are in {currency}.

- ledger.csv: every sale and refund, one per line (open with Excel, Numbers or Google Sheets)
- journal.csv: the same as double-entry journal lines, for QuickBooks, Xero and similar
- summary.json: the month's totals (sales, refunds, sales tax, tips, payment methods, gift cards)
- kiki-bills.csv: what KIKI charged this business this month
- checksums.txt: SHA-256 of each file, to show nothing was changed later

Gift card sales are money held for customers until spent; purchases paid with gift cards were counted when the card was sold.
"""


def build_archive(session: Session, business: Business, period: str, by: str) -> BookPeriod:
    """Makes (or remakes) a month's archive file. Closed months can't be remade."""
    row = session.get(BookPeriod, (business.id, period)) or BookPeriod(business_id=business.id, period=period, notes="")
    if row.closed_at is not None:
        raise ValueError("This month is closed. Reopen it first to remake its records.")
    start, end = month_range(period)
    lines = ledger(session, business, start, end)
    s = summary(business, lines, start, end)
    try:
        bills = kiki_bills(business, start, end)
    except Exception:  # noqa: BLE001 - Stripe unreachable: the month's records still get made; bills can be added by remaking it
        bills = []
    bills_buf = io.StringIO()
    bw = csv.DictWriter(bills_buf, fieldnames=["date", "number", "status", "total", "tax", "currency", "pdf"])
    bw.writeheader()
    bw.writerows(bills)
    files = {
        "README.txt": README.format(name=business.name, period=period, made=datetime.now(UTC).strftime("%Y-%m-%d %H:%M UTC"), timezone=business.timezone, currency=s["currency"]),
        "ledger.csv": ledger_csv(business, lines),
        "journal.csv": journal_csv(business, lines),
        "summary.json": json.dumps({**s, "lines": len(lines), "kiki_bills": len(bills)}, indent=2),
        "kiki-bills.csv": bills_buf.getvalue(),
    }
    files["checksums.txt"] = "".join(f"{hashlib.sha256(v.encode()).hexdigest()}  {k}\n" for k, v in files.items())
    out = io.BytesIO()
    with zipfile.ZipFile(out, "w", zipfile.ZIP_DEFLATED, compresslevel=9) as z:
        for name, text in files.items():
            z.writestr(f"{period}/{name}", text)
    data = out.getvalue()
    slug = "".join(c if c.isalnum() else "-" for c in business.slug)[:40]
    old_key = row.file_key
    row.file_key = storage.save_record(business.id, f"{slug}-books-{period}.zip", data)
    row.size_bytes, row.sha256, row.lines = len(data), hashlib.sha256(data).hexdigest(), len(lines)
    row.built_at, row.built_by = datetime.now(UTC), by
    session.add(row)
    session.commit()
    if old_key:
        try:
            storage.delete_record(old_key)
        except Exception:  # noqa: BLE001 - an old copy left behind only costs a few kilobytes
            pass
    return row


def first_month(session: Session, business: Business) -> str:
    """The first month with anything to record (or the month the business started)."""
    zone = ZoneInfo(business.timezone)
    earliest = business.created_at
    for model, col in ((Order, Order.created_at), (Booking, Booking.starts_at), (FoodOrder, FoodOrder.created_at), (Document, Document.paid_at)):
        first = session.scalar(select(func.min(col)).where(model.business_id == business.id))  # type: ignore[attr-defined]
        if first and first < earliest:
            earliest = first
    return earliest.astimezone(zone).strftime("%Y-%m")


def months(start: str, end: str) -> list[str]:
    y, m = (int(x) for x in start.split("-"))
    out = []
    while f"{y:04d}-{m:02d}" <= end and len(out) < 240:
        out.append(f"{y:04d}-{m:02d}")
        y, m = (y + 1, 1) if m == 12 else (y, m + 1)
    return out


def last_month(business: Business) -> str:
    today = datetime.now(ZoneInfo(business.timezone)).date()
    return (today.replace(day=1) - timedelta(days=1)).strftime("%Y-%m")


def sweep(session: Session, business: Business) -> int:
    """Scheduled: makes the archive for every finished month that doesn't have one yet (the last 3 months)."""
    made = 0
    done = {p for p, k in session.execute(select(BookPeriod.period, BookPeriod.file_key).where(BookPeriod.business_id == business.id)) if k}
    for period in months(max(first_month(session, business), _months_back(last_month(business), 2)), last_month(business)):
        if period not in done:
            build_archive(session, business, period, "KIKI (monthly)")
            made += 1
    return made


def _months_back(period: str, n: int) -> str:
    y, m = (int(x) for x in period.split("-"))
    for _ in range(n):
        y, m = (y - 1, 12) if m == 1 else (y, m - 1)
    return f"{y:04d}-{m:02d}"


def as_dict(line: Line) -> dict:
    d = asdict(line)
    d["when"] = line.when.isoformat()
    d["net"] = line.net
    return d

