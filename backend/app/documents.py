"""Quotes & invoices: totals, what's due now, and numbering.

A quote's deposit (deposit_percent of the total) is paid when the customer accepts it. Turning an
accepted quote into an invoice copies its lines and carries the deposit over as a payment, so the
invoice asks only for the rest.
"""

import uuid
from datetime import UTC, date, datetime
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
