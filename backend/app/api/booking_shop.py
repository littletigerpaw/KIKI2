"""Booking from the store: services, free times, booking, and a customer's own bookings."""

import uuid
from zoneinfo import ZoneInfo
from datetime import UTC, date, datetime, timedelta
from typing import Annotated

from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException, Query, status
from pydantic import BaseModel, EmailStr, Field
from sqlalchemy import select
from sqlalchemy.orm import Session

from app import booking_pay, emails, packs, payments, pricing, waitlist, waivers
from app import hours as module_hours
from app.api.bookings import BookingOut, MoveIn, booking_out, reschedule
from app.auth import CustomerEmail, MaybeCustomerEmail
from app.db import get_session
from app.hosts import business_for_host, require_module
from app.models import Booking, Business, Customer, Membership, Profile, Sale, Service
from app.models import StaffProfile
from app import profiles
from app.api import profiles as profile_api
from app.api.home_visits import check_zip
from app.scheduling import add_on_cents, add_on_minutes, book, bookable_staff, by_size, day_slots, module_of, party_cents, pick_add_ons, zone
from app.staff import cards

router = APIRouter(prefix="/shop", tags=["bookings (store)"])
SessionDep = Annotated[Session, Depends(get_session)]
HostQuery = Annotated[str, Query(max_length=253, description="The store's address the customer is on")]


class StaffOption(BaseModel):
    id: uuid.UUID
    name: str  # public name or first name, never an email
    title: str | None = None
    photo_url: str | None = None


class PublicService(BaseModel):
    id: uuid.UUID
    name: str
    description: str
    duration_minutes: int
    price_cents: int
    capacity: int
    staff: list[StaffOption]  # empty = no choice of team member
    pay_mode: str = "visit"  # visit | deposit | full: what's paid online when booking
    deposit_cents: int = 0  # per person, for a deposit
    add_ons: list[dict] = []  # extras to choose: [{name, price_cents, minutes}]
    staff_needed: int = 1  # 2 = side by side (a couples massage): booked for 2 people, priced per person
    size_options: list[dict] = []  # price (and length) by pet size: [{size, price_cents, minutes}]
    at_customer: bool = False  # we come to you: the customer gives their address
    included_guests: int | None = None  # a party: guests included in the price
    extra_guest_cents: int = 0
    max_guests: int | None = None


class SlotOut(BaseModel):
    start: datetime
    staff_ids: list[uuid.UUID]
    seats_left: int | None


class DayAvailability(BaseModel):
    date: date
    timezone: str
    slots: list[SlotOut]
    full: list[datetime] = []  # full class times that have a waitlist to join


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
    sms_ok: bool = False  # agreed to text reminders
    pack_id: uuid.UUID | None = None  # pay with the signed-in customer's class pack (one credit per person)
    payment_intent_id: str | None = Field(default=None, max_length=64)  # from /shop/bookings/pay, when the service is paid online
    discount_code: str | None = Field(default=None, max_length=40)
    add_ons: list[str] = Field(default=[], max_length=20)  # names of the service's add-ons
    guests: int | None = Field(default=None, ge=1, le=1000)  # parties: how many are coming
    address: str | None = Field(default=None, max_length=280)  # services at the customer's: street, city
    zip: str | None = Field(default=None, max_length=10)
    profile_id: uuid.UUID | None = None  # the pet, vehicle, child or student it's for (one of theirs)
    new_profile: profile_api.ProfileIn | None = None  # or a new one, saved for next time


def _store(session: Session, host: str, module: str | None = "bookings") -> Business:
    business, _ = business_for_host(session, host)
    if module:
        require_module(session, business, module)
    return business


def _active_service(session: Session, business: Business, service_id: uuid.UUID) -> Service:
    """A bookable service, or the restaurant's table reservations (each needs its module on)."""
    service = session.scalar(
        select(Service).where(Service.id == service_id, Service.business_id == business.id, Service.active)
    )
    if service is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Service not found")
    require_module(session, business, "reservations" if service.kind == "table" else "bookings")
    return service


def _customer(session: Session, business: Business, email: str | None) -> Customer | None:
    if email is None:
        return None
    return session.scalar(select(Customer).where(Customer.business_id == business.id, Customer.email == email))


@router.get("/services", response_model=list[PublicService])
def services(session: SessionDep, host: HostQuery) -> list[PublicService]:
    business = _store(session, host)
    found = list(
        session.scalars(
            select(Service).where(Service.business_id == business.id, Service.active, Service.kind == "service").order_by(Service.created_at)
        )
    )
    out = []
    for s in found:
        staff = [r for r in bookable_staff(session, business.id, s) if r is not None] if s.capacity == 1 else []
        found = cards(session, business.id, staff)
        out.append(
            PublicService(
                id=s.id, name=s.name, description=s.description, duration_minutes=s.duration_minutes,
                price_cents=s.price_cents, capacity=s.capacity, pay_mode=s.pay_mode, deposit_cents=s.deposit_cents, add_ons=s.add_ons or [], staff_needed=s.staff_needed, size_options=s.size_options or [], at_customer=s.at_customer,
                included_guests=s.included_guests, extra_guest_cents=s.extra_guest_cents, max_guests=s.max_guests,
                staff=[StaffOption(**vars(found[i])) for i in staff if i in found],
            )
        )
    return out


class TeamMember(StaffOption):
    bio: str
    specialties: list[str]
    services: list[uuid.UUID]  # appointment services they can be booked for


@router.get("/team", response_model=list[TeamMember])
def team(session: SessionDep, host: HostQuery) -> list[TeamMember]:
    """The team page: members with a visible profile, and what customers can book them for."""
    business = _store(session, host)
    members = set(session.scalars(select(Membership.user_id).where(Membership.business_id == business.id)))
    profiles = [
        p
        for p in session.scalars(
            select(StaffProfile)
            .where(StaffProfile.business_id == business.id, StaffProfile.visible)
            .order_by(StaffProfile.position, StaffProfile.updated_at)
        )
        if p.user_id in members
    ]
    found = cards(session, business.id, [p.user_id for p in profiles])
    active = list(
        session.scalars(
            select(Service).where(Service.business_id == business.id, Service.active, Service.capacity == 1, Service.kind == "service")
        )
    )
    return [
        TeamMember(
            **vars(found[p.user_id]),
            bio=p.bio,
            specialties=p.specialties,
            services=[s.id for s in active if s.staff_ids and p.user_id in s.staff_ids],
        )
        for p in profiles
        if p.user_id in found
    ]


@router.get("/services/{service_id}/days", response_model=OpenDays)
def open_days(service_id: uuid.UUID, session: SessionDep, host: HostQuery, add_ons: Annotated[list[str], Query(max_length=20)] = [],  # noqa: B006
              size: Annotated[str | None, Query(max_length=40)] = None) -> OpenDays:
    """The days that still have a free time, for the date picker (long enough for any chosen add-ons and the pet's size)."""
    business = _store(session, host, module=None)
    service = _active_service(session, business, service_id)
    extra = add_on_minutes(pick_add_ons(service, add_ons)) + by_size(service, size)[1]
    today = datetime.now(UTC).astimezone(zone(business)).date()
    waiting = waitlist.module_on(session, business.id)

    def worth_showing(d: date) -> bool:
        full: list[datetime] = []
        return bool(day_slots(session, business, service, d, full=full if waiting else None, extra_minutes=extra)) or bool(full)

    days = [d for d in (today + timedelta(days=i) for i in range(module_hours.rule(business, module_of(service), "max_days_ahead") + 1)) if worth_showing(d)]
    return OpenDays(timezone=business.timezone, days=days)


@router.get("/services/{service_id}/availability", response_model=DayAvailability)
def availability(
    service_id: uuid.UUID, session: SessionDep, host: HostQuery, day: Annotated[date, Query(alias="date")],
    add_ons: Annotated[list[str], Query(max_length=20)] = [],  # noqa: B006
    size: Annotated[str | None, Query(max_length=40)] = None,
) -> DayAvailability:
    business = _store(session, host, module=None)
    service = _active_service(session, business, service_id)
    full: list[datetime] = []
    extra = add_on_minutes(pick_add_ons(service, add_ons)) + by_size(service, size)[1]
    slots = day_slots(session, business, service, day, full=full, extra_minutes=extra)
    now = datetime.now(UTC)
    return DayAvailability(
        date=day,
        timezone=business.timezone,
        slots=[SlotOut(start=s.start, staff_ids=s.staff, seats_left=s.seats_left) for s in slots],
        full=[f for f in full if f - waitlist.CUTOFF > now] if waitlist.module_on(session, business.id) else [],
    )


def _priced(session: Session, business: Business, service: Service, data: BookingIn) -> tuple[int, Sale | None]:
    """(price after any discount code, the code). Class pack bookings don't use codes."""
    full = (by_size(service, _size(session, business, data))[0] + add_on_cents(pick_add_ons(service, data.add_ons))) * data.party_size
    full += party_cents(service, data.guests)
    if data.pack_id is not None or not data.discount_code:
        return full, None
    sale = pricing.find_code(session, business.id, data.discount_code, "bookings")
    return full - pricing.code_off(full, sale), sale


def _size(session: Session, business: Business, data: BookingIn) -> str | None:
    """The pet's size, from the chosen or new profile (services can price by size)."""
    if data.new_profile is not None:
        return (data.new_profile.details or {}).get("size") or None
    if data.profile_id is not None:
        p = session.scalar(select(Profile).where(Profile.id == data.profile_id, Profile.business_id == business.id))
        return (p.details or {}).get("size") if p else None
    return None


def _profile(session: Session, business: Business, data: BookingIn, signed_in: str | None):
    """The profile the booking is for: one of theirs, or a new one (saved under their email). Required
    when the business says so (e.g. a groomer needs to know which pet)."""
    owner = (signed_in or str(data.email)).lower()
    if data.profile_id is not None:
        return profile_api.owned(session, business.id, data.profile_id, owner)
    if data.new_profile is not None:
        return profile_api.create(session, business, owner, data.new_profile)
    cfg = profiles.settings(business)
    if cfg["required"]:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, f"Tell us which {profiles.KINDS[cfg['kind']]['label'].lower()} this booking is for")
    return None


@router.post("/bookings/pay", response_model=payments.PaymentStart)
def start_payment(data: BookingIn, session: SessionDep, host: HostQuery) -> payments.PaymentStart:
    """Step 1 for services paid online (a deposit or in full): checks the time is free, then starts
    the card payment. Step 2 is POST /bookings with its payment_intent_id. Nothing to pay: required=false."""
    if data.start.tzinfo is None:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, "The time needs a time zone")
    business = _store(session, host, module=None)
    service = _active_service(session, business, data.service_id)
    total, _ = _priced(session, business, service, data)
    due = booking_pay.due_online(service, data.party_size, with_pack=data.pack_id is not None, total=total)
    local = data.start.astimezone(ZoneInfo(business.timezone))
    extra = add_on_minutes(pick_add_ons(service, data.add_ons)) + by_size(service, _size(session, business, data))[1]
    if due and not any(s.start == local for s in day_slots(session, business, service, local.date(), extra_minutes=extra)):
        raise HTTPException(status.HTTP_409_CONFLICT, "That time isn't available anymore. Please pick another.")
    return payments.start(session, business, due, str(data.email), f"{business.name} · {service.name}", booking_pay.KIND,
                          booking_pay.match(service.id, local, data.party_size, data.staff_id))


@router.post("/bookings", status_code=status.HTTP_201_CREATED, response_model=BookingOut)
def create_booking(
    data: BookingIn, session: SessionDep, host: HostQuery, background: BackgroundTasks, email: MaybeCustomerEmail = None
) -> BookingOut:
    """Books a time. Guests can book; signed-in customers also see it in their account."""
    if data.start.tzinfo is None:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, "The time needs a time zone")
    business = _store(session, host, module=None)
    service = _active_service(session, business, data.service_id)
    customer = _customer(session, business, email)
    when = data.start.astimezone(ZoneInfo(business.timezone)).strftime('%a %b %-d, %-I:%M %p')
    entry = None
    if data.pack_id is not None:
        if customer is None:
            raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Please sign in to use your class pack")
        require_module(session, business, "packs")
        # Spent in the same transaction as the booking: if the time is taken, nothing is spent.
        _, entry = packs.use(session, business.id, customer.id, data.pack_id, "service", service.id, data.party_size, f"{service.name}, {when}")
    total, sale = _priced(session, business, service, data)
    profile = _profile(session, business, data, email)
    where = None
    if service.at_customer:  # we come to you: where, and is it in the area
        if not (data.address or "").strip():
            raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, "Enter the address where we're coming")
        where = (data.address.strip(), check_zip(business, data.zip))  # type: ignore[union-attr]
    due = booking_pay.due_online(service, data.party_size, with_pack=entry is not None, total=total)
    card = booking_pay.check(session, business, service, data.start.astimezone(ZoneInfo(business.timezone)), data.party_size, data.staff_id,
                             data.payment_intent_id, due)
    try:
        booking = book(
            session, business, service, data.start,
            staff_id=data.staff_id, party_size=data.party_size, name=data.name, email=str(data.email),
            phone=data.phone, notes=data.notes, customer_id=customer.id if customer else None,
            add_ons=pick_add_ons(service, data.add_ons), size=_size(session, business, data), guests=data.guests,
        )
    except HTTPException:
        if card is not None:
            payments.release(business, card.intent_id)  # someone took the time: drop the hold on their card
        raise
    if profile is not None:
        booking.profile_id = profile.id
    if where is not None:
        booking.address, booking.zip = where
    if entry is not None:
        booking.pack_id, booking.pack_credits, entry.ref = data.pack_id, data.party_size, f"booking:{booking.id}"
    elif sale is not None:
        booking.discount_code, booking.discount_cents, booking.price_cents = sale.code, booking.price_cents - total, total
    if data.sms_ok and data.phone:
        booking.sms_ok = True
    booking_pay.settle(session, business, booking, card, due)
    session.commit()
    link = waivers.offer(session, business, background, source_kind="booking", source_id=booking.id, subject_kind="service", subject_id=booking.service_id,
                         label=f"{booking.service_name}, {booking.starts_at.astimezone(ZoneInfo(business.timezone)).strftime('%a %b %-d, %-I:%M %p')}",
                         starts_at=booking.starts_at, needed=booking.party_size, name=booking.name, email=booking.email)
    out = booking_out(session, [booking], business.timezone, full_names=False)[0]
    if link is not None:
        out.waiver_url = waivers.url(session, business, link)
    url = emails.store_url(session, business)
    background.add_task(emails.deliver, emails.booking_email(business.name, url, out, "confirmed"))
    if team := emails.team_emails(session, business.id):
        background.add_task(emails.deliver, emails.new_booking_alert(business.name, out, team))
    return out


@router.get("/bookings", response_model=list[BookingOut])
def my_bookings(email: CustomerEmail, session: SessionDep, host: HostQuery) -> list[BookingOut]:
    business = _store(session, host, module=None)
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
    business = _store(session, host, module=None)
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
    svc = session.get(Service, booking.service_id) if booking.service_id else None
    cutoff = module_hours.rule(business, module_of(svc) if svc else "bookings", "cancel_hours")
    if cutoff and booking.starts_at - timedelta(hours=cutoff) <= datetime.now(UTC):
        raise HTTPException(status.HTTP_409_CONFLICT, f"Bookings can be cancelled online up to {cutoff} {'hour' if cutoff == 1 else 'hours'} before. Please contact us.")
    booking.status = "cancelled"
    packs.give_back(session, booking.pack_id, booking.pack_credits, f"booking:{booking.id}", f"Cancelled: {booking.service_name}")
    booking_pay.refund(business, booking)  # cancelled in time: what they paid online goes back
    session.commit()
    if booking.service_id:
        waitlist.opened(session, business, "class", booking.service_id, booking.starts_at, None, background)
    out = booking_out(session, [booking], business.timezone, full_names=False)[0]
    background.add_task(emails.deliver, emails.booking_email(business.name, emails.store_url(session, business), out, "cancelled"))
    if team := emails.team_emails(session, business.id):
        background.add_task(emails.deliver, emails.booking_cancelled_alert(business.name, out, team))
    return out


class ReservationInfo(BaseModel):
    service_id: uuid.UUID
    max_party: int
    duration_minutes: int
    timezone: str


@router.get("/reservations", response_model=ReservationInfo)
def reservations(session: SessionDep, host: HostQuery) -> ReservationInfo:
    """What the Reserve page needs; then it uses the same days, times and booking calls."""
    business = _store(session, host, module="reservations")
    table = session.scalar(select(Service).where(Service.business_id == business.id, Service.kind == "table", Service.active))
    if table is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Online reservations aren't open yet")
    return ReservationInfo(
        service_id=table.id, max_party=table.max_party or table.capacity, duration_minutes=table.duration_minutes, timezone=business.timezone
    )


@router.post("/bookings/{booking_id}/move", response_model=BookingOut)
def move_my_booking(booking_id: uuid.UUID, data: MoveIn, email: CustomerEmail, session: SessionDep, host: HostQuery,
                    background: BackgroundTasks) -> BookingOut:
    """Customers move their own upcoming booking to another free time, as long as they could still
    cancel it (Hours & rules). Payment, class pack credits and discount stay with it."""
    business = _store(session, host, module=None)
    customer = _customer(session, business, email)
    booking = session.scalar(select(Booking).where(Booking.id == booking_id, Booking.business_id == business.id,
                                                   Booking.customer_id == (customer.id if customer else None)))
    if booking is None or customer is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Booking not found")
    if booking.starts_at <= datetime.now(UTC):
        raise HTTPException(status.HTTP_409_CONFLICT, "Only upcoming bookings can be moved")
    svc = session.get(Service, booking.service_id) if booking.service_id else None
    cutoff = module_hours.rule(business, module_of(svc) if svc else "bookings", "cancel_hours")
    if cutoff and booking.starts_at - timedelta(hours=cutoff) <= datetime.now(UTC):
        raise HTTPException(status.HTTP_409_CONFLICT, f"Bookings can be changed online up to {cutoff} {'hour' if cutoff == 1 else 'hours'} before. Please contact us.")
    return reschedule(session, business, booking, data, background, by_team=False)
