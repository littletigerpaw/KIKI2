"""Waitlists on the store (join a full class or a sold-out date, see your place, claim an offered
spot, leave) and in the dashboard (who's waiting, remove someone). Claiming tickets goes through
the normal ticket checkout with the offer's token."""

import uuid
from zoneinfo import ZoneInfo
from datetime import UTC, datetime
from typing import Annotated

from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException, Query, status
from pydantic import BaseModel, ConfigDict, EmailStr, Field, model_validator
from sqlalchemy import select
from sqlalchemy.orm import Session

from app import booking_pay, emails, packs, payments, waitlist
from app.api.bookings import BookingOut, booking_out
from app.auth import CurrentUser, MaybeCustomerEmail, require_member
from app.db import get_session
from app.hosts import business_for_host, require_module
from app.models import Business, Customer, Event, Service, TicketSession, Tour, WaitlistEntry
from app.scheduling import book, is_group
from app.ticketing import TicketType

router = APIRouter(tags=["waitlists"])
SessionDep = Annotated[Session, Depends(get_session)]
HostQuery = Annotated[str, Query(max_length=253)]


class JoinIn(BaseModel):
    service_id: uuid.UUID | None = None  # a class at `start`
    start: datetime | None = None
    session_id: uuid.UUID | None = None  # or an event/tour date
    party_size: int = Field(default=1, ge=1, le=50)
    name: str = Field(min_length=1, max_length=120)
    email: EmailStr
    phone: str | None = Field(default=None, max_length=40, pattern=r"^[0-9+()\-. ]{5,40}$")

    @model_validator(mode="after")
    def _one(self) -> "JoinIn":
        if (self.session_id is None) == (self.service_id is None or self.start is None):
            raise ValueError("Choose a class time or an event/tour date")
        return self


class Spot(BaseModel):
    token: str
    status: str  # waiting | offered | booked | expired | left | removed
    kind: str  # class | tickets
    label: str
    starts_at: datetime
    party_size: int
    place: int | None  # in line, while waiting
    offer_expires_at: datetime | None
    service_id: uuid.UUID | None
    session_id: uuid.UUID | None
    name: str
    email: str
    phone: str | None
    timezone: str
    price_cents: int | None = None  # classes, per person
    pay_now_cents: int = 0  # classes paid online: what's due to claim the spot (0 with a class pack)
    ticket_types: list[TicketType] = []  # tickets
    parent_kind: str | None = None  # tickets: event | tour
    parent_id: uuid.UUID | None = None


class ClaimIn(BaseModel):
    pack_id: uuid.UUID | None = None
    payment_intent_id: str | None = Field(default=None, max_length=64)  # from /pay, when the class is paid online


def _spot(session: Session, business: Business, e: WaitlistEntry) -> Spot:
    out = Spot(**{f: getattr(e, f) for f in ("token", "status", "kind", "label", "party_size", "offer_expires_at", "service_id", "session_id",
                                             "name", "email", "phone")},
               starts_at=e.starts_at, place=waitlist.place(session, e) if e.status == "waiting" else None, timezone=business.timezone)
    if e.kind == "class" and (svc := session.get(Service, e.service_id)):
        out.price_cents = svc.price_cents
        out.pay_now_cents = booking_pay.due_online(svc, e.party_size)
    elif e.kind == "tickets" and (sess := session.get(TicketSession, e.session_id)):
        parent = session.get(Tour if sess.kind == "tour" else Event, sess.parent_id)
        if parent is not None:
            out.ticket_types = [TicketType.model_validate(t) for t in parent.ticket_types]
            out.parent_kind, out.parent_id = sess.kind, parent.id
    return out


def _store(session: Session, host: str) -> Business:
    business, _ = business_for_host(session, host)
    require_module(session, business, "waitlist")
    return business


@router.post("/shop/waitlist", status_code=status.HTTP_201_CREATED, response_model=Spot)
def join(data: JoinIn, session: SessionDep, host: HostQuery, background: BackgroundTasks, email: MaybeCustomerEmail = None) -> Spot:
    """Joins the waitlist for a full class time or a sold-out event/tour date."""
    business = _store(session, host)
    customer = session.scalar(select(Customer).where(Customer.business_id == business.id, Customer.email == email)) if email else None
    if data.session_id is not None:
        sess = session.scalar(select(TicketSession).where(TicketSession.id == data.session_id, TicketSession.business_id == business.id))
        parent = session.get(Tour if sess.kind == "tour" else Event, sess.parent_id) if sess else None
        if sess is None or parent is None or not parent.active or sess.status != "scheduled" or getattr(parent, "booking_mode", "") == "live":
            raise HTTPException(status.HTTP_404_NOT_FOUND, "This date isn't available")
        require_module(session, business, "tours" if sess.kind == "tour" else "events")
        kind, service_id, starts_at, label = "tickets", None, sess.starts_at, parent.name
    else:
        svc = session.scalar(select(Service).where(Service.id == data.service_id, Service.business_id == business.id, Service.active))
        if svc is None or not is_group(svc):
            raise HTTPException(status.HTTP_404_NOT_FOUND, "Waitlists are for classes and groups")
        require_module(session, business, "bookings")
        assert data.start is not None
        if data.party_size > svc.capacity:
            raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, f"Up to {svc.capacity} people")
        kind, service_id, starts_at, label = "class", svc.id, data.start, svc.name
    entry = waitlist.join(session, business, kind=kind, service_id=service_id, session_id=data.session_id, starts_at=starts_at, label=label,
                          party_size=data.party_size, name=data.name, email=str(data.email), phone=data.phone, customer_id=customer.id if customer else None)
    out = _spot(session, business, entry)
    background.add_task(emails.deliver, emails.waitlist_joined(business.name, waitlist.offer_url(session, business, entry), entry.label,
                                                               entry.starts_at, entry.party_size, out.place or 1, entry.email, entry.name, business.timezone))
    return out


@router.get("/shop/waitlist/{token}", response_model=Spot)
def spot(token: str, session: SessionDep, host: HostQuery) -> Spot:
    """A waitlist spot, for whoever has its private link."""
    business, _ = business_for_host(session, host)
    return _spot(session, business, waitlist.find(session, business.id, token))


@router.post("/shop/waitlist/{token}/leave", response_model=Spot)
def leave(token: str, session: SessionDep, host: HostQuery, background: BackgroundTasks) -> Spot:
    """Leaves the waitlist (or turns down an offer: the spot goes to the next person)."""
    business, _ = business_for_host(session, host)
    entry = waitlist.find(session, business.id, token)
    if entry.status not in waitlist.OPEN:
        raise HTTPException(status.HTTP_409_CONFLICT, "You're no longer on this waitlist")
    was = entry.status
    entry.status = "left"
    session.commit()
    if was == "offered":
        waitlist.opened(session, business, entry.kind, entry.service_id, entry.starts_at, entry.session_id, background)
    return _spot(session, business, entry)


@router.post("/shop/waitlist/{token}/pay", response_model=payments.PaymentStart)
def start_claim_payment(token: str, data: ClaimIn, session: SessionDep, host: HostQuery) -> payments.PaymentStart:
    """For classes paid online: starts the card payment for the held spot (required=false: nothing to pay)."""
    business, _ = business_for_host(session, host)
    entry = waitlist.find(session, business.id, token)
    if entry.kind != "class":
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Not a class waitlist")
    waitlist.hold_for(session, business.id, token, "class", service_id=entry.service_id, starts_at=entry.starts_at, quantity=entry.party_size)
    svc = session.get(Service, entry.service_id)
    if svc is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "This class isn't offered anymore")
    due = booking_pay.due_online(svc, entry.party_size, with_pack=data.pack_id is not None)
    start = entry.starts_at.astimezone(ZoneInfo(business.timezone))
    return payments.start(session, business, due, entry.email, f"{business.name} · {svc.name}", booking_pay.KIND,
                          booking_pay.match(svc.id, start, entry.party_size, None))


@router.post("/shop/waitlist/{token}/book", status_code=status.HTTP_201_CREATED, response_model=BookingOut)
def claim_class(token: str, data: ClaimIn, session: SessionDep, host: HostQuery, background: BackgroundTasks, email: MaybeCustomerEmail = None) -> BookingOut:
    """Books the class spot being held for this person (paying online if the class is, or with a class pack)."""
    business, _ = business_for_host(session, host)
    entry = waitlist.find(session, business.id, token)
    if entry.kind != "class":
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Not a class waitlist")
    waitlist.hold_for(session, business.id, token, "class", service_id=entry.service_id, starts_at=entry.starts_at, quantity=entry.party_size)
    svc = session.get(Service, entry.service_id)
    if svc is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "This class isn't offered anymore")
    customer = session.scalar(select(Customer).where(Customer.business_id == business.id, Customer.email == email)) if email else None
    pack_entry = None
    if data.pack_id is not None:
        if customer is None:
            raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Please sign in to use your class pack")
        _, pack_entry = packs.use(session, business.id, customer.id, data.pack_id, "service", svc.id, entry.party_size, entry.label)
    due = booking_pay.due_online(svc, entry.party_size, with_pack=pack_entry is not None)
    card = booking_pay.check(session, business, svc, entry.starts_at.astimezone(ZoneInfo(business.timezone)), entry.party_size, None,
                             data.payment_intent_id, due)
    waitlist.claimed(entry, "booking")
    try:
        booking = book(session, business, svc, entry.starts_at, staff_id=None, party_size=entry.party_size, name=entry.name, email=entry.email,
                       phone=entry.phone, notes="From the waitlist", customer_id=(customer.id if customer else entry.customer_id), except_hold=entry.id)
    except HTTPException:
        if card is not None:
            payments.release(business, card.intent_id)
        raise
    entry.booked_ref = f"booking:{booking.id}"
    if pack_entry is not None:
        booking.pack_id, booking.pack_credits, pack_entry.ref = data.pack_id, entry.party_size, f"booking:{booking.id}"
    booking_pay.settle(session, business, booking, card, due)
    session.commit()
    out = booking_out(session, [booking], business.timezone, full_names=False)[0]
    background.add_task(emails.deliver, emails.booking_email(business.name, emails.store_url(session, business), out, "confirmed"))
    if team := emails.team_emails(session, business.id):
        background.add_task(emails.deliver, emails.new_booking_alert(business.name, out, team))
    return out


# ---------- Dashboard ----------

class EntryOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: uuid.UUID
    kind: str
    label: str
    starts_at: datetime
    service_id: uuid.UUID | None
    session_id: uuid.UUID | None
    name: str
    email: str
    phone: str | None
    party_size: int
    status: str
    offer_expires_at: datetime | None
    created_at: datetime


@router.get("/businesses/{business_id}/waitlist", response_model=list[EntryOut])
def team_list(business_id: uuid.UUID, user: CurrentUser, session: SessionDep) -> list[EntryOut]:
    """Everyone on a waitlist for something still ahead, in line order."""
    require_member(session, user, business_id)
    found = session.scalars(select(WaitlistEntry).where(WaitlistEntry.business_id == business_id, WaitlistEntry.starts_at > datetime.now(UTC))
                            .order_by(WaitlistEntry.starts_at, WaitlistEntry.created_at))
    return [EntryOut.model_validate(e) for e in found]


@router.delete("/businesses/{business_id}/waitlist/{entry_id}", status_code=status.HTTP_204_NO_CONTENT)
def remove(business_id: uuid.UUID, entry_id: uuid.UUID, user: CurrentUser, session: SessionDep, background: BackgroundTasks) -> None:
    """Takes someone off a waitlist (an offer they hold goes to the next person)."""
    require_member(session, user, business_id)
    entry = session.scalar(select(WaitlistEntry).where(WaitlistEntry.id == entry_id, WaitlistEntry.business_id == business_id))
    if entry is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Not found")
    was = entry.status
    if was in waitlist.OPEN:
        entry.status = "removed"
        session.commit()
    if was == "offered":
        business = session.get(Business, business_id)
        assert business is not None
        waitlist.opened(session, business, entry.kind, entry.service_id, entry.starts_at, entry.session_id, background)
