"""Booking from the store: services, free times, booking, and a customer's own bookings."""

import uuid
from datetime import UTC, date, datetime, timedelta
from typing import Annotated

from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException, Query, status
from pydantic import BaseModel, EmailStr, Field
from sqlalchemy import select
from sqlalchemy.orm import Session

from app import emails
from app.api.bookings import BookingOut, booking_out
from app.auth import CustomerEmail, MaybeCustomerEmail
from app.db import get_session
from app.hosts import business_for_host, require_module
from app.models import Booking, Business, Customer, Service
from app.scheduling import book, bookable_staff, day_slots, staff_names, zone

router = APIRouter(prefix="/shop", tags=["bookings (store)"])
SessionDep = Annotated[Session, Depends(get_session)]
HostQuery = Annotated[str, Query(max_length=253, description="The store's address the customer is on")]


class StaffOption(BaseModel):
    id: uuid.UUID
    name: str  # first name only


class PublicService(BaseModel):
    id: uuid.UUID
    name: str
    description: str
    duration_minutes: int
    price_cents: int
    capacity: int
    staff: list[StaffOption]  # empty = no choice of team member


class SlotOut(BaseModel):
    start: datetime
    staff_ids: list[uuid.UUID]
    seats_left: int | None


class DayAvailability(BaseModel):
    date: date
    timezone: str
    slots: list[SlotOut]


class OpenDays(BaseModel):
    timezone: str
    days: list[date]  # days with at least one free time


class BookingIn(BaseModel):
    service_id: uuid.UUID
    start: datetime
    staff_id: uuid.UUID | None = None
    party_size: int = Field(default=1, ge=1, le=500)
    name: str = Field(min_length=1, max_length=120)
    email: EmailStr
    phone: str | None = Field(default=None, max_length=40, pattern=r"^[0-9+()\-. ]{5,40}$")
    notes: str | None = Field(default=None, max_length=1000)


def _store(session: Session, host: str) -> Business:
    business, _ = business_for_host(session, host)
    require_module(session, business, "bookings")
    return business


def _active_service(session: Session, business: Business, service_id: uuid.UUID) -> Service:
    service = session.scalar(
        select(Service).where(Service.id == service_id, Service.business_id == business.id, Service.active)
    )
    if service is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Service not found")
    return service


def _customer(session: Session, business: Business, email: str | None) -> Customer | None:
    if email is None:
        return None
    return session.scalar(select(Customer).where(Customer.business_id == business.id, Customer.email == email))


@router.get("/services", response_model=list[PublicService])
def services(session: SessionDep, host: HostQuery) -> list[PublicService]:
    business = _store(session, host)
    found = list(session.scalars(select(Service).where(Service.business_id == business.id, Service.active).order_by(Service.created_at)))
    out = []
    for s in found:
        staff = [r for r in bookable_staff(session, business.id, s) if r is not None] if s.capacity == 1 else []
        names = staff_names(session, staff)
        out.append(
            PublicService(
                id=s.id, name=s.name, description=s.description, duration_minutes=s.duration_minutes,
                price_cents=s.price_cents, capacity=s.capacity,
                staff=[StaffOption(id=i, name=names.get(i, "Team member")) for i in staff],
            )
        )
    return out


@router.get("/services/{service_id}/days", response_model=OpenDays)
def open_days(service_id: uuid.UUID, session: SessionDep, host: HostQuery) -> OpenDays:
    """The days that still have a free time, for the date picker."""
    business = _store(session, host)
    service = _active_service(session, business, service_id)
    today = datetime.now(UTC).astimezone(zone(business)).date()
    days = [
        d for d in (today + timedelta(days=i) for i in range(business.max_days_ahead + 1))
        if day_slots(session, business, service, d)
    ]
    return OpenDays(timezone=business.timezone, days=days)


@router.get("/services/{service_id}/availability", response_model=DayAvailability)
def availability(
    service_id: uuid.UUID, session: SessionDep, host: HostQuery, day: Annotated[date, Query(alias="date")]
) -> DayAvailability:
    business = _store(session, host)
    service = _active_service(session, business, service_id)
    slots = day_slots(session, business, service, day)
    return DayAvailability(
        date=day,
        timezone=business.timezone,
        slots=[SlotOut(start=s.start, staff_ids=s.staff, seats_left=s.seats_left) for s in slots],
    )


@router.post("/bookings", status_code=status.HTTP_201_CREATED, response_model=BookingOut)
def create_booking(
    data: BookingIn, session: SessionDep, host: HostQuery, background: BackgroundTasks, email: MaybeCustomerEmail = None
) -> BookingOut:
    """Books a time. Guests can book; signed-in customers also see it in their account."""
    if data.start.tzinfo is None:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, "The time needs a time zone")
    business = _store(session, host)
    service = _active_service(session, business, data.service_id)
    customer = _customer(session, business, email)
    booking = book(
        session, business, service, data.start,
        staff_id=data.staff_id, party_size=data.party_size, name=data.name, email=str(data.email),
        phone=data.phone, notes=data.notes, customer_id=customer.id if customer else None,
    )
    out = booking_out(session, [booking], business.timezone, full_names=False)[0]
    url = emails.store_url(session, business)
    background.add_task(emails.deliver, emails.booking_email(business.name, url, out, "confirmed"))
    if team := emails.team_emails(session, business.id):
        background.add_task(emails.deliver, emails.new_booking_alert(business.name, out, team))
    return out


@router.get("/bookings", response_model=list[BookingOut])
def my_bookings(email: CustomerEmail, session: SessionDep, host: HostQuery) -> list[BookingOut]:
    business = _store(session, host)
    customer = _customer(session, business, email)
    if customer is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "There's no account for this email at this store yet")
    bookings = list(
        session.scalars(
            select(Booking).where(Booking.business_id == business.id, Booking.customer_id == customer.id).order_by(Booking.starts_at.desc())
        )
    )
    return booking_out(session, bookings, business.timezone, full_names=False)


@router.post("/bookings/{booking_id}/cancel", response_model=BookingOut)
def cancel_my_booking(booking_id: uuid.UUID, email: CustomerEmail, session: SessionDep, host: HostQuery, background: BackgroundTasks) -> BookingOut:
    """Customers can cancel their own upcoming bookings."""
    business = _store(session, host)
    customer = _customer(session, business, email)
    booking = session.scalar(
        select(Booking).where(
            Booking.id == booking_id, Booking.business_id == business.id, Booking.customer_id == (customer.id if customer else None)
        )
    )
    if booking is None or customer is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Booking not found")
    if booking.status != "confirmed" or booking.starts_at <= datetime.now(UTC):
        raise HTTPException(status.HTTP_409_CONFLICT, "Only upcoming bookings can be cancelled")
    booking.status = "cancelled"
    session.commit()
    out = booking_out(session, [booking], business.timezone, full_names=False)[0]
    background.add_task(emails.deliver, emails.booking_email(business.name, emails.store_url(session, business), out, "cancelled"))
    if team := emails.team_emails(session, business.id):
        background.add_task(emails.deliver, emails.booking_cancelled_alert(business.name, out, team))
    return out
