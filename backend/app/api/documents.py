"""Quotes & invoices: written in the dashboard, viewed, accepted and paid by the customer online."""

import secrets
import uuid
from zoneinfo import ZoneInfo
from datetime import UTC, date, datetime, timedelta
from decimal import Decimal
from typing import Annotated, Literal

from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException, Query, status
from pydantic import BaseModel, ConfigDict, EmailStr, Field, model_validator
from sqlalchemy import func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app import documents as docs
from app import emails, payments
from app.auth import CurrentUser, require_member
from app.config import get_settings
from app.db import get_session
from app.hosts import business_for_host, require_module
from app.models import Business, Document, DocumentPayment

router = APIRouter(tags=["quotes & invoices"])
SessionDep = Annotated[Session, Depends(get_session)]
HostQuery = Annotated[str, Query(max_length=253)]
KeyQuery = Annotated[str, Query(max_length=60)]
PAY_KIND = "document"


class Line(BaseModel):
    description: str = Field(min_length=1, max_length=300)
    quantity: Decimal = Field(gt=0, le=100_000, decimal_places=2)
    unit_cents: int = Field(ge=-10_000_000, le=10_000_000)  # negative = a credit line


class DocumentIn(BaseModel):
    kind: Literal["quote", "invoice"]
    customer_name: str = Field(min_length=1, max_length=120)
    customer_email: EmailStr
    customer_phone: str | None = Field(default=None, max_length=40)
    customer_address: str | None = Field(default=None, max_length=300)
    title: str = Field(default="", max_length=160)
    lines: list[Line] = Field(min_length=1, max_length=100)
    discount_cents: int = Field(default=0, ge=0, le=100_000_000)
    tax_percent: Decimal = Field(default=Decimal(0), ge=0, le=30, decimal_places=3)
    deposit_percent: int = Field(default=0, ge=0, le=100, description="Quotes: paid online when the customer accepts")
    notes: str = Field(default="", max_length=4000)
    valid_until: date | None = None
    due_date: date | None = None

    @model_validator(mode="after")
    def _kind(self) -> "DocumentIn":
        if self.kind == "invoice":
            self.deposit_percent, self.valid_until = 0, None
        else:
            self.due_date = None
        return self


class PaymentOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    amount_cents: int
    method: str
    ref: str | None
    by_email: str | None
    created_at: datetime


class DocumentOut(BaseModel):
    id: uuid.UUID
    kind: str
    number: int
    label: str
    status: str  # also "overdue"/"expired" when that's what's happening
    customer_name: str
    customer_email: str
    customer_phone: str | None
    customer_address: str | None
    title: str
    lines: list[dict]
    discount_cents: int
    tax_percent: Decimal
    subtotal_cents: int
    tax_cents: int
    total_cents: int
    paid_cents: int
    deposit_percent: int
    deposit_cents: int
    due_now_cents: int
    notes: str
    valid_until: date | None
    due_date: date | None
    from_quote_id: uuid.UUID | None
    signed_name: str | None
    decline_reason: str | None
    sent_at: datetime | None
    viewed_at: datetime | None
    accepted_at: datetime | None
    paid_at: datetime | None
    created_at: datetime
    repeat_every: str | None = None  # week | 2weeks | month | quarter | year
    repeat_until: date | None = None
    next_issue_on: date | None = None  # when the next copy is sent
    repeat_of_id: uuid.UUID | None = None  # sent automatically from this repeating invoice
    payments: list[PaymentOut] = []
    link: str = ""  # the customer's page (team only)


class Summary(BaseModel):
    documents: list[DocumentOut]
    unpaid_cents: int  # sent invoices, still owed
    overdue_cents: int
    quotes_waiting: int  # sent, no answer yet
    paid_30_days_cents: int


class PaymentIn(BaseModel):
    amount_cents: int = Field(gt=0, le=100_000_000)
    method: Literal["cash", "check", "transfer", "other"]
    ref: str | None = Field(default=None, max_length=120)


class AcceptIn(BaseModel):
    signed_name: str = Field(min_length=2, max_length=120)


class DeclineIn(BaseModel):
    reason: str | None = Field(default=None, max_length=500)


class PayIn(BaseModel):
    payment_intent_id: str | None = Field(default=None, max_length=64)


def _status(doc: Document) -> str:
    return "overdue" if docs.overdue(doc) else "expired" if docs.expired(doc) else doc.status


def _out(session: Session, business: Business, doc: Document, with_payments: bool = True, link: bool = True) -> DocumentOut:
    fields = {f: getattr(doc, f) for f in DocumentOut.model_fields if hasattr(doc, f) and f not in ("payments", "status", "link")}
    out = DocumentOut(**fields, label=docs.label(doc), status=_status(doc), deposit_cents=docs.deposit(doc), due_now_cents=docs.due_now(doc))
    if with_payments:
        out.payments = [PaymentOut.model_validate(p) for p in session.scalars(select(DocumentPayment).where(DocumentPayment.document_id == doc.id).order_by(DocumentPayment.created_at))]
    if link:
        out.link = f"{emails.store_url(session, business)}/doc/{doc.id}?key={doc.access_key}"
    return out


def _doc(session: Session, business_id: uuid.UUID, doc_id: uuid.UUID, lock: bool = False) -> Document:
    q = select(Document).where(Document.id == doc_id, Document.business_id == business_id)
    doc = session.scalar(q.with_for_update() if lock else q)
    if doc is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Not found")
    return doc


def _business(session: Session, business_id: uuid.UUID) -> Business:
    business = session.get(Business, business_id)
    if business is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Business not found")
    return business


def _fill(doc: Document, data: DocumentIn) -> None:
    lines = [{"description": line.description.strip(), "quantity": float(line.quantity), "unit_cents": line.unit_cents} for line in data.lines]
    subtotal, tax, total = docs.totals(lines, data.discount_cents, data.tax_percent)
    if total < 0:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, "The total can't be below zero")
    doc.customer_name, doc.customer_email = data.customer_name.strip(), str(data.customer_email).lower()
    doc.customer_phone, doc.customer_address = data.customer_phone, data.customer_address
    doc.title, doc.lines, doc.discount_cents, doc.tax_percent = data.title.strip(), lines, data.discount_cents, data.tax_percent
    doc.subtotal_cents, doc.tax_cents, doc.total_cents = subtotal, tax, total
    doc.deposit_percent, doc.notes, doc.valid_until, doc.due_date = data.deposit_percent, data.notes, data.valid_until, data.due_date


def _team_alert(session: Session, business: Business, doc: Document, event: str, detail: str, background: BackgroundTasks) -> None:
    if team := emails.team_emails(session, business.id):
        dashboard = f"{get_settings().dashboard_url}/dashboard/{business.id}/invoices"
        background.add_task(emails.deliver, emails.document_team_alert(business.name, dashboard, docs.label(doc), event, detail, team))


def _email_customer(session: Session, business: Business, doc: Document, background: BackgroundTasks, reminder: bool = False) -> None:
    link = f"{emails.store_url(session, business)}/doc/{doc.id}?key={doc.access_key}"
    due = doc.due_date.strftime("%b %-d, %Y") if doc.due_date else None
    background.add_task(emails.deliver, emails.document_email(business.name, doc.kind, docs.label(doc), doc.title, doc.total_cents,
                                                              doc.total_cents - doc.paid_cents, link, doc.customer_email, doc.customer_name, due, reminder))


# ---------- Dashboard ----------

@router.get("/businesses/{business_id}/documents", response_model=Summary)
def list_documents(
    business_id: uuid.UUID, user: CurrentUser, session: SessionDep,
    kind: Literal["quote", "invoice"] | None = None, q: Annotated[str | None, Query(max_length=120)] = None,
) -> Summary:
    require_member(session, user, business_id)
    business = _business(session, business_id)
    query = select(Document).where(Document.business_id == business_id)
    if kind:
        query = query.where(Document.kind == kind)
    if q and q.strip():
        like = f"%{q.strip().lower()}%"
        query = query.where(func.lower(Document.customer_name).like(like) | func.lower(Document.customer_email).like(like) | func.lower(Document.title).like(like))
    found = list(session.scalars(query.order_by(Document.created_at.desc()).limit(500)))
    everything = list(session.scalars(select(Document).where(Document.business_id == business_id, Document.status.in_(["sent", "paid"]))))
    unpaid = [d for d in everything if d.kind == "invoice" and d.status == "sent"]
    month_ago = datetime.now(UTC) - timedelta(days=30)
    paid_recent = session.scalar(select(func.coalesce(func.sum(DocumentPayment.amount_cents), 0)).where(
        DocumentPayment.business_id == business_id, DocumentPayment.created_at >= month_ago, DocumentPayment.method != "deposit")) or 0
    return Summary(
        documents=[_out(session, business, d, with_payments=False, link=False) for d in found],
        unpaid_cents=sum(d.total_cents - d.paid_cents for d in unpaid), overdue_cents=sum(d.total_cents - d.paid_cents for d in unpaid if docs.overdue(d)),
        quotes_waiting=sum(1 for d in everything if d.kind == "quote" and d.status == "sent" and not docs.expired(d)), paid_30_days_cents=paid_recent,
    )


@router.post("/businesses/{business_id}/documents", status_code=status.HTTP_201_CREATED, response_model=DocumentOut)
def create_document(business_id: uuid.UUID, data: DocumentIn, user: CurrentUser, session: SessionDep) -> DocumentOut:
    """A new quote or invoice, as a draft (nothing is sent yet). Owners and admins."""
    require_member(session, user, business_id, minimum_role="admin")
    business = _business(session, business_id)
    doc = Document(business_id=business_id, kind=data.kind, number=docs.next_number(session, business_id, data.kind),
                   access_key=secrets.token_urlsafe(18), status="draft")
    _fill(doc, data)
    if data.kind == "invoice" and doc.due_date is None:
        doc.due_date = date.today() + timedelta(days=14)
    if data.kind == "quote" and doc.valid_until is None:
        doc.valid_until = date.today() + timedelta(days=30)
    session.add(doc)
    session.commit()
    return _out(session, business, doc)


@router.get("/businesses/{business_id}/documents/{doc_id}", response_model=DocumentOut)
def get_document(business_id: uuid.UUID, doc_id: uuid.UUID, user: CurrentUser, session: SessionDep) -> DocumentOut:
    require_member(session, user, business_id)
    return _out(session, _business(session, business_id), _doc(session, business_id, doc_id))


@router.put("/businesses/{business_id}/documents/{doc_id}", response_model=DocumentOut)
def edit_document(business_id: uuid.UUID, doc_id: uuid.UUID, data: DocumentIn, user: CurrentUser, session: SessionDep) -> DocumentOut:
    """Drafts and sent ones nobody has answered or paid yet (send it again afterwards)."""
    require_member(session, user, business_id, minimum_role="admin")
    doc = _doc(session, business_id, doc_id, lock=True)
    if doc.status not in ("draft", "sent") or doc.paid_cents or data.kind != doc.kind:
        raise HTTPException(status.HTTP_409_CONFLICT, f"This {doc.kind} can't be changed anymore")
    _fill(doc, data)
    session.commit()
    return _out(session, _business(session, business_id), doc)


@router.delete("/businesses/{business_id}/documents/{doc_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_draft(business_id: uuid.UUID, doc_id: uuid.UUID, user: CurrentUser, session: SessionDep) -> None:
    require_member(session, user, business_id, minimum_role="admin")
    doc = _doc(session, business_id, doc_id)
    if doc.status != "draft":
        raise HTTPException(status.HTTP_409_CONFLICT, "Only drafts can be deleted (void an invoice instead)")
    session.delete(doc)
    session.commit()


@router.post("/businesses/{business_id}/documents/{doc_id}/send", response_model=DocumentOut)
def send(business_id: uuid.UUID, doc_id: uuid.UUID, user: CurrentUser, session: SessionDep, background: BackgroundTasks) -> DocumentOut:
    """Emails the customer their link (again, if it was already sent)."""
    require_member(session, user, business_id, minimum_role="admin")
    business = _business(session, business_id)
    doc = _doc(session, business_id, doc_id, lock=True)
    if doc.status not in ("draft", "sent"):
        raise HTTPException(status.HTTP_409_CONFLICT, f"This {doc.kind} is already {doc.status}")
    doc.status, doc.sent_at = "sent", datetime.now(UTC)
    if doc.kind == "invoice" and doc.total_cents <= doc.paid_cents:
        doc.status, doc.paid_at = "paid", doc.paid_at or datetime.now(UTC)
    session.commit()
    _email_customer(session, business, doc, background)
    return _out(session, business, doc)


@router.post("/businesses/{business_id}/documents/{doc_id}/remind", response_model=DocumentOut)
def remind(business_id: uuid.UUID, doc_id: uuid.UUID, user: CurrentUser, session: SessionDep, background: BackgroundTasks) -> DocumentOut:
    """A friendly reminder for an unpaid invoice."""
    require_member(session, user, business_id, minimum_role="admin")
    business = _business(session, business_id)
    doc = _doc(session, business_id, doc_id)
    if doc.kind != "invoice" or doc.status != "sent":
        raise HTTPException(status.HTTP_409_CONFLICT, "Only unpaid invoices get reminders")
    doc.reminded_at = datetime.now(UTC)
    session.commit()
    _email_customer(session, business, doc, background, reminder=True)
    return _out(session, business, doc)


@router.post("/businesses/{business_id}/documents/{doc_id}/invoice", status_code=status.HTTP_201_CREATED, response_model=DocumentOut)
def make_invoice(business_id: uuid.UUID, doc_id: uuid.UUID, user: CurrentUser, session: SessionDep) -> DocumentOut:
    """Turns an accepted quote into an invoice (a draft to check and send); the deposit already
    paid is credited, so the invoice asks only for the rest."""
    require_member(session, user, business_id, minimum_role="admin")
    business = _business(session, business_id)
    quote = _doc(session, business_id, doc_id, lock=True)
    if quote.kind != "quote" or quote.status != "accepted":
        raise HTTPException(status.HTTP_409_CONFLICT, "Only accepted quotes can become invoices")
    inv = Document(
        business_id=business_id, kind="invoice", number=docs.next_number(session, business_id, "invoice"), access_key=secrets.token_urlsafe(18),
        status="draft", customer_id=quote.customer_id, customer_name=quote.customer_name, customer_email=quote.customer_email,
        customer_phone=quote.customer_phone, customer_address=quote.customer_address, title=quote.title, lines=quote.lines,
        discount_cents=quote.discount_cents, tax_percent=quote.tax_percent, subtotal_cents=quote.subtotal_cents, tax_cents=quote.tax_cents,
        total_cents=quote.total_cents, notes=quote.notes, due_date=date.today() + timedelta(days=14), from_quote_id=quote.id,
    )
    session.add(inv)
    session.flush()
    if quote.paid_cents:
        docs.record_payment(session, inv, quote.paid_cents, "deposit", f"Deposit paid on {docs.label(quote)}")
    quote.status = "invoiced"
    session.commit()
    return _out(session, business, inv)


@router.post("/businesses/{business_id}/documents/{doc_id}/payments", response_model=DocumentOut)
def record_offline_payment(business_id: uuid.UUID, doc_id: uuid.UUID, data: PaymentIn, user: CurrentUser, session: SessionDep, background: BackgroundTasks) -> DocumentOut:
    """Cash, check or bank transfer received outside KIKI."""
    require_member(session, user, business_id, minimum_role="admin")
    business = _business(session, business_id)
    doc = _doc(session, business_id, doc_id, lock=True)
    if doc.kind != "invoice" or doc.status not in ("draft", "sent"):
        raise HTTPException(status.HTTP_409_CONFLICT, "Payments go on unpaid invoices")
    if data.amount_cents > doc.total_cents - doc.paid_cents:
        raise HTTPException(status.HTTP_409_CONFLICT, f"Only {doc.total_cents - doc.paid_cents} cents are still owed")
    docs.record_payment(session, doc, data.amount_cents, data.method, data.ref, user.email)
    session.commit()
    return _out(session, business, doc)


@router.post("/businesses/{business_id}/documents/{doc_id}/void", response_model=DocumentOut)
def void(business_id: uuid.UUID, doc_id: uuid.UUID, user: CurrentUser, session: SessionDep) -> DocumentOut:
    """Cancels an invoice that shouldn't be paid (refund any card payment from Stripe first)."""
    require_member(session, user, business_id, minimum_role="admin")
    doc = _doc(session, business_id, doc_id, lock=True)
    if doc.kind != "invoice" or doc.status not in ("draft", "sent"):
        raise HTTPException(status.HTTP_409_CONFLICT, "Only unpaid invoices can be voided")
    doc.status = "void"
    session.commit()
    return _out(session, _business(session, business_id), doc)


# ---------- The customer's page ----------

def _store(session: Session, host: str) -> Business:
    business, _ = business_for_host(session, host)
    require_module(session, business, "invoices")
    return business


def _by_key(session: Session, business: Business, doc_id: uuid.UUID, key: str, lock: bool = False) -> Document:
    q = select(Document).where(Document.id == doc_id, Document.business_id == business.id)
    doc = session.scalar(q.with_for_update() if lock else q)
    if doc is None or doc.status == "draft" or not secrets.compare_digest(doc.access_key, key):
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Not found")
    return doc


class CustomerView(DocumentOut):
    business_name: str
    can_accept: bool


def _view(session: Session, business: Business, doc: Document) -> CustomerView:
    out = _out(session, business, doc, link=False)
    return CustomerView(**out.model_dump(), business_name=business.name, can_accept=doc.kind == "quote" and doc.status == "sent" and not docs.expired(doc))


@router.get("/shop/documents/{doc_id}", response_model=CustomerView)
def customer_view(doc_id: uuid.UUID, session: SessionDep, host: HostQuery, key: KeyQuery) -> CustomerView:
    business = _store(session, host)
    doc = _by_key(session, business, doc_id, key)
    if doc.viewed_at is None:
        doc.viewed_at = datetime.now(UTC)
        session.commit()
    return _view(session, business, doc)


@router.post("/shop/documents/{doc_id}/accept", response_model=CustomerView)
def accept(doc_id: uuid.UUID, data: AcceptIn, session: SessionDep, host: HostQuery, key: KeyQuery, background: BackgroundTasks) -> CustomerView:
    """The customer accepts the quote by typing their name (then pays the deposit, if any)."""
    business = _store(session, host)
    doc = _by_key(session, business, doc_id, key, lock=True)
    if doc.kind != "quote" or doc.status != "sent":
        raise HTTPException(status.HTTP_409_CONFLICT, f"This quote is already {doc.status}")
    if docs.expired(doc):
        raise HTTPException(status.HTTP_409_CONFLICT, f"This quote expired on {doc.valid_until}. Please ask {business.name} for a new one.")
    doc.status, doc.accepted_at, doc.signed_name = "accepted", datetime.now(UTC), data.signed_name.strip()
    session.commit()
    _team_alert(session, business, doc, "accepted", f"{doc.customer_name} accepted {doc.title or 'the quote'} ({doc.total_cents / 100:.2f}).", background)
    return _view(session, business, doc)


@router.post("/shop/documents/{doc_id}/decline", response_model=CustomerView)
def decline(doc_id: uuid.UUID, data: DeclineIn, session: SessionDep, host: HostQuery, key: KeyQuery, background: BackgroundTasks) -> CustomerView:
    business = _store(session, host)
    doc = _by_key(session, business, doc_id, key, lock=True)
    if doc.kind != "quote" or doc.status != "sent":
        raise HTTPException(status.HTTP_409_CONFLICT, f"This quote is already {doc.status}")
    doc.status, doc.decline_reason = "declined", (data.reason or "").strip() or None
    session.commit()
    _team_alert(session, business, doc, "declined", f"{doc.customer_name} declined{f': {doc.decline_reason}' if doc.decline_reason else '.'}", background)
    return _view(session, business, doc)


def _match(doc: Document, amount: int) -> str:
    return payments.match_key({"doc": str(doc.id), "amount": amount, "paid": doc.paid_cents})


@router.post("/shop/documents/{doc_id}/pay/start", response_model=payments.PaymentStart)
def start_payment(doc_id: uuid.UUID, session: SessionDep, host: HostQuery, key: KeyQuery) -> payments.PaymentStart:
    """Step 1 of paying a deposit or invoice: a card authorization for exactly what's due now."""
    business = _store(session, host)
    doc = _by_key(session, business, doc_id, key)
    amount = docs.due_now(doc)
    if amount <= 0:
        raise HTTPException(status.HTTP_409_CONFLICT, "Nothing is due right now")
    what = f"Deposit on {docs.label(doc)}" if doc.kind == "quote" else f"Invoice {docs.label(doc)}"
    return payments.start(session, business, amount, doc.customer_email, f"{business.name} · {what}", PAY_KIND, _match(doc, amount))


@router.post("/shop/documents/{doc_id}/pay", response_model=CustomerView)
def pay(doc_id: uuid.UUID, data: PayIn, session: SessionDep, host: HostQuery, key: KeyQuery, background: BackgroundTasks) -> CustomerView:
    """Step 2: charges the approved card and records the payment."""
    business = _store(session, host)
    doc = _by_key(session, business, doc_id, key, lock=True)
    amount = docs.due_now(doc)
    try:
        if amount <= 0:
            raise HTTPException(status.HTTP_409_CONFLICT, "Nothing is due right now")
        card = payments.verify(business, data.payment_intent_id, amount, PAY_KIND, _match(doc, amount))
    except HTTPException:
        payments.release(business, data.payment_intent_id)
        raise
    ref = card.intent_id if card else payments.charge(business_id=business.id, amount_cents=amount, email=doc.customer_email)
    payment = docs.record_payment(session, doc, amount, "card", ref)
    try:
        session.flush()
    except IntegrityError:
        session.rollback()
        raise HTTPException(status.HTTP_409_CONFLICT, payments.ALREADY_USED) from None
    payment.card_label = payments.capture(session, card, amount)
    session.commit()
    what = "deposit" if doc.kind == "quote" else "payment"
    _team_alert(session, business, doc, "paid", f"{doc.customer_name} paid a {amount / 100:.2f} {what} by card.", background)
    return _view(session, business, doc)



# ---------- Repeating invoices ----------

class RepeatIn(BaseModel):
    every: Literal["week", "2weeks", "month", "quarter", "year"] | None  # None = stop repeating
    starts_on: date | None = None  # the first new copy (default: one period from today)
    until: date | None = None  # last date a copy can go out (empty = until stopped)


@router.put("/businesses/{business_id}/documents/{doc_id}/repeat", response_model=DocumentOut)
def set_repeat(business_id: uuid.UUID, doc_id: uuid.UUID, data: RepeatIn, user: CurrentUser, session: SessionDep) -> DocumentOut:
    """Sends a fresh copy of this invoice every week/2 weeks/month/quarter/year (e.g. a monthly
    cleaning or lawn plan), or stops it. Owners and admins."""
    require_member(session, user, business_id, minimum_role="admin")
    business = _business(session, business_id)
    doc = _doc(session, business_id, doc_id, lock=True)
    if doc.kind != "invoice" or doc.status == "void":
        raise HTTPException(status.HTTP_409_CONFLICT, "Only invoices can repeat")
    if data.every is None:
        doc.repeat_every = doc.repeat_until = doc.next_issue_on = None
    else:
        today = datetime.now(ZoneInfo(business.timezone)).date()
        first = data.starts_on or docs.advance(today, data.every)
        if first <= today:
            raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, "The first repeat has to be after today (this invoice is today's)")
        if data.until and data.until < first:
            raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, "The end date is before the first repeat")
        doc.repeat_every, doc.repeat_until, doc.next_issue_on = data.every, data.until, first
    session.commit()
    return _out(session, business, doc)


def send_repeats(session: Session, business: Business) -> int:
    """The regular job: sends every repeating invoice that's due. Returns how many."""
    today = datetime.now(ZoneInfo(business.timezone)).date()
    made = docs.due_repeats(session, business.id, today)
    session.commit()
    url = emails.store_url(session, business) if made else ""
    for _, inv in made:
        due = inv.due_date.strftime("%b %-d, %Y") if inv.due_date else None
        emails.deliver(emails.document_email(business.name, "invoice", docs.label(inv), inv.title, inv.total_cents, inv.total_cents,
                                             f"{url}/doc/{inv.id}?key={inv.access_key}", inv.customer_email, inv.customer_name, due, False))
    return len(made)
