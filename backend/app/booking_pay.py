"""Paying for appointments and classes online. Each service is paid at the visit, with a deposit
online, or in full online. Bookings paid with class pack credits owe nothing more. Cancelling in
time (Hours & rules) refunds what was paid; a no-show keeps it (that's what deposits are for)."""

from fastapi import HTTPException

from app import payments
from app.models import Booking, Business, Service

KIND = "booking"


def due_online(service: Service, party_size: int, with_pack: bool = False) -> int:
    """What the customer pays when booking."""
    if with_pack or service.pay_mode == "visit":
        return 0
    full = service.price_cents * party_size
    return full if service.pay_mode == "full" else min(service.deposit_cents * party_size, full)


def match(service_id: object, start: object, party_size: int, staff_id: object) -> str:
    return payments.match_key({"service": str(service_id), "start": str(start), "party": party_size, "staff": str(staff_id or "")})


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
