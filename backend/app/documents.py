"""Quotes & invoices: totals, what's due now, and numbering.

A quote's deposit (deposit_percent of the total) is paid when the customer accepts it. Turning an
accepted quote into an invoice copies its lines and carries the deposit over as a payment, so the
invoice asks only for the rest.

An invoice can repeat (every week, 2 weeks, month, quarter or year, until a date or until stopped):
the regular job sends a fresh copy on each date.
"""

import calendar
import secrets
import uuid
from datetime import UTC, date, datetime, timedelta
from decimal import ROUND_HALF_UP, Decimal

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.models import Document, DocumentPayment

FIRST_NUMBER = 1001


def label(doc: Document) -> str:
    return f"{'Q' if doc.kind == 'quote' else 'INV'}-{doc.number}"


def line_total(line: dict) -> int:
    return int((Decimal(str(line["quantity"])) * line["unit_cents"]).quantize(Decimal("1"), rounding=ROUND_HALF_UP))


def totals(lines: list[dict], discount_cents: int, tax_percent: Decimal) -> tuple[int, int, int]:
    """(subtotal, tax, total): tax applies after the discount."""
    subtotal = sum(line_total(line) for line in lines)
    taxable = max(subtotal - discount_cents, 0)
    tax = int((Decimal(taxable) * tax_percent / 100).quantize(Decimal("1"), rounding=ROUND_HALF_UP))
    return subtotal, tax, taxable + tax


def deposit(doc: Document) -> int:
    return int((Decimal(doc.total_cents) * doc.deposit_percent / 100).quantize(Decimal("1"), rounding=ROUND_HALF_UP))


def due_now(doc: Document) -> int:
    """What the customer can pay right now: an accepted quote's deposit, or a sent invoice's balance."""
    if doc.kind == "quote":
        return max(deposit(doc) - doc.paid_cents, 0) if doc.status == "accepted" and doc.deposit_percent else 0
    return max(doc.total_cents - doc.paid_cents, 0) if doc.status == "sent" else 0


def overdue(doc: Document, today: date | None = None) -> bool:
    return doc.kind == "invoice" and doc.status == "sent" and doc.due_date is not None and doc.due_date < (today or date.today())


def expired(doc: Document, today: date | None = None) -> bool:
    return doc.kind == "quote" and doc.status == "sent" and doc.valid_until is not None and doc.valid_until < (today or date.today())


def next_number(session: Session, business_id: uuid.UUID, kind: str) -> int:
    return (session.scalar(select(func.max(Document.number)).where(Document.business_id == business_id, Document.kind == kind)) or FIRST_NUMBER - 1) + 1


def record_payment(session: Session, doc: Document, amount: int, method: str, ref: str | None, by: str | None = None) -> DocumentPayment:
    """Adds a payment; an invoice paid in full becomes `paid`."""
    payment = DocumentPayment(business_id=doc.business_id, document_id=doc.id, amount_cents=amount, method=method, ref=ref, by_email=by)
    session.add(payment)
    doc.paid_cents += amount
    if doc.kind == "invoice" and doc.paid_cents >= doc.total_cents:
        doc.status, doc.paid_at = "paid", datetime.now(UTC)
    return payment



# ---------- Repeating invoices ----------

EVERY = {"week": "week", "2weeks": "2 weeks", "month": "month", "quarter": "3 months", "year": "year"}


def advance(d: date, every: str) -> date:
    """The next date in the series (month ends stay sensible: Jan 31 -> Feb 28)."""
    if every == "week":
        return d + timedelta(days=7)
    if every == "2weeks":
        return d + timedelta(days=14)
    months = {"month": 1, "quarter": 3, "year": 12}[every]
    y, m = divmod(d.month - 1 + months, 12)
    year, month = d.year + y, m + 1
    return date(year, month, min(d.day, calendar.monthrange(year, month)[1]))


def issue_repeat(session: Session, template: Document, today: date) -> Document:
    """A new invoice from a repeating one, sent today with the same payment terms."""
    days_to_pay = (template.due_date - template.created_at.date()).days if template.due_date else 14
    inv = Document(
        business_id=template.business_id, kind="invoice", number=next_number(session, template.business_id, "invoice"), access_key=secrets.token_urlsafe(18),
        status="sent", customer_id=template.customer_id, customer_name=template.customer_name, customer_email=template.customer_email,
        customer_phone=template.customer_phone, customer_address=template.customer_address, title=template.title, lines=template.lines,
        discount_cents=template.discount_cents, tax_percent=template.tax_percent, subtotal_cents=template.subtotal_cents, tax_cents=template.tax_cents,
        total_cents=template.total_cents, notes=template.notes, due_date=today + timedelta(days=max(days_to_pay, 0)), repeat_of_id=template.id,
        sent_at=datetime.now(UTC),
    )
    session.add(inv)
    session.flush()
    return inv


def due_repeats(session: Session, business_id: uuid.UUID, today: date) -> list[tuple[Document, Document]]:
    """Issues every repeating invoice that's due (catching up if the job missed a day). Returns (template, new invoice)."""
    out = []
    for t in session.scalars(select(Document).where(Document.business_id == business_id, Document.repeat_every.is_not(None),
                                                    Document.next_issue_on <= today, Document.status != "void").with_for_update()):
        if t.repeat_until and t.next_issue_on > t.repeat_until:
            t.repeat_every = t.next_issue_on = None
            continue
        out.append((t, issue_repeat(session, t, today)))
        t.next_issue_on = advance(t.next_issue_on, t.repeat_every)
        if t.repeat_until and t.next_issue_on > t.repeat_until:
            t.repeat_every, t.next_issue_on = None, None  # that was the last one
    return out
