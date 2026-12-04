"""Ticketed sessions from the dashboard (shared by tours and events): orders, passenger or
guest lists, check-in at the door, and cancelling a session or a single order."""

import uuid
from datetime import UTC, datetime
from typing import Annotated

from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException, status
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.orm import Session

from app import emails
from app.auth import CurrentUser, require_member
from app.db import get_session
from app.models import Business, Ticket, TicketOrder, TicketSession

router = APIRouter(prefix="/businesses/{business_id}", tags=["tickets"])
SessionDep = Annotated[Session, Depends(get_session)]


class TicketOut(BaseModel):
    id: uuid.UUID
    type_name: str
    code: str
    checked_in_at: datetime | None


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
    status: str
    created_at: datetime
    tickets: list[TicketOut]


def orders_out(session: Session, orders: list[TicketOrder]) -> list[OrderOut]:
    tickets: dict[uuid.UUID, list[TicketOut]] = {o.id: [] for o in orders}
    if orders:
        for t in session.scalars(select(Ticket).where(Ticket.order_id.in_(tickets)).order_by(Ticket.type_name, Ticket.code)):
            tickets[t.order_id].append(TicketOut(id=t.id, type_name=t.type_name, code=t.code, checked_in_at=t.checked_in_at))
    return [
        OrderOut(**{f: getattr(o, f) for f in OrderOut.model_fields if f != "tickets"}, tickets=tickets[o.id]) for o in orders
    ]


def _business(session: Session, business_id: uuid.UUID) -> Business:
    business = session.get(Business, business_id)
    if business is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Business not found")
    return business


def cancel_orders(session: Session, business: Business, orders: list[TicketOrder], background: BackgroundTasks, reason: str) -> None:
    url = emails.store_url(session, business)
    for o in orders:
        if o.status == "cancelled":
            continue
        o.status = "cancelled"
        background.add_task(emails.deliver, emails.tickets_cancelled(business.name, url, orders_out(session, [o])[0], reason))
    session.commit()


@router.get("/sessions/{session_id}/manifest", response_model=list[OrderOut])
def manifest(business_id: uuid.UUID, session_id: uuid.UUID, user: CurrentUser, session: SessionDep) -> list[OrderOut]:
    """Everyone booked on a session (a tour's passenger list or an event's guest list)."""
    require_member(session, user, business_id)
    orders = list(
        session.scalars(
            select(TicketOrder).where(TicketOrder.business_id == business_id, TicketOrder.session_id == session_id).order_by(TicketOrder.name)
        )
    )
    return orders_out(session, orders)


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
    if order.status != "confirmed":
        raise HTTPException(status.HTTP_409_CONFLICT, "This ticket was cancelled")
    if data.session_id and ticket.session_id != data.session_id:
        raise HTTPException(status.HTTP_409_CONFLICT, f"This ticket is for another date ({order.parent_name})")
    already = ticket.checked_in_at is not None
    ticket.checked_in_at = None if data.undo else (ticket.checked_in_at or datetime.now(UTC))
    session.commit()
    return CheckInResult(
        ticket=TicketOut(id=ticket.id, type_name=ticket.type_name, code=ticket.code, checked_in_at=ticket.checked_in_at),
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
    orders = list(session.scalars(select(TicketOrder).where(TicketOrder.session_id == sess.id, TicketOrder.status == "confirmed")))
    cancel_orders(session, business, orders, background, "this date was cancelled")
