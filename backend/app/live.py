"""Live partner tours: times and seats come from the operator's booking system, and bookings
are made in it at checkout, so seats are never guessed or held.

- Viewing a tour asks the operator for its departures (cached for at most 30 seconds).
- Booking re-checks that departure with the operator, then books it there. If the seats just
  went, the customer is told and nothing is kept. If the operator's system is down, the
  customer is asked to try again shortly (never left waiting), unless the agency chose to take
  requests during outages for that tour.
- Each live departure gets a stable id, and is saved locally the first time someone books it
  (so passenger lists and check-in work like any other tour).
"""

import time as clock
import uuid
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta

from fastapi import HTTPException, status
from sqlalchemy import select, text
from sqlalchemy.orm import Session

from app.models import Business, TicketOrder, TicketSession, Tour
from app.suppliers import PLATFORMS, Contact, LiveSlot, Passenger, SoldOut, SupplierDown, adapter
from app.ticketing import Parent, TicketCheckout, TicketType, buy

CACHE_SECONDS = 30  # the booking calendar refreshes about this often
WINDOW_DAYS = 60
NAMESPACE = uuid.UUID("7d5e2a40-1f2b-4f7e-9a51-6c3b8d0e2f11")
_cache: dict[uuid.UUID, tuple[float, list[LiveSlot]]] = {}


@dataclass
class LiveView:
    status: str  # ok | down
    slots: list[LiveSlot]


def departure_id(tour_id: uuid.UUID, slot_ref: str) -> uuid.UUID:
    return uuid.uuid5(NAMESPACE, f"{tour_id}:{slot_ref}")


def platform_name(supplier: str | None) -> str:
    return PLATFORMS.get(supplier or "", ("the operator", ""))[0]


def fetch(business: Business, tour: Tour, fresh: bool = False) -> LiveView:
    """The tour's live departures from the operator (a minute's cache unless `fresh`)."""
    supplier = adapter(tour.supplier)
    if supplier is None or not tour.supplier_ref:
        return LiveView("down", [])
    hit = _cache.get(tour.id)
    if not fresh and hit and hit[0] > clock.monotonic():
        return LiveView("ok", hit[1])
    today = datetime.now(UTC).date()
    try:
        slots = supplier.availability(tour.supplier_ref, today, today + timedelta(days=WINDOW_DAYS), business.timezone)
    except SupplierDown:
        _cache.pop(tour.id, None)
        return LiveView("down", [])
    _cache[tour.id] = (clock.monotonic() + CACHE_SECONDS, slots)
    return LiveView("ok", slots)


def forget(tour_id: uuid.UUID) -> None:
    _cache.pop(tour_id, None)


def _session_for(session: Session, business: Business, tour: Tour, slot: LiveSlot) -> TicketSession:
    """The local record of a live departure, created the first time it's booked."""
    sid = departure_id(tour.id, slot.ref)
    session.execute(text("SELECT pg_advisory_xact_lock(hashtextextended(:key, 0))"), {"key": f"live:{sid}"})
    found = session.get(TicketSession, sid)
    if found is None:
        found = TicketSession(
            id=sid, business_id=business.id, kind="tour", parent_id=tour.id, starts_at=slot.starts_at, ends_at=slot.ends_at,
            capacity=100_000,  # the operator decides what's available
            note=f"Live from {platform_name(tour.supplier)} · {slot.ref}",
        )
        session.add(found)
        session.flush()
    return found


def check_live(business: Business, tour: Tour, data: TicketCheckout) -> None:
    """Before taking payment: is that live departure still open with enough seats?"""
    if adapter(tour.supplier) is None:
        return
    view = fetch(business, tour, fresh=True)
    if view.status == "down":
        if tour.fallback_to_request:
            return
        raise HTTPException(status.HTTP_503_SERVICE_UNAVAILABLE, f"We can't reach {tour.operator_name}'s booking system right now. Please try again in a few minutes.")
    slot = next((s for s in view.slots if departure_id(tour.id, s.ref) == data.session_id), None)
    wanted = sum(line.quantity for line in data.lines)
    if slot is None or slot.seats_left == 0:
        raise HTTPException(status.HTTP_409_CONFLICT, "That time just sold out. Please pick another.")
    if wanted > slot.seats_left:
        raise HTTPException(status.HTTP_409_CONFLICT, f"Only {slot.seats_left} {'spot' if slot.seats_left == 1 else 'spots'} left at that time")


def buy_live(
    session: Session, business: Business, tour: Tour, data: TicketCheckout, customer_id: uuid.UUID | None, card_paid: bool = False
) -> TicketOrder:
    parent = Parent("tour", tour.id, tour.name, [TicketType.model_validate(t) for t in tour.ticket_types], tour.max_per_order)
    supplier = adapter(tour.supplier)
    view = fetch(business, tour, fresh=True) if supplier else LiveView("down", [])

    unreachable = f"We can't reach {tour.operator_name}'s booking system right now. Please try again in a few minutes."
    if view.status == "down":
        # Only if the agency chose it: take a request on a departure we already know.
        known = session.get(TicketSession, data.session_id)
        if not tour.fallback_to_request or known is None or known.parent_id != tour.id:
            raise HTTPException(status.HTTP_503_SERVICE_UNAVAILABLE, unreachable)
        parent.booking_mode, parent.confirm_hours = "request", tour.confirm_hours
        return buy(session, business.id, parent, data, customer_id, card_paid=card_paid)

    slot = next((s for s in view.slots if departure_id(tour.id, s.ref) == data.session_id), None)
    if slot is None or slot.seats_left == 0:
        raise HTTPException(status.HTTP_409_CONFLICT, "That time just sold out. Please pick another.")
    wanted = sum(line.quantity for line in data.lines)
    if wanted > slot.seats_left:
        raise HTTPException(status.HTTP_409_CONFLICT, f"Only {slot.seats_left} {'spot' if slot.seats_left == 1 else 'spots'} left at that time")
    _session_for(session, business, tour, slot)
    order = buy(session, business.id, parent, data, customer_id, card_paid=card_paid)  # issues our tickets

    assert supplier is not None
    try:
        confirmation = supplier.book(
            tour.supplier_ref or "", slot.ref,
            [Passenger(type=line.type, quantity=line.quantity) for line in data.lines],
            Contact(name=order.name, email=order.email, phone=order.phone, notes=order.notes),
            our_ref=f"KIKI-{order.number}",
        )
    except SoldOut:
        order.status, order.decided_at, order.decline_reason = "declined", datetime.now(UTC), "Sold out at the operator"
        session.commit()
        forget(tour.id)
        raise HTTPException(status.HTTP_409_CONFLICT, "That time just sold out. You haven't been charged. Please pick another.") from None
    except SupplierDown:
        if tour.fallback_to_request:
            # It may or may not have gone through: the team checks with the operator and confirms.
            order.status, order.confirm_by = "requested", datetime.now(UTC) + timedelta(hours=tour.confirm_hours)
            session.commit()
            return order
        order.status, order.decided_at, order.decline_reason = "declined", datetime.now(UTC), "The operator's system didn't answer"
        session.commit()
        raise HTTPException(status.HTTP_503_SERVICE_UNAVAILABLE, f"{unreachable} You haven't been charged.") from None
    order.supplier_confirmation = confirmation.reference
    session.commit()
    forget(tour.id)
    return order


def cancel_live(tour: Tour | None, order: TicketOrder) -> None:
    """Cancels a live booking in the operator's system (raises 503 if it can't be reached)."""
    if tour is None or tour.booking_mode != "live" or not order.supplier_confirmation:
        return
    supplier = adapter(tour.supplier)
    if supplier is None:
        return
    try:
        supplier.cancel(tour.supplier_ref or "", order.supplier_confirmation)
    except SupplierDown:
        raise HTTPException(status.HTTP_503_SERVICE_UNAVAILABLE, f"We can't reach {tour.operator_name}'s booking system to cancel. Please try again shortly.") from None
    forget(tour.id)


def known_sessions(session: Session, tour: Tour) -> list[TicketSession]:
    """Upcoming departures already saved locally (booked live ones, or ones the team added)."""
    return list(
        session.scalars(
            select(TicketSession).where(
                TicketSession.parent_id == tour.id, TicketSession.status == "scheduled", TicketSession.starts_at > datetime.now(UTC)
            ).order_by(TicketSession.starts_at)
        )
    )
