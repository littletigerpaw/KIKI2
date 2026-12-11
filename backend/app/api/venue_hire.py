"""Venue hire (part of the Events module): people ask to book the venue for a private event on the
store; the team sees requests, makes a quote from one in a click (Quotes & invoices: deposit, accept,
pay online), or declines. Settings live in businesses.module_rules["venue_hire"]."""

import secrets
import uuid
from datetime import date, datetime, time, timedelta
from decimal import Decimal
from typing import Annotated, Literal

from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException, Query, status
from pydantic import BaseModel, ConfigDict, EmailStr, Field
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app import documents as docs
from app import emails
from app.api.documents import _status as doc_status
from app.auth import CurrentUser, require_member
from app.db import get_session
from app.hosts import business_for_host, require_module
from app.models import Business, BusinessModule, Document, VenueRequest

router = APIRouter(tags=["venue hire"])
SessionDep = Annotated[Session, Depends(get_session)]
HostQuery = Annotated[str, Query(max_length=253)]

OCCASIONS = {"birthday": "Birthday", "corporate": "Company event", "wedding": "Wedding or engagement", "party": "Private party", "other": "Something else"}
DEFAULT_INTRO = "Planning a birthday, company party or celebration? Tell us about it and we'll send you a quote."


class Settings(BaseModel):
    enabled: bool = False  # show "Book the venue" on the store
    intro: str = Field(default=DEFAULT_INTRO, max_length=600)
    min_guests: int = Field(default=10, ge=1, le=10000)
    max_guests: int = Field(default=500, ge=1, le=100000)
    notice_days: int = Field(default=7, ge=0, le=365)  # how far ahead people must ask


def settings(business: Business) -> Settings:
    return Settings.model_validate((business.module_rules or {}).get("venue_hire") or {})


class RequestOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    number: int
    name: str
    email: str
    phone: str | None
    company: str | None
    occasion: str
    event_date: date
    start_time: time | None
    hours: Decimal | None
    guests: int
    budget_cents: int | None
    message: str
    status: str  # new | replied | declined
    notes: str | None
    created_at: datetime
    quote_id: uuid.UUID | None
    quote_status: str | None = None  # draft | sent | accepted | ... (the quote's own status)
    quote_number: int | None = None
    booked: bool = False  # the quote was accepted


def _out(session: Session, r: VenueRequest) -> RequestOut:
    out = RequestOut.model_validate(r)
    if r.quote_id:
        doc = session.get(Document, r.quote_id)
        if doc is not None:
            out.quote_status, out.quote_number = doc_status(doc), doc.number
            out.booked = doc.accepted_at is not None
    return out


# ---------- The store ----------

class PublicSettings(BaseModel):
    enabled: bool
    intro: str
    min_guests: int
    max_guests: int
    earliest: date
    occasions: dict[str, str]


def _store(session: Session, host: str) -> Business:
    business, _ = business_for_host(session, host)
    require_module(session, business, "events")
    return business


@router.get("/shop/venue-hire", response_model=PublicSettings)
def public_settings(session: SessionDep, host: HostQuery) -> PublicSettings:
    business = _store(session, host)
    s = settings(business)
    return PublicSettings(enabled=s.enabled, intro=s.intro, min_guests=s.min_guests, max_guests=s.max_guests,
                          earliest=date.today() + timedelta(days=s.notice_days), occasions=OCCASIONS)


class RequestIn(BaseModel):
    name: str = Field(min_length=1, max_length=120)
    email: EmailStr
    phone: str | None = Field(default=None, max_length=40)
    company: str | None = Field(default=None, max_length=120)
    occasion: Literal["birthday", "corporate", "wedding", "party", "other"]
    event_date: date
    start_time: time | None = None
    hours: Decimal | None = Field(default=None, ge=Decimal("0.5"), le=48, decimal_places=1)
    guests: int = Field(ge=1, le=100000)
    budget_cents: int | None = Field(default=None, ge=0, le=100_000_000)
    message: str = Field(default="", max_length=3000)


@router.post("/shop/venue-hire", status_code=status.HTTP_201_CREATED)
def ask(data: RequestIn, session: SessionDep, host: HostQuery, background: BackgroundTasks) -> dict:
    business = _store(session, host)
    s = settings(business)
    if not s.enabled:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "This venue isn't taking private bookings online")
    if data.event_date < date.today() + timedelta(days=s.notice_days):
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, f"Please ask at least {s.notice_days} days ahead" if s.notice_days else "Pick a date in the future")
    if not s.min_guests <= data.guests <= s.max_guests:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, f"Private events here are for {s.min_guests} to {s.max_guests} guests")
    number = (session.scalar(select(func.max(VenueRequest.number)).where(VenueRequest.business_id == business.id)) or 0) + 1
    r = VenueRequest(business_id=business.id, number=number, **{**data.model_dump(), "email": str(data.email).lower()})
    session.add(r)
    session.commit()
    url = emails.store_url(session, business)
    background.add_task(emails.deliver, emails.venue_request_received(business.name, url, r.email, r.name, OCCASIONS[r.occasion], r.event_date, r.guests))
    background.add_task(emails.deliver, emails.venue_request_alert(business.name, emails.team_emails(session, business.id), r.number, r.name,
                                                                   OCCASIONS[r.occasion], r.event_date, r.guests))
    return {"number": r.number}


# ---------- The team ----------

@router.get("/businesses/{business_id}/venue-hire/settings", response_model=Settings)
def get_settings_(business_id: uuid.UUID, user: CurrentUser, session: SessionDep) -> Settings:
    require_member(session, user, business_id)
    return settings(session.get(Business, business_id))  # type: ignore[arg-type]


@router.put("/businesses/{business_id}/venue-hire/settings", response_model=Settings)
def put_settings(business_id: uuid.UUID, data: Settings, user: CurrentUser, session: SessionDep) -> Settings:
    require_member(session, user, business_id, "admin")
    if data.min_guests > data.max_guests:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, "The smallest group can't be bigger than the largest")
    business = session.get(Business, business_id)
    business.module_rules = {**(business.module_rules or {}), "venue_hire": data.model_dump()}  # type: ignore[union-attr]
    session.commit()
    return data


@router.get("/businesses/{business_id}/venue-hire", response_model=list[RequestOut])
def requests(business_id: uuid.UUID, user: CurrentUser, session: SessionDep, state: Literal["open", "past", "all"] = "open") -> list[RequestOut]:
    """Open: upcoming dates that aren't declined, soonest first."""
    require_member(session, user, business_id)
    q = select(VenueRequest).where(VenueRequest.business_id == business_id)
    if state == "open":
        q = q.where(VenueRequest.event_date >= date.today(), VenueRequest.status != "declined").order_by(VenueRequest.event_date)
    elif state == "past":
        q = q.where((VenueRequest.event_date < date.today()) | (VenueRequest.status == "declined")).order_by(VenueRequest.event_date.desc())
    else:
        q = q.order_by(VenueRequest.created_at.desc())
    return [_out(session, r) for r in session.scalars(q.limit(300))]


def _request(session: Session, business_id: uuid.UUID, request_id: uuid.UUID) -> VenueRequest:
    r = session.scalar(select(VenueRequest).where(VenueRequest.id == request_id, VenueRequest.business_id == business_id))
    if r is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Request not found")
    return r


class Update(BaseModel):
    status: Literal["new", "replied", "declined"] | None = None
    notes: str | None = Field(default=None, max_length=3000)


@router.patch("/businesses/{business_id}/venue-hire/{request_id}", response_model=RequestOut)
def update(business_id: uuid.UUID, request_id: uuid.UUID, data: Update, user: CurrentUser, session: SessionDep) -> RequestOut:
    require_member(session, user, business_id, "admin")
    r = _request(session, business_id, request_id)
    if data.status:
        r.status = data.status
    if "notes" in data.model_fields_set:
        r.notes = (data.notes or "").strip() or None
    session.commit()
    return _out(session, r)


@router.post("/businesses/{business_id}/venue-hire/{request_id}/quote", response_model=RequestOut)
def make_quote(business_id: uuid.UUID, request_id: uuid.UUID, user: CurrentUser, session: SessionDep) -> RequestOut:
    """Starts a draft quote with their details and the event filled in (30% deposit to book). The team
    adjusts the prices in Quotes & invoices, then sends it; the customer accepts and pays the deposit online."""
    require_member(session, user, business_id, "admin")
    r = _request(session, business_id, request_id)
    if r.quote_id and session.get(Document, r.quote_id) is not None:
        raise HTTPException(status.HTTP_409_CONFLICT, "There's already a quote for this request")
    when = r.event_date.strftime("%A, %B %-d, %Y") + (f" at {r.start_time.strftime('%-I:%M %p')}" if r.start_time else "")
    hours = f", {r.hours.normalize()} hours" if r.hours else ""
    lines = [{"description": f"Private venue hire: {OCCASIONS[r.occasion].lower()}, {r.guests} guests{hours}", "quantity": 1.0,
              "unit_cents": r.budget_cents or 0}]
    subtotal, tax, total = docs.totals(lines, 0, Decimal(0))
    doc = Document(business_id=business_id, kind="quote", number=docs.next_number(session, business_id, "quote"), access_key=secrets.token_urlsafe(18),
                   status="draft", customer_name=r.name, customer_email=r.email, customer_phone=r.phone,
                   title=f"Private event on {when}", lines=lines, discount_cents=0, tax_percent=Decimal(0), subtotal_cents=subtotal,
                   tax_cents=tax, total_cents=total, deposit_percent=30, valid_until=min(r.event_date, date.today() + timedelta(days=14)),
                   notes=f"Request #{r.number}" + (f" ({r.company})" if r.company else "") + (f"\n{r.message}" if r.message else ""))
    session.add(doc)
    session.flush()
    r.quote_id, r.status = doc.id, "replied"
    # The customer accepts and pays on the quote's page, which needs Quotes & invoices on: switch it on.
    module = session.get(BusinessModule, (business_id, "invoices"))
    if module is None:
        session.add(BusinessModule(business_id=business_id, module="invoices", enabled=True))
    elif not module.enabled:
        module.enabled = True
    session.commit()
    return _out(session, r)
