"""The ticket engine behind tours (and events): dated sessions, ticket types, buying tickets
without overselling, individual tickets with check-in codes, and cancelling.

Each ticket type has a price and, optionally, its own limit (e.g. VIP: 50) inside the
session's overall capacity. Buying takes a lock on the session, so the last seats can't be
sold twice. Prices always come from the tour or event, never from the buyer's browser.
"""

import secrets
from decimal import Decimal
import uuid
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta
from zoneinfo import ZoneInfo

from fastapi import HTTPException, status
from pydantic import BaseModel, EmailStr, Field, field_validator
from sqlalchemy import func, select, text
from sqlalchemy.orm import Session

from app import giftcards, packs, payments, pricing, tax, waitlist
from app import hours as module_hours
from app.models import Business, Sale, Ticket, TicketOrder, TicketSession

FIRST_NUMBER = 1001
CODE_LETTERS = "ABCDEFGHJKMNPQRSTUVWXYZ23456789"  # no 0/O or 1/I/L: easy to read out at the door


class TicketType(BaseModel):
    name: str = Field(min_length=1, max_length=60)
    price_cents: int = Field(ge=0, le=100_000_000)  # for a table: the deposit paid online
    capacity: int | None = Field(default=None, ge=1, le=100_000, description="Optional limit for this type")
    # A VIP table or package: one booking (one code at the door) for this many people, who take up
    # that many places of the date's capacity.
    guests: int | None = Field(default=None, ge=2, le=100)
    min_spend_cents: int | None = Field(default=None, ge=0, le=100_000_000)  # spent at the venue on the night (deposit counts)
    description: str | None = Field(default=None, max_length=200)  # "Booth by the DJ booth, includes 1 bottle"

    @property
    def places(self) -> int:
        return self.guests or 1


def check_types(types: list[TicketType]) -> list[TicketType]:
    if not types:
        raise ValueError("Add at least one ticket type, e.g. Adult")
    if len({t.name.lower() for t in types}) != len(types):
        raise ValueError("Two ticket types have the same name")
    return types


@dataclass
class Parent:
    """What's being ticketed: a tour or an event."""

    kind: str
    id: uuid.UUID
    name: str
    ticket_types: list[TicketType]
    max_per_order: int
    booking_mode: str = "instant"  # instant | request (the business confirms with the operator first)
    confirm_hours: int = 24
    course: bool = False  # a term course: booking the first class books the whole term


HOLDING = ("requested", "confirmed")  # orders that take up seats


class Line(BaseModel):
    type: str = Field(max_length=60)
    quantity: int = Field(ge=0, le=500)


class TicketCheckout(BaseModel):
    session_id: uuid.UUID
    tour_id: uuid.UUID | None = Field(default=None, description="For live tours: the departure is checked with the operator")
    payment_intent_id: str | None = Field(default=None, max_length=64, description="The card payment, once authorized")
    gift_code: str | None = Field(default=None, max_length=30)  # a gift card paying all or part of it
    discount_code: str | None = Field(default=None, max_length=40)  # a discount code that works on tickets
    pack_id: uuid.UUID | None = None  # the signed-in customer's class pack pays (one credit per ticket)
    waitlist_token: str | None = Field(default=None, max_length=60)  # booking seats held for this person from the waitlist
    sms_ok: bool = False  # agreed to text reminders
    lines: list[Line] = Field(min_length=1, max_length=20)
    name: str = Field(min_length=1, max_length=120)
    email: EmailStr
    phone: str | None = Field(default=None, max_length=40, pattern=r"^[0-9+()\-. ]{5,40}$")
    notes: str | None = Field(default=None, max_length=1000)

    @field_validator("lines")
    @classmethod
    def _merge(cls, v: list[Line]) -> list[Line]:
        merged: dict[str, int] = {}
        for line in v:
            merged[line.type] = merged.get(line.type, 0) + line.quantity
        return [Line(type=t, quantity=q) for t, q in merged.items() if q > 0]


def sold(session: Session, session_ids: list[uuid.UUID], except_hold: uuid.UUID | None = None) -> dict[uuid.UUID, dict[str, int]]:
    """Seats taken per session and type: tickets in confirmed or requested orders, plus seats held
    for waitlist offers (under "held", and in the total). Key "" = total."""
    out: dict[uuid.UUID, dict[str, int]] = {sid: {"": 0} for sid in session_ids}
    if not session_ids:
        return out
    for sid, held in waitlist.held_for_sessions(session, session_ids, except_hold).items():
        out[sid]["held"] = held
        out[sid][""] += held
    rows = session.execute(
        select(Ticket.session_id, Ticket.type_name, func.count())
        .join(TicketOrder, TicketOrder.id == Ticket.order_id)
        .where(Ticket.session_id.in_(session_ids), TicketOrder.status.in_(HOLDING))
        .group_by(Ticket.session_id, Ticket.type_name)
    )
    for sid, type_name, count in rows:
        out[sid][type_name] = count
        out[sid][""] += count
    return out


def seats_left(sess: TicketSession, types: list[TicketType], counts: dict[str, int]) -> tuple[int, dict[str, int]]:
    """(places left on the date, how many of each type can still be sold). A table for 6 takes 6 places."""
    weight = {t.name: t.places for t in types}
    used = counts.get("", 0) if not types else counts.get("held", 0) + sum(
        n * weight.get(name, 1) for name, n in counts.items() if name not in ("", "held"))
    total_left = max(sess.capacity - used, 0)
    per_type = {}
    for t in types:
        fits = total_left // t.places
        per_type[t.name] = min(fits, max(t.capacity - counts.get(t.name, 0), 0)) if t.capacity else fits
    return total_left, per_type


def _new_code(session: Session, business_id: uuid.UUID) -> str:
    while True:
        code = "".join(secrets.choice(CODE_LETTERS) for _ in range(8))
        if session.scalar(select(Ticket.id).where(Ticket.business_id == business_id, Ticket.code == code)) is None:
            return code


def price_of(parent: Parent, data: TicketCheckout, tax_percent: Decimal = Decimal(0), sale: Sale | None = None) -> tuple[int, int]:
    """(total in cents including sales tax, number of tickets), from the parent's own prices, after
    any discount code (taken off before tax)."""
    prices = {t.name: t for t in parent.ticket_types}
    if any(line.type not in prices for line in data.lines):
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, "Please choose your tickets again")
    quantity = sum(line.quantity for line in data.lines)
    if quantity == 0:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, "Choose at least one ticket")
    if quantity > parent.max_per_order:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, f"Up to {parent.max_per_order} tickets per booking")
    base = sum(line.quantity * prices[line.type].price_cents for line in data.lines)
    base -= pricing.code_off(base, sale)
    return base + tax.of(base, tax_percent), quantity


def buy(
    session: Session, business_id: uuid.UUID, parent: Parent, data: TicketCheckout, customer_id: uuid.UUID | None,
    card_paid: bool = False,
) -> TicketOrder:
    session.execute(text("SELECT pg_advisory_xact_lock(hashtextextended(:key, 0))"), {"key": f"session:{data.session_id}"})
    sess = session.scalar(
        select(TicketSession).where(
            TicketSession.id == data.session_id, TicketSession.business_id == business_id, TicketSession.parent_id == parent.id
        )
    )
    if sess is None or sess.status != "scheduled" or sess.starts_at <= datetime.now(UTC):
        raise HTTPException(status.HTTP_409_CONFLICT, "This date isn't available anymore. Please pick another.")
    business = session.get(Business, business_id)
    if business is not None and sess.starts_at <= datetime.now(UTC) + module_hours.sales_close(business, parent.kind):
        raise HTTPException(status.HTTP_409_CONFLICT, "Online sales for this date have closed. Please contact us.")

    prices = {t.name: t for t in parent.ticket_types}
    if any(line.type not in prices for line in data.lines):
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, "Please choose your tickets again")
    quantity = sum(line.quantity for line in data.lines)
    if quantity == 0:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, "Choose at least one ticket")
    if quantity > parent.max_per_order:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, f"Up to {parent.max_per_order} tickets per booking")

    hold = waitlist.hold_for(session, business_id, data.waitlist_token, "tickets", session_id=sess.id, quantity=quantity)
    term = _term(session, sess) if parent.course else [sess]
    if term[0].id != sess.id:
        raise HTTPException(status.HTTP_409_CONFLICT, "Enrol from the first class of the term")
    counted = sold(session, [s.id for s in term], except_hold=hold.id if hold else None)
    # Every class of the term needs room: the fullest one decides.
    lefts = [seats_left(s, parent.ticket_types, counted[s.id]) for s in term]
    total_left = min(x[0] for x in lefts)
    per_type = {t.name: min(x[1][t.name] for x in lefts) for t in parent.ticket_types}
    if total_left == 0:
        raise HTTPException(status.HTTP_409_CONFLICT, "That time just sold out. Please pick another.")
    people = sum(line.quantity * prices[line.type].places for line in data.lines)
    if people > total_left:
        raise HTTPException(status.HTTP_409_CONFLICT, f"Only {total_left} {'spot' if total_left == 1 else 'spots'} left on this date")
    for line in data.lines:
        if line.quantity > per_type[line.type]:
            left = per_type[line.type]
            raise HTTPException(status.HTTP_409_CONFLICT, f"Only {left} {line.type} {'ticket' if left == 1 else 'tickets'} left")

    lines = [{"type": line.type, "quantity": line.quantity, "unit_price_cents": prices[line.type].price_cents} for line in data.lines]
    base = sum(line["quantity"] * line["unit_price_cents"] for line in lines)
    sale = None if data.pack_id else pricing.find_code(session, business_id, data.discount_code, "tickets")
    discount = pricing.code_off(base, sale)
    base -= discount
    tax_cents = tax.of(base, tax.rate(session.get(Business, business_id), "tickets"))
    total = base + tax_cents
    pack_entry = None
    if data.pack_id is not None:  # covered by class pack credits: nothing to pay
        when = sess.starts_at.astimezone(ZoneInfo(session.get(Business, business_id).timezone)).strftime('%a %b %-d, %-I:%M %p')
        _, pack_entry = packs.use(session, business_id, customer_id, data.pack_id, parent.kind, parent.id, quantity, f"{parent.name}, {when}")
        total = tax_cents = 0
    gift_card, gift, gift_entry = giftcards.redeem(session, business_id, None if pack_entry else data.gift_code, total)
    due = total - gift
    # With a card payment the money moves when the booking is settled; otherwise (local) test mode.
    payment_ref = None if card_paid or not due else payments.charge(business_id=business_id, amount_cents=due, email=str(data.email))
    number = (session.scalar(select(func.max(TicketOrder.number)).where(TicketOrder.business_id == business_id)) or FIRST_NUMBER - 1) + 1
    if gift_entry is not None:
        gift_entry.ref = f"Booking #{number}"
    now = datetime.now(UTC)
    requested = parent.booking_mode == "request"
    # A request must be answered in time, and always before the tour starts.
    confirm_by = min(now + timedelta(hours=parent.confirm_hours), sess.starts_at - timedelta(minutes=30)) if requested else None
    if requested and confirm_by is not None and confirm_by <= now:
        raise HTTPException(status.HTTP_409_CONFLICT, "This date is too soon to request. Please pick a later one.")
    order = TicketOrder(
        business_id=business_id, number=number, access_key=secrets.token_urlsafe(18), kind=parent.kind, parent_id=parent.id,
        parent_name=parent.name, session_id=sess.id, starts_at=sess.starts_at, customer_id=customer_id, name=data.name.strip(),
        email=str(data.email).lower(), phone=data.phone, notes=data.notes, lines=lines, quantity=quantity, total_cents=total,
        status="requested" if requested else "confirmed", payment_ref=payment_ref, confirm_by=confirm_by,
        gift_card_id=gift_card.id if gift_card else None, gift_cents=gift, tax_cents=tax_cents, sms_ok=data.sms_ok and bool(data.phone),
        discount_code=sale.code if sale and discount else None, discount_cents=discount,
        pack_id=data.pack_id if pack_entry else None, pack_credits=quantity if pack_entry else 0,
    )
    session.add(order)
    session.flush()
    if hold is not None:
        waitlist.claimed(hold, f"tickets:{order.id}")
    if pack_entry is not None:
        pack_entry.ref = f"tickets:{order.id}"
    for line in data.lines:
        for _ in range(line.quantity):
            for s in term:  # courses: a ticket for every class (attendance is taken per class)
                session.add(Ticket(business_id=business_id, order_id=order.id, session_id=s.id, type_name=line.type, code=_new_code(session, business_id)))
                session.flush()
    session.commit()
    return order


def _term(session: Session, sess: TicketSession) -> list[TicketSession]:
    """A course's classes in this term, in order (just this one when it has no term)."""
    if sess.term_id is None:
        return [sess]
    return list(session.scalars(select(TicketSession).where(TicketSession.term_id == sess.term_id, TicketSession.status == "scheduled")
                                .order_by(TicketSession.starts_at)))


def can_customer_cancel(order: TicketOrder, cancel_hours: int, now: datetime | None = None) -> bool:
    """Requests can be withdrawn any time before the start; confirmed bookings up to the cutoff."""
    now = now or datetime.now(UTC)
    if order.status == "requested":
        return order.starts_at > now
    if cancel_hours < 0:  # "no refunds" events
        return False
    return order.status == "confirmed" and order.starts_at - timedelta(hours=cancel_hours) > now


def overdue_requests(session: Session, business_id: uuid.UUID) -> list[TicketOrder]:
    """Requests nobody confirmed in time: they're declined (the customer isn't charged)."""
    now = datetime.now(UTC)
    found = list(
        session.scalars(
            select(TicketOrder).where(
                TicketOrder.business_id == business_id, TicketOrder.status == "requested", TicketOrder.confirm_by <= now
            ).with_for_update()
        )
    )
    for order in found:
        order.status, order.decided_at = "declined", now
        order.decline_reason = "We couldn't confirm it with the operator in time"
    if found:
        session.commit()
    return found
