"""A customer's own account at one store: everything coming up for them, across modules, for the
"Next up" card on their account page."""

from datetime import UTC, datetime, timedelta
from typing import Annotated
from urllib.parse import quote
from zoneinfo import ZoneInfo

from fastapi import APIRouter, Depends, Query
from pydantic import BaseModel
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.auth import CustomerEmail
from app.db import get_session
from app.hosts import business_for_host
from app.models import Booking, Customer, FoodOrder, Pack, Rental, TicketOrder

router = APIRouter(prefix="/shop", tags=["customer account (store)"])
SessionDep = Annotated[Session, Depends(get_session)]
HostQuery = Annotated[str, Query(max_length=253)]


class Upcoming(BaseModel):
    at: datetime
    kind: str  # booking | ticket | rental | food
    title: str
    detail: str
    path: str  # store page for it, e.g. /ticket/<id>?key=...
    status: str


class AccountSummary(BaseModel):
    timezone: str
    upcoming: list[Upcoming]
    pack_credits: int  # usable class pack credits across their packs


@router.get("/upcoming", response_model=AccountSummary)
def upcoming(email: CustomerEmail, session: SessionDep, host: HostQuery) -> AccountSummary:
    """The signed-in customer's bookings, tickets, rentals and food orders still to come, soonest first."""
    business, _ = business_for_host(session, host)
    customer = session.scalar(select(Customer).where(Customer.business_id == business.id, Customer.email == email))
    tz = ZoneInfo(business.timezone)
    if customer is None:
        return AccountSummary(timezone=business.timezone, upcoming=[], pack_credits=0)
    now = datetime.now(UTC)
    out: list[Upcoming] = []
    for b in session.scalars(select(Booking).where(Booking.business_id == business.id, Booking.customer_id == customer.id,
                                                   Booking.status == "confirmed", Booking.ends_at > now)):
        out.append(Upcoming(at=b.starts_at, kind="booking", title=b.service_name, path="/account#bookings", status=b.status,
                            detail=f"{b.party_size} people" if b.party_size > 1 else "Booked"))
    for t in session.scalars(select(TicketOrder).where(TicketOrder.business_id == business.id, TicketOrder.customer_id == customer.id,
                                                       TicketOrder.status.in_(("confirmed", "requested")), TicketOrder.starts_at > now - timedelta(hours=6))):
        out.append(Upcoming(at=t.starts_at, kind="ticket", title=t.parent_name, path=f"/ticket/{t.id}?key={quote(t.access_key)}", status=t.status,
                            detail=f"{t.quantity} {'ticket' if t.quantity == 1 else 'tickets'}{' · waiting for confirmation' if t.status == 'requested' else ''}"))
    for r in session.scalars(select(Rental).where(Rental.business_id == business.id, Rental.customer_id == customer.id,
                                                  Rental.status.in_(("confirmed", "out")), Rental.ends_at > now)):
        out.append(Upcoming(at=r.starts_at if r.status == "confirmed" else r.ends_at, kind="rental", path=f"/rental/{r.id}?key={quote(r.access_key)}",
                            title=r.item_name, status=r.status,
                            detail=f"Return by {r.ends_at.astimezone(tz):%a %b %-d, %-I:%M %p}" if r.status == "out" else f"#{r.number} · pickup"))
    for f in session.scalars(select(FoodOrder).where(FoodOrder.business_id == business.id, FoodOrder.customer_id == customer.id,
                                                     FoodOrder.status.in_(("new", "preparing", "ready", "out_for_delivery")))):
        out.append(Upcoming(at=f.scheduled_for or f.created_at, kind="food", title=f"Order #{f.number}", path=f"/order/{f.id}?key={quote(f.access_key)}",
                            status=f.status, detail={"new": "Received", "preparing": "Being made", "ready": "Ready for pickup",
                                                     "out_for_delivery": "On its way"}.get(f.status, f.status)))
    out.sort(key=lambda u: u.at)
    credits = sum(p.credits_left for p in session.scalars(select(Pack).where(Pack.business_id == business.id, Pack.customer_id == customer.id,
                                                                            Pack.status == "active", (Pack.expires_at.is_(None)) | (Pack.expires_at > now))))
    return AccountSummary(timezone=business.timezone, upcoming=out[:20], pack_credits=credits)
