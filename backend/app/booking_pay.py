"""Paying for appointments and classes online. Each service is paid at the visit, with a deposit
online, or in full online. Bookings paid with class pack credits owe nothing more. Cancelling in
time (Hours & rules) refunds what was paid; a no-show keeps it (that's what deposits are for)."""

from fastapi import HTTPException, status
from sqlalchemy import select
from sqlalchemy.orm import Session

from app import payments
from app.models import Booking, Business, Service

KIND = "booking"


def due_online(service: Service, party_size: int, with_pack: bool = False, total: int | None = None) -> int:
    """What the customer pays when booking (`total`: the price after a discount code)."""
    if with_pack or service.pay_mode == "visit":
        return 0
    full = service.price_cents * party_size if total is None else total
    return full if service.pay_mode == "full" else min(service.deposit_cents * party_size, full)


def match(service_id: object, start: object, party_size: int, staff_id: object) -> str:
    return payments.match_key({"service": str(service_id), "start": str(start), "party": party_size, "staff": str(staff_id or "")})


def check(session: Session, business: Business, service: Service, start: object, party_size: int, staff_id: object,
          intent_id: str | None, due: int) -> payments.Card | None:
    """Before booking: the card payment must be for exactly this. None when nothing's due (or test mode)."""
    if not due:
        return None
    card = payments.verify(business, intent_id, due, KIND, match(service.id, start, party_size, staff_id))
    if card and session.scalar(select(Booking.id).where(Booking.business_id == business.id, Booking.payment_ref == card.intent_id)):
        raise HTTPException(status.HTTP_409_CONFLICT, payments.ALREADY_USED)
    return card


def settle(session: Session, business: Business, booking: Booking, card: payments.Card | None, due: int) -> None:
    """Right after booking: charges what's due. If the card fails, the booking is cancelled again
    (freeing the time) and the customer sees why."""
    if not due:
        return
    booking_id = booking.id
    try:
        booking.card_label = payments.capture(session, card, due)
    except HTTPException:
        dead = session.get(Booking, booking_id)
        if dead is not None:
            dead.status = "cancelled"
            session.commit()
        raise
    booking.paid_cents = due
    booking.payment_ref = card.intent_id if card else payments.charge(business_id=business.id, amount_cents=due, email=booking.email)


def refund(business: Business, booking: Booking) -> int:
    """Refunds what's left of an online payment (once). Returns the cents refunded."""
    left = booking.paid_cents - booking.refunded_cents
    if left <= 0:
        return 0
    try:
        payments.refund(business, booking.payment_ref, left, key=f"booking-{booking.id}-refund")
    except HTTPException:
        raise
    booking.refunded_cents += left
    return left
