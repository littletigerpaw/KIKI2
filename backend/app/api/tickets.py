"""Ticketed sessions from the dashboard (shared by tours and events): orders, passenger or
guest lists, check-in at the door, and cancelling a session or a single order."""

import uuid
from zoneinfo import ZoneInfo
from datetime import UTC, datetime
from typing import Annotated

from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException, status
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.orm import Session

from app import emails, stripe_pay, ticket_payments, waitlist, waivers
from app.auth import CurrentUser, require_member
from app.db import get_session
from app.models import Business, Event, Ticket, TicketOrder, TicketSession, Tour, WaiverLink
from app.live import cancel_live
from app.ticketing import overdue_requests

router = APIRouter(prefix="/businesses/{business_id}", tags=["tickets"])
SessionDep = Annotated[Session, Depends(get_session)]


class TicketOut(BaseModel):
    id: uuid.UUID
    type_name: str
    code: str
    checked_in_at: datetime | None
    guests: int = 1  # a VIP table or package: how many people this one code admits
    min_spend_cents: int | None = None  # a table's minimum spend on the night (its deposit counts toward it)


def _types(session: Session, kind: str, parent_id: uuid.UUID) -> dict[str, dict]:
    """Ticket type name -> its guests and minimum spend (for VIP tables)."""
    parent = session.get(Tour if kind == "tour" else Event, parent_id)
    out = {}
    for t in (parent.ticket_types if parent else []):
        t = t if isinstance(t, dict) else t.model_dump()
        out[t["name"]] = {"guests": t.get("guests") or 1, "min_spend_cents": t.get("min_spend_cents")}
    return out


def _ticket(t: Ticket, types: dict[str, dict]) -> TicketOut:
    extra = types.get(t.type_name, {})
    return TicketOut(id=t.id, type_name=t.type_name, code=t.code, checked_in_at=t.checked_in_at,
                     guests=extra.get("guests", 1), min_spend_cents=extra.get("min_spend_cents"))


class OrderOut(BaseModel):
    id: uuid.UUID
    number: int
    kind: str
    parent_id: uuid.UUID
    parent_name: str
    session_id: uuid.UUID
    starts_at: datetime
    name: str
    email: str
    phone: str | None
    notes: str | None
    lines: list[dict]
    quantity: int
    total_cents: int
    status: str  # requested | confirmed | declined | cancelled
    payment_status: str = "test"  # test | authorized | captured | canceled | refunded
    waivers_needed: int | None = None  # on passenger/guest lists, when forms are required
    waivers_signed: int | None = None
    gift_cents: int = 0  # paid with a gift card
    pack_credits: int = 0  # paid with class pack credits
    tax_cents: int = 0
    discount_code: str | None = None
    discount_cents: int = 0
    confirm_by: datetime | None = None
    supplier_confirmation: str | None = None
    decline_reason: str | None = None
    created_at: datetime
    tickets: list[TicketOut]


def orders_out(session: Session, orders: list[TicketOrder], only_session: uuid.UUID | None = None) -> list[OrderOut]:
    """`only_session`: just the tickets for that session (a course booking has one per class)."""
    tickets: dict[uuid.UUID, list[TicketOut]] = {o.id: [] for o in orders}
    by_order = {o.id: o for o in orders}
    types: dict[uuid.UUID, dict] = {}
    if orders:
        q = select(Ticket).where(Ticket.order_id.in_(tickets))
        if only_session is not None:
            q = q.where(Ticket.session_id == only_session)
        for t in session.scalars(q.order_by(Ticket.type_name, Ticket.code)):
            o = by_order[t.order_id]
            if o.parent_id not in types:
                types[o.parent_id] = _types(session, o.kind, o.parent_id)
            tickets[t.order_id].append(_ticket(t, types[o.parent_id]))
    return [
        OrderOut(**{f: getattr(o, f) for f in OrderOut.model_fields if f not in ("tickets", "waivers_needed", "waivers_signed")}, tickets=tickets[o.id])
        for o in orders
    ]


def _business(session: Session, business_id: uuid.UUID) -> Business:
    business = session.get(Business, business_id)
    if business is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Business not found")
    return business


def cancel_orders(session: Session, business: Business, orders: list[TicketOrder], background: BackgroundTasks, reason: str) -> None:
    """Cancels bookings: refunds what was charged, releases what was held, emails each customer."""
    url = emails.store_url(session, business)
    for o in orders:
        if o.status in ("cancelled", "declined"):
            continue
        try:
            ticket_payments.cancelled(business, o)
        except stripe_pay.PaymentError as e:
            session.commit()
            raise HTTPException(status.HTTP_502_BAD_GATEWAY, f"Couldn't refund booking #{o.number} ({e}). Nothing else was changed; please try again.") from None
        ticket_payments.gift_back(session, o, "cancelled")
        o.status = "cancelled"
        background.add_task(emails.deliver, emails.tickets_cancelled(business.name, url, orders_out(session, [o])[0], reason))
    session.commit()
    for sid, starts_at in {(o.session_id, o.starts_at) for o in orders}:  # seats opened: offer them to the waitlist
        waitlist.opened(session, business, "tickets", None, starts_at, sid, background)


@router.get("/sessions/{session_id}/manifest", response_model=list[OrderOut])
def manifest(business_id: uuid.UUID, session_id: uuid.UUID, user: CurrentUser, session: SessionDep) -> list[OrderOut]:
    """Everyone booked on a session (a tour's passenger list or an event's guest list)."""
    require_member(session, user, business_id)
    # Bookings for this session, or (term courses) with a ticket for it.
    in_session = select(Ticket.order_id).where(Ticket.business_id == business_id, Ticket.session_id == session_id)
    orders = list(
        session.scalars(
            select(TicketOrder).where(TicketOrder.business_id == business_id,
                                      (TicketOrder.session_id == session_id) | TicketOrder.id.in_(in_session)).order_by(TicketOrder.name)
        )
    )
    out = orders_out(session, orders, only_session=session_id)
    links = {lk.source_id: lk for lk in session.scalars(select(WaiverLink).where(
        WaiverLink.business_id == business_id, WaiverLink.source_kind == "tickets", WaiverLink.source_id.in_([o.id for o in orders])))} if orders else {}
    for item in out:
        if link := links.get(item.id):
            item.waivers_needed, item.waivers_signed = link.needed, waivers.signed_count(session, link)
    return out


class CheckIn(BaseModel):
    code: str = Field(min_length=4, max_length=12)
    session_id: uuid.UUID | None = Field(default=None, description="Only accept tickets for this session")
    undo: bool = False


class CheckInResult(BaseModel):
    ticket: TicketOut
    order_number: int
    name: str
    parent_name: str
    starts_at: datetime
    already: bool  # was already checked in
    waivers_missing: int = 0  # people on this booking who haven't signed the required forms


@router.post("/tickets/check-in", response_model=CheckInResult)
def check_in(business_id: uuid.UUID, data: CheckIn, user: CurrentUser, session: SessionDep) -> CheckInResult:
    """Checks a ticket in by its code (typed or scanned). Anyone on the team can do this."""
    require_member(session, user, business_id)
    code = data.code.strip().upper().replace("-", "").replace(" ", "")
    ticket = session.scalar(select(Ticket).where(Ticket.business_id == business_id, Ticket.code == code).with_for_update())
    if ticket is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "No ticket with that code")
    order = session.get(TicketOrder, ticket.order_id)
    assert order is not None
    if order.status == "requested":
        raise HTTPException(status.HTTP_409_CONFLICT, "This booking is still waiting for confirmation")
    if order.status != "confirmed":
        raise HTTPException(status.HTTP_409_CONFLICT, "This ticket was cancelled")
    if data.session_id and ticket.session_id != data.session_id:
        raise HTTPException(status.HTTP_409_CONFLICT, f"This ticket is for another date ({order.parent_name})")
    already = ticket.checked_in_at is not None
    ticket.checked_in_at = None if data.undo else (ticket.checked_in_at or datetime.now(UTC))
    session.commit()
    link = waivers.link_for(session, business_id, "tickets", order.id)
    missing = max(link.needed - waivers.signed_count(session, link), 0) if link else 0
    return CheckInResult(
        waivers_missing=missing,
        ticket=_ticket(ticket, _types(session, order.kind, order.parent_id)),
        order_number=order.number, name=order.name, parent_name=order.parent_name, starts_at=order.starts_at, already=already and not data.undo,
    )


@router.post("/ticket-orders/{order_id}/cancel", response_model=OrderOut)
def cancel_order(business_id: uuid.UUID, order_id: uuid.UUID, user: CurrentUser, session: SessionDep, background: BackgroundTasks) -> OrderOut:
    """Cancels one booking (its seats go back on sale). The customer is emailed."""
    require_member(session, user, business_id)
    business = _business(session, business_id)
    order = session.scalar(select(TicketOrder).where(TicketOrder.id == order_id, TicketOrder.business_id == business_id))
    if order is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Booking not found")
    if order.kind == "tour" and order.status == "confirmed":
        cancel_live(session.get(Tour, order.parent_id), order)
    cancel_orders(session, business, [order], background, "cancelled by the business")
    return orders_out(session, [order])[0]


@router.post("/sessions/{session_id}/cancel", status_code=status.HTTP_204_NO_CONTENT)
def cancel_session(business_id: uuid.UUID, session_id: uuid.UUID, user: CurrentUser, session: SessionDep, background: BackgroundTasks) -> None:
    """Cancels a date (bad weather, sold out venue...). Everyone booked is cancelled and emailed."""
    require_member(session, user, business_id, minimum_role="admin")
    business = _business(session, business_id)
    sess = session.scalar(select(TicketSession).where(TicketSession.id == session_id, TicketSession.business_id == business_id))
    if sess is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Date not found")
    sess.status = "cancelled"
    if sess.term_id is not None:
        # One class of a term course: the enrolments stay; everyone with a ticket for it is told.
        holders = list(session.scalars(select(TicketOrder).join(Ticket, Ticket.order_id == TicketOrder.id).where(
            Ticket.session_id == sess.id, TicketOrder.status == "confirmed").distinct()))
        session.commit()
        when = sess.starts_at.astimezone(ZoneInfo(business.timezone)).strftime("%A, %B %-d at %-I:%M %p")
        for o in holders:
            background.add_task(emails.deliver, emails.class_off(business.name, o.email, o.name, o.parent_name, when))
        return
    orders = list(session.scalars(select(TicketOrder).where(TicketOrder.session_id == sess.id, TicketOrder.status.in_(["requested", "confirmed"]))))
    cancel_orders(session, business, orders, background, "this date was cancelled")


# ---------- Booking requests (partner tours booked "on request") ----------

def send_decisions(session: Session, business: Business, orders: list[TicketOrder], background: BackgroundTasks) -> None:
    url = emails.store_url(session, business)
    for o in orders:
        out = orders_out(session, [o])[0]
        if o.status == "confirmed":
            background.add_task(emails.deliver, emails.tickets_confirmed(business.name, url, out, o.access_key, business.timezone))
        elif o.status == "declined":
            background.add_task(emails.deliver, emails.tickets_declined(business.name, url, out))


def expire(session: Session, business: Business, background: BackgroundTasks) -> None:
    """Declines requests nobody confirmed in time and releases their card holds."""
    overdue = overdue_requests(session, business.id)
    for order in overdue:
        ticket_payments.decided(business, order)
        ticket_payments.gift_back(session, order, "not confirmed in time")
    if overdue:
        session.commit()
    send_decisions(session, business, overdue, background)


class RequestOut(OrderOut):
    operator_name: str | None
    supplier: str | None
    supplier_ref: str | None  # where the team books it with the operator


@router.get("/booking-requests", response_model=list[RequestOut])
def booking_requests(business_id: uuid.UUID, user: CurrentUser, session: SessionDep, background: BackgroundTasks) -> list[RequestOut]:
    """Requests waiting for the team to confirm with the operator, soonest deadline first."""
    require_member(session, user, business_id)
    business = _business(session, business_id)
    expire(session, business, background)
    found = list(
        session.scalars(
            select(TicketOrder).where(TicketOrder.business_id == business_id, TicketOrder.status == "requested").order_by(TicketOrder.confirm_by)
        )
    )
    tours = {t.id: t for t in session.scalars(select(Tour).where(Tour.id.in_({o.parent_id for o in found})))} if found else {}
    out = []
    for order, base in zip(found, orders_out(session, found), strict=True):
        tour = tours.get(order.parent_id)
        out.append(RequestOut(**base.model_dump(), operator_name=tour.operator_name if tour else None,
                              supplier=tour.supplier if tour else None, supplier_ref=tour.supplier_ref if tour else None))
    return out


class Decision(BaseModel):
    supplier_confirmation: str | None = Field(default=None, max_length=100, description="The operator's confirmation number")
    reason: str | None = Field(default=None, max_length=300)


def _requested(session: Session, business_id: uuid.UUID, order_id: uuid.UUID) -> TicketOrder:
    order = session.scalar(select(TicketOrder).where(TicketOrder.id == order_id, TicketOrder.business_id == business_id).with_for_update())
    if order is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Booking not found")
    if order.status != "requested":
        raise HTTPException(status.HTTP_409_CONFLICT, f"This booking is already {order.status}")
    return order


@router.post("/ticket-orders/{order_id}/confirm", response_model=OrderOut)
def confirm_request(
    business_id: uuid.UUID, order_id: uuid.UUID, data: Decision, user: CurrentUser, session: SessionDep, background: BackgroundTasks
) -> OrderOut:
    """The operator confirmed it: the customer gets their tickets (and the operator's confirmation #)."""
    require_member(session, user, business_id)
    business = _business(session, business_id)
    expire(session, business, background)
    order = _requested(session, business_id, order_id)
    order.status, order.decided_at = "confirmed", datetime.now(UTC)
    order.supplier_confirmation = (data.supplier_confirmation or "").strip() or None
    try:
        ticket_payments.decided(business, order)  # charges the hold
    except stripe_pay.PaymentError as e:
        session.rollback()
        raise HTTPException(status.HTTP_402_PAYMENT_REQUIRED, f"The customer's card couldn't be charged ({e}). The request is still open.") from None
    session.commit()
    send_decisions(session, business, [order], background)
    return orders_out(session, [order])[0]


@router.post("/ticket-orders/{order_id}/decline", response_model=OrderOut)
def decline_request(
    business_id: uuid.UUID, order_id: uuid.UUID, data: Decision, user: CurrentUser, session: SessionDep, background: BackgroundTasks
) -> OrderOut:
    """Not available with the operator: the request is declined and the customer isn't charged."""
    require_member(session, user, business_id)
    business = _business(session, business_id)
    order = _requested(session, business_id, order_id)
    order.status, order.decided_at = "declined", datetime.now(UTC)
    order.decline_reason = (data.reason or "").strip() or "Not available on that date"
    ticket_payments.decided(business, order)  # releases the hold
    ticket_payments.gift_back(session, order, "declined")
    session.commit()
    send_decisions(session, business, [order], background)
    return orders_out(session, [order])[0]
