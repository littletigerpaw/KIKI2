"""Bookings, from the dashboard: services, opening hours, closed days and the schedule.

Owners and admins set up services and hours. Everyone on the team sees the schedule and can
mark bookings done, no-show or cancelled.
"""

import uuid
from datetime import UTC, date, datetime, time, timedelta
from typing import Annotated, Literal
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException, Query, status
from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator
from sqlalchemy import delete, select
from sqlalchemy.orm import Session

from app import booking_pay, emails, packs, waitlist, waivers
from app import hours as module_hours
from app.auth import CurrentUser, require_member
from app.db import get_session
from app.models import Booking, Business, Closure, Customer, Membership, OpeningHours, Profile, ReminderLog, Room, Service, User
from app.api.rooms import check_rooms
from app.waivers import booking_counts as waiver_counts
from app.profiles import summary as profile_summary
from app.scheduling import add_on_minutes, book, by_size, day_slots, move
from app.staff import cards

router = APIRouter(prefix="/businesses/{business_id}", tags=["bookings"])
SessionDep = Annotated[Session, Depends(get_session)]


# ---------- Shapes ----------

class ClassTime(BaseModel):
    weekday: int = Field(ge=0, le=6, description="0 = Monday")
    start: time
    instructor_id: uuid.UUID | None = None


class AddOn(BaseModel):
    name: str = Field(min_length=1, max_length=60)  # "Hot stones"
    price_cents: int = Field(default=0, ge=0, le=10_000_000)
    minutes: int = Field(default=0, ge=0, le=480)  # how much longer the appointment gets


class SizeOption(BaseModel):
    size: str = Field(min_length=1, max_length=40)  # one of the pet sizes (app/profiles.py)
    price_cents: int = Field(ge=0, le=10_000_000)
    minutes: int | None = Field(default=None, ge=5, le=1440)  # how long for this size (None = the service's length)


class ServiceIn(BaseModel):
    name: str = Field(min_length=1, max_length=120)
    description: str = Field(default="", max_length=2000)
    duration_minutes: int = Field(ge=5, le=1440)
    buffer_minutes: int = Field(default=0, ge=0, le=240, description="Cleanup or travel time after")
    price_cents: int = Field(ge=0, le=100_000_000)
    capacity: int = Field(default=1, ge=1, le=500, description="1 = an appointment; more = a tour or class")
    staff_ids: list[uuid.UUID] | None = Field(default=None, description="Who can do it; empty = anyone (the business)")
    active: bool = True
    class_times: list[ClassTime] = Field(default=[], max_length=100, description="Classes: fixed weekly times; empty = any free time")
    pay_mode: Literal["visit", "deposit", "full"] = "visit"  # pay at the visit, a deposit online, or in full online
    deposit_cents: int = Field(default=0, ge=0, le=10_000_000, description="Per person, for a deposit")
    add_ons: list[AddOn] = Field(default=[], max_length=20, description="Extras chosen when booking an appointment")
    room_ids: list[uuid.UUID] | None = Field(default=None, max_length=50, description="Appointments: needs any one of these rooms (first free is used)")
    staff_needed: int = Field(default=1, ge=1, le=4, description="Appointments: team members at once (2 = a couples treatment, for 2 people)")
    size_options: list[SizeOption] = Field(default=[], max_length=10, description="Price (and length) by pet size")
    at_customer: bool = Field(default=False, description="Done at the customer's address (they give it when booking)")
    included_guests: int | None = Field(default=None, ge=1, le=1000, description="A party: guests included in the price")
    extra_guest_cents: int = Field(default=0, ge=0, le=1_000_000)
    max_guests: int | None = Field(default=None, ge=1, le=1000)

    @field_validator("add_ons")
    @classmethod
    def _unique_add_ons(cls, v: list[AddOn]) -> list[AddOn]:
        if len({a.name.strip().lower() for a in v}) != len(v):
            raise ValueError("Two add-ons have the same name")
        return [AddOn(name=a.name.strip(), price_cents=a.price_cents, minutes=a.minutes) for a in v]

    @field_validator("staff_ids", "room_ids")
    @classmethod
    def _empty_is_none(cls, v: list[uuid.UUID] | None) -> list[uuid.UUID] | None:
        return list(dict.fromkeys(v)) or None if v else None

    @model_validator(mode="after")
    def _side_by_side(self) -> "ServiceIn":
        if self.staff_needed > 1 and self.capacity > 1:
            raise ValueError("Side-by-side appointments are for appointments, not classes")
        if self.staff_needed > 1 and self.staff_ids and len(self.staff_ids) < self.staff_needed:
            raise ValueError(f"Choose at least {self.staff_needed} team members who can do it")
        return self

    @model_validator(mode="after")
    def _deposit(self) -> "ServiceIn":
        if self.pay_mode == "deposit" and not 0 < self.deposit_cents <= self.price_cents:
            raise ValueError("Set a deposit between $0.01 and the price")
        if self.pay_mode != "visit" and self.price_cents == 0:
            raise ValueError("Free services are booked without paying")
        return self

    @model_validator(mode="after")
    def _class_times(self) -> "ServiceIn":
        if self.class_times and self.capacity < 2:
            raise ValueError("Weekly class times are for classes and groups (more than 1 spot)")
        seen = {(c.weekday, c.start) for c in self.class_times}
        if len(seen) != len(self.class_times):
            raise ValueError("The same class time is listed twice")
        return self

    def stored(self) -> dict:
        """As saved: class times sorted, with times as "HH:MM"."""
        out = self.model_dump()
        out["class_times"] = [{"weekday": c.weekday, "start": c.start.strftime("%H:%M"), "instructor_id": str(c.instructor_id) if c.instructor_id else None}
                              for c in sorted(self.class_times, key=lambda c: (c.weekday, c.start))]
        return out


class ServiceOut(ServiceIn):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID


class HoursIn(BaseModel):
    weekday: int = Field(ge=0, le=6, description="0 = Monday")
    opens: time
    closes: time

    @model_validator(mode="after")
    def _order(self) -> "HoursIn":
        if self.closes == self.opens:
            raise ValueError("Opening and closing times can't be the same")  # earlier = past midnight
        return self


class ClosureIn(BaseModel):
    day: date
    reason: str | None = Field(default=None, max_length=120)


class BookingSettings(BaseModel):
    timezone: str = Field(max_length=64)
    slot_minutes: int = Field(ge=5, le=240, description="How often a booking can start")
    min_notice_minutes: int = Field(ge=0, le=20160, description="How soon before a booking it can be made")
    max_days_ahead: int = Field(ge=1, le=365)
    hours: list[HoursIn] = Field(max_length=50)
    closures: list[ClosureIn] = Field(default=[], max_length=200)

    @field_validator("timezone")
    @classmethod
    def _zone(cls, v: str) -> str:
        try:
            ZoneInfo(v)
        except (ZoneInfoNotFoundError, ValueError):
            raise ValueError("Unknown time zone") from None
        return v

    @model_validator(mode="after")
    def _no_overlaps(self) -> "BookingSettings":
        module_hours.check_week([(h.weekday, h.opens, h.closes) for h in self.hours])
        return self


class BookingOut(BaseModel):
    id: uuid.UUID
    service_id: uuid.UUID | None
    service_name: str
    staff_user_id: uuid.UUID | None
    staff_name: str | None
    customer_id: uuid.UUID | None
    name: str
    email: str
    phone: str | None
    notes: str | None
    party_size: int
    starts_at: datetime
    ends_at: datetime
    price_cents: int
    add_ons: list[dict] = []  # chosen extras: [{name, price_cents, minutes}] (in the price and the length)
    room_id: uuid.UUID | None = None
    room_name: str | None = None  # the room it's in (services that need one)
    extra_staff_names: list[str] = []  # side by side: the others working on it
    forms_needed: int = 0  # people who must sign the waiver / intake form for it (0 = none required)
    forms_signed: int = 0
    profile_id: uuid.UUID | None = None
    profile_summary: str | None = None
    size: str | None = None  # the pet size it was priced for
    job_status: str | None = None  # job tracking: the step it's at
    address: str | None = None  # visits at the customer's
    zip: str | None = None
    photos: list[dict] = []  # the team's job photos
    guests: int | None = None  # parties: how many are coming  # "Buddy · Golden retriever · Large · vaccines due Mar 3, 2027"
    status: str
    pack_credits: int = 0  # paid with class pack credits
    paid_cents: int = 0  # paid online
    discount_code: str | None = None
    discount_cents: int = 0
    visit_paid_cents: int = 0  # taken at the visit
    tip_cents: int = 0
    visit_method: str | None = None
    checked_out_at: datetime | None = None
    series_id: uuid.UUID | None = None  # part of a repeating series
    refunded_cents: int = 0
    card_label: str | None = None
    created_at: datetime
    waiver_url: str | None = None  # forms to sign before the appointment (right after booking)


class BookingStatusUpdate(BaseModel):
    status: Literal["confirmed", "completed", "no_show", "cancelled"]


# ---------- Helpers ----------

def booking_out(session: Session, bookings: list[Booking], tz: str, full_names: bool = True) -> list[BookingOut]:
    """`full_names` is for the team; customers see the public name (never an email)."""
    ids = list({b.staff_user_id for b in bookings if b.staff_user_id} | {u for b in bookings for u in (b.extra_staff_ids or [])})
    users = {u.id: u for u in session.scalars(select(User).where(User.id.in_(ids)))} if ids else {}
    public = cards(session, bookings[0].business_id, ids) if bookings and not full_names else {}

    def staff(uid: uuid.UUID | None) -> str | None:
        if uid is None:
            return None
        if not full_names:
            return public[uid].name if uid in public else None
        user = users.get(uid)
        return (user.display_name or user.email) if user else None

    zone = ZoneInfo(tz)
    room_ids = list({b.room_id for b in bookings if b.room_id})
    room_names = dict(session.execute(select(Room.id, Room.name).where(Room.id.in_(room_ids))).all()) if room_ids else {}
    forms = waiver_counts(session, [b.id for b in bookings])
    profile_ids = list({b.profile_id for b in bookings if b.profile_id})
    summaries = {p.id: profile_summary(p.kind, p.name, p.details) for p in session.scalars(select(Profile).where(Profile.id.in_(profile_ids)))} if profile_ids else {}
    return [
        BookingOut(
            **{f: getattr(b, f) for f in BookingOut.model_fields if f not in ("staff_name", "starts_at", "ends_at", "waiver_url", "room_name", "extra_staff_names", "forms_needed", "forms_signed", "profile_summary")},
            staff_name=staff(b.staff_user_id),
            room_name=room_names.get(b.room_id) if b.room_id else None,
            extra_staff_names=[n for n in (staff(u) for u in b.extra_staff_ids or []) if n],
            forms_needed=forms.get(b.id, (0, 0))[0], forms_signed=forms.get(b.id, (0, 0))[1],
            profile_summary=summaries.get(b.profile_id) if b.profile_id else None,
            starts_at=b.starts_at.astimezone(zone),
            ends_at=b.ends_at.astimezone(zone),
        )
        for b in bookings
    ]


def _business(session: Session, business_id: uuid.UUID) -> Business:
    business = session.get(Business, business_id)
    if business is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Business not found")
    return business


def _check_staff(session: Session, business_id: uuid.UUID, staff_ids: list[uuid.UUID] | None) -> None:
    if not staff_ids:
        return
    members = set(session.scalars(select(Membership.user_id).where(Membership.business_id == business_id)))
    if not set(staff_ids) <= members:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, "Pick team members who are on this team")


def _service(session: Session, business_id: uuid.UUID, service_id: uuid.UUID) -> Service:
    service = session.scalar(
        select(Service).where(Service.id == service_id, Service.business_id == business_id, Service.kind == "service")
    )
    if service is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Service not found")
    return service


# ---------- Services ----------

@router.get("/services", response_model=list[ServiceOut])
def list_services(business_id: uuid.UUID, user: CurrentUser, session: SessionDep) -> list[Service]:
    require_member(session, user, business_id)
    return list(
        session.scalars(select(Service).where(Service.business_id == business_id, Service.kind == "service").order_by(Service.created_at))
    )


@router.post("/services", status_code=status.HTTP_201_CREATED, response_model=ServiceOut)
def create_service(business_id: uuid.UUID, data: ServiceIn, user: CurrentUser, session: SessionDep) -> Service:
    require_member(session, user, business_id, minimum_role="admin")
    check_rooms(session, business_id, data.room_ids)
    _check_staff(session, business_id, data.staff_ids)
    _check_staff(session, business_id, [c.instructor_id for c in data.class_times if c.instructor_id] or None)
    service = Service(business_id=business_id, **data.stored())
    session.add(service)
    session.commit()
    return service


@router.put("/services/{service_id}", response_model=ServiceOut)
def update_service(business_id: uuid.UUID, service_id: uuid.UUID, data: ServiceIn, user: CurrentUser, session: SessionDep) -> Service:
    """Changes apply to new bookings; existing bookings keep their time and price."""
    require_member(session, user, business_id, minimum_role="admin")
    check_rooms(session, business_id, data.room_ids)
    _check_staff(session, business_id, data.staff_ids)
    _check_staff(session, business_id, [c.instructor_id for c in data.class_times if c.instructor_id] or None)
    service = _service(session, business_id, service_id)
    for key, value in data.stored().items():
        setattr(service, key, value)
    session.commit()
    return service


@router.delete("/services/{service_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_service(business_id: uuid.UUID, service_id: uuid.UUID, user: CurrentUser, session: SessionDep) -> None:
    """Existing bookings stay on the schedule (they keep the service's name)."""
    require_member(session, user, business_id, minimum_role="admin")
    session.delete(_service(session, business_id, service_id))
    session.commit()


# ---------- Hours and rules ----------

@router.get("/booking-settings", response_model=BookingSettings)
def get_settings(business_id: uuid.UUID, user: CurrentUser, session: SessionDep) -> BookingSettings:
    require_member(session, user, business_id)
    business = _business(session, business_id)
    today = datetime.now(ZoneInfo(business.timezone)).date()
    hours = session.scalars(
        select(OpeningHours).where(OpeningHours.business_id == business_id, OpeningHours.scope == "").order_by(OpeningHours.weekday, OpeningHours.opens)
    )
    closures = session.scalars(
        select(Closure).where(Closure.business_id == business_id, Closure.day >= today).order_by(Closure.day)
    )
    return BookingSettings(
        timezone=business.timezone,
        slot_minutes=business.slot_minutes,
        min_notice_minutes=business.min_notice_minutes,
        max_days_ahead=business.max_days_ahead,
        hours=[HoursIn(weekday=h.weekday, opens=h.opens, closes=h.closes) for h in hours],
        closures=[ClosureIn(day=c.day, reason=c.reason) for c in closures],
    )


@router.put("/booking-settings", response_model=BookingSettings)
def save_settings(business_id: uuid.UUID, data: BookingSettings, user: CurrentUser, session: SessionDep) -> BookingSettings:
    """Replaces the opening hours and upcoming closed days. Existing bookings are kept."""
    require_member(session, user, business_id, minimum_role="admin")
    business = _business(session, business_id)
    business.timezone, business.slot_minutes = data.timezone, data.slot_minutes
    business.min_notice_minutes, business.max_days_ahead = data.min_notice_minutes, data.max_days_ahead
    session.execute(delete(OpeningHours).where(OpeningHours.business_id == business_id, OpeningHours.scope == ""))
    session.add_all(OpeningHours(business_id=business_id, **h.model_dump()) for h in data.hours)
    today = datetime.now(ZoneInfo(data.timezone)).date()
    session.execute(delete(Closure).where(Closure.business_id == business_id, Closure.day >= today))
    for c in {c.day: c for c in data.closures if c.day >= today}.values():
        session.add(Closure(business_id=business_id, day=c.day, reason=c.reason))
    session.commit()
    return get_settings(business_id, user, session)


# ---------- The schedule ----------

@router.get("/bookings", response_model=list[BookingOut])
def schedule(
    business_id: uuid.UUID,
    user: CurrentUser,
    session: SessionDep,
    start: Annotated[date, Query(description="First day, in the business's time zone")],
    days: Annotated[int, Query(ge=1, le=62)] = 1,
) -> list[BookingOut]:
    require_member(session, user, business_id)
    business = _business(session, business_id)
    tz = ZoneInfo(business.timezone)
    since = datetime.combine(start, time.min, tzinfo=tz)
    bookings = list(
        session.scalars(
            select(Booking)
            .where(Booking.business_id == business_id, Booking.starts_at >= since, Booking.starts_at < since + timedelta(days=days))
            .order_by(Booking.starts_at)
        )
    )
    return booking_out(session, bookings, business.timezone)


@router.patch("/bookings/{booking_id}", response_model=BookingOut)
def set_booking_status(
    business_id: uuid.UUID,
    booking_id: uuid.UUID,
    data: BookingStatusUpdate,
    user: CurrentUser,
    session: SessionDep,
    background: BackgroundTasks,
) -> BookingOut:
    """Mark a booking done or no-show, or cancel it (the customer is emailed)."""
    require_member(session, user, business_id)
    business = _business(session, business_id)
    booking = session.scalar(select(Booking).where(Booking.id == booking_id, Booking.business_id == business_id))
    if booking is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Booking not found")
    was = booking.status
    if was == "cancelled" and data.status != "cancelled":
        # Its time may have been booked by someone else since; book again instead.
        raise HTTPException(status.HTTP_409_CONFLICT, "A cancelled booking can't be restored. Please book a new time.")
    booking.status = data.status
    if data.status == "cancelled" and was != "cancelled":
        packs.give_back(session, booking.pack_id, booking.pack_credits, f"booking:{booking.id}", f"Cancelled: {booking.service_name}")
        booking_pay.refund(business, booking)  # the business cancelled: what they paid online goes back
    session.commit()
    if data.status == "cancelled" and was != "cancelled" and booking.service_id:
        waitlist.opened(session, business, "class", booking.service_id, booking.starts_at, None, background)
    out = booking_out(session, [booking], business.timezone)[0]
    if data.status == "cancelled" and was != "cancelled":
        background.add_task(emails.deliver, emails.booking_email(business.name, emails.store_url(session, business), out, "cancelled"))
    return out


# ---------- Restaurant table reservations ----------

class ReservationSettings(BaseModel):
    enabled: bool
    duration_minutes: int = Field(ge=15, le=480, description="How long a table is held")
    guests_per_slot: int = Field(ge=2, le=500, description="How many guests can arrive at each time")
    max_party: int = Field(ge=1, le=50, description="Biggest group that can book online")

    @model_validator(mode="after")
    def _party(self) -> "ReservationSettings":
        if self.max_party > self.guests_per_slot:
            raise ValueError("The biggest group can't be more than the guests per time")
        return self


def _table(session: Session, business_id: uuid.UUID) -> Service | None:
    return session.scalar(select(Service).where(Service.business_id == business_id, Service.kind == "table"))


@router.get("/reservation-settings", response_model=ReservationSettings)
def reservation_settings(business_id: uuid.UUID, user: CurrentUser, session: SessionDep) -> ReservationSettings:
    require_member(session, user, business_id)
    table = _table(session, business_id)
    if table is None:
        return ReservationSettings(enabled=False, duration_minutes=90, guests_per_slot=20, max_party=8)
    return ReservationSettings(
        enabled=table.active, duration_minutes=table.duration_minutes, guests_per_slot=table.capacity, max_party=table.max_party or 8
    )


@router.put("/reservation-settings", response_model=ReservationSettings)
def save_reservation_settings(business_id: uuid.UUID, data: ReservationSettings, user: CurrentUser, session: SessionDep) -> ReservationSettings:
    """Reservations use opening hours and booking rules from Hours & rules."""
    require_member(session, user, business_id, minimum_role="admin")
    table = _table(session, business_id) or Service(business_id=business_id, kind="table", name="Table reservation", price_cents=0)
    table.active, table.duration_minutes = data.enabled, data.duration_minutes
    table.capacity, table.max_party, table.buffer_minutes = data.guests_per_slot, data.max_party, 0
    session.add(table)
    session.commit()
    return data


# ---------- Moving a booking to another time ----------

class MoveIn(BaseModel):
    start: datetime
    staff_id: uuid.UUID | None = None  # appointments: who with (default: the same person if free)
    notify: bool = True  # team moves: email the customer


def reschedule(session: Session, business: Business, booking: Booking, data: MoveIn, background: BackgroundTasks, *, by_team: bool) -> BookingOut:
    """Moves a booking (same service, payment, class pack credits and discount), re-arms its
    reminders, updates its waiver link, offers the old time to the waitlist, and tells people."""
    if data.start.tzinfo is None:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, "The time needs a time zone")
    if booking.status != "confirmed":
        raise HTTPException(status.HTTP_409_CONFLICT, "Only upcoming bookings can be moved")
    service = session.get(Service, booking.service_id) if booking.service_id else None
    if service is None:
        raise HTTPException(status.HTTP_409_CONFLICT, "This service isn't offered anymore. Please book something new.")
    zone = ZoneInfo(business.timezone)
    old = booking.starts_at
    if data.start.astimezone(zone) == old.astimezone(zone) and (data.staff_id is None or data.staff_id == booking.staff_user_id):
        raise HTTPException(status.HTTP_409_CONFLICT, "That's the time it's at already")
    was = old.astimezone(zone).strftime("%A, %B %-d at %-I:%M %p")
    move(session, business, booking, service, data.start, staff_id=data.staff_id, walk_in=by_team)
    session.execute(delete(ReminderLog).where(ReminderLog.business_id == business.id, ReminderLog.source_kind == "booking", ReminderLog.source_id == booking.id))
    link = waivers.link_for(session, business.id, "booking", booking.id)
    if link is not None:
        link.starts_at, link.label = booking.starts_at, f"{service.name}, {booking.starts_at.astimezone(zone).strftime('%a %b %-d, %-I:%M %p')}"[:200]
    session.commit()
    waitlist.opened(session, business, "class", service.id, old, None, background)
    out = booking_out(session, [booking], business.timezone, full_names=by_team)[0]
    url = emails.store_url(session, business)
    if not by_team or data.notify:
        background.add_task(emails.deliver, emails.booking_email(business.name, url, out, "moved", was))
    if not by_team and (team := emails.team_emails(session, business.id)):
        background.add_task(emails.deliver, emails.booking_moved_alert(business.name, out, was, team))
    return out


@router.post("/bookings/{booking_id}/move", response_model=BookingOut)
def move_booking(business_id: uuid.UUID, booking_id: uuid.UUID, data: MoveIn, user: CurrentUser, session: SessionDep,
                 background: BackgroundTasks) -> BookingOut:
    """The team moves a booking to another free time (notice periods don't apply). Anyone on the team."""
    require_member(session, user, business_id)
    business = _business(session, business_id)
    booking = session.scalar(select(Booking).where(Booking.id == booking_id, Booking.business_id == business_id))
    if booking is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Booking not found")
    return reschedule(session, business, booking, data, background, by_team=True)


class FreeTime(BaseModel):
    start: datetime
    staff_ids: list[uuid.UUID]


@router.get("/bookings/{booking_id}/times", response_model=list[FreeTime])
def free_times(business_id: uuid.UUID, booking_id: uuid.UUID, user: CurrentUser, session: SessionDep,
               day: Annotated[date, Query(alias="date")]) -> list[FreeTime]:
    """Times this booking could move to on a day (its own place doesn't count; notice periods don't apply)."""
    require_member(session, user, business_id)
    business = _business(session, business_id)
    booking = session.scalar(select(Booking).where(Booking.id == booking_id, Booking.business_id == business_id))
    service = session.get(Service, booking.service_id) if booking and booking.service_id else None
    if booking is None or service is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Booking not found")
    booking.status = "cancelled"  # looked at as if it weren't there; never saved
    session.flush()
    extra = add_on_minutes(booking.add_ons or []) + by_size(service, booking.size)[1]  # the same add-ons and size, so the same length
    slots = [FreeTime(start=s.start, staff_ids=[i for i in s.staff if i]) for s in day_slots(session, business, service, day, walk_in=True, extra_minutes=extra)
             if s.seats_left is None or s.seats_left >= booking.party_size]
    session.rollback()
    return slots


# ---------- The team books for a customer (a call, a regular at the desk) ----------

class TeamTime(BaseModel):
    start: datetime
    staff_ids: list[uuid.UUID]
    seats_left: int | None


@router.get("/services/{service_id}/times", response_model=list[TeamTime])
def team_times(business_id: uuid.UUID, service_id: uuid.UUID, user: CurrentUser, session: SessionDep,
               day: Annotated[date, Query(alias="date")]) -> list[TeamTime]:
    """Free start times for the team to book (notice periods don't apply)."""
    require_member(session, user, business_id)
    business = _business(session, business_id)
    service = _service(session, business_id, service_id)
    return [TeamTime(start=s.start, staff_ids=[i for i in s.staff if i], seats_left=s.seats_left)
            for s in day_slots(session, business, service, day, walk_in=True)]


class Repeat(BaseModel):
    every_weeks: int = Field(ge=1, le=4)
    times: int = Field(ge=2, le=26, description="How many bookings in all, including the first")


class TeamBookingIn(BaseModel):
    service_id: uuid.UUID
    start: datetime
    staff_id: uuid.UUID | None = None
    party_size: int = Field(default=1, ge=1, le=500)
    name: str = Field(min_length=1, max_length=120)
    email: str | None = Field(default=None, max_length=320, pattern=r"^$|^[^@\s]+@[^@\s]+\.[^@\s]+$")
    phone: str | None = Field(default=None, max_length=40, pattern=r"^$|^[0-9+()\-. ]{5,40}$")
    notes: str | None = Field(default=None, max_length=1000)
    notify: bool = True  # email the customer a confirmation (and any forms to sign)
    repeat: Repeat | None = None


class Skipped(BaseModel):
    start: datetime
    reason: str


class TeamBooked(BaseModel):
    created: list[BookingOut]
    skipped: list[Skipped]  # repeats that couldn't be booked (taken, closed...)


@router.post("/bookings", response_model=TeamBooked, status_code=status.HTTP_201_CREATED)
def team_book(business_id: uuid.UUID, data: TeamBookingIn, user: CurrentUser, session: SessionDep, background: BackgroundTasks) -> TeamBooked:
    """Books for a customer, once or repeating every 1-4 weeks. Paid at the visit. Anyone on the team."""
    require_member(session, user, business_id)
    business = _business(session, business_id)
    service = _service(session, business_id, data.service_id)
    if data.start.tzinfo is None:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, "The time needs a time zone")
    email = (data.email or "").strip().lower()
    customer = session.scalar(select(Customer).where(Customer.business_id == business_id, Customer.email == email)) if email else None
    zone = ZoneInfo(business.timezone)
    first = data.start.astimezone(zone)
    starts = [first]
    if data.repeat:
        # Same wall-clock time each week (daylight saving doesn't shift it).
        starts += [datetime.combine(first.date() + timedelta(weeks=data.repeat.every_weeks * i), first.time(), tzinfo=zone)
                   for i in range(1, data.repeat.times)]
    created: list[Booking] = []
    skipped: list[Skipped] = []
    series = uuid.uuid4() if data.repeat else None
    for i, start in enumerate(starts):
        try:
            created.append(book(session, business, service, start, staff_id=data.staff_id, party_size=data.party_size, name=data.name,
                                email=email, phone=(data.phone or "").strip() or None, notes=(data.notes or "").strip() or None,
                                customer_id=customer.id if customer else None, walk_in=True))
            if series:
                created[-1].series_id = series
                session.commit()
        except HTTPException as e:
            session.rollback()
            if i == 0 and not data.repeat:
                raise
            skipped.append(Skipped(start=start, reason=str(e.detail)))
    if not created:
        raise HTTPException(status.HTTP_409_CONFLICT, skipped[0].reason if skipped else "That time isn't available")
    out = booking_out(session, created, business.timezone)
    if email and data.notify:
        url = emails.store_url(session, business)
        for b, o in zip(created, out, strict=True):
            link = waivers.offer(session, business, background if b is created[0] else None, source_kind="booking", source_id=b.id,
                                 subject_kind="service", subject_id=service.id, label=f"{service.name}, {b.starts_at.astimezone(zone):%a %b %-d, %-I:%M %p}",
                                 starts_at=b.starts_at, needed=b.party_size, name=b.name, email=email)
            if link is not None:
                o.waiver_url = waivers.url(session, business, link)
        background.add_task(emails.deliver, emails.booking_email(business.name, url, out[0], "confirmed",
                                                                  series=[o.starts_at for o in out] if len(out) > 1 else None))
    return TeamBooked(created=out, skipped=skipped)


# ---------- Checking out at the visit ----------

class CheckoutIn(BaseModel):
    amount_cents: int = Field(ge=0, le=100_000_000, description="Taken now for the booking (usually what's left after any online payment)")
    tip_cents: int = Field(default=0, ge=0, le=10_000_000)
    method: Literal["cash", "card", "other"]  # card = any card machine
    ref: str | None = Field(default=None, max_length=60)
    receipt: bool = False  # email the customer a receipt


@router.post("/bookings/{booking_id}/checkout", response_model=BookingOut)
def check_out(business_id: uuid.UUID, booking_id: uuid.UUID, data: CheckoutIn, user: CurrentUser, session: SessionDep,
              background: BackgroundTasks) -> BookingOut:
    """Records what the customer paid at the visit (and any tip), and marks it done. Anyone on the team."""
    require_member(session, user, business_id)
    business = _business(session, business_id)
    b = session.scalar(select(Booking).where(Booking.id == booking_id, Booking.business_id == business_id).with_for_update())
    if b is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Booking not found")
    if b.status == "cancelled":
        raise HTTPException(status.HTTP_409_CONFLICT, "This booking was cancelled")
    if b.checked_out_at is not None:
        raise HTTPException(status.HTTP_409_CONFLICT, "Already checked out. Undo it first to change it.")
    b.visit_paid_cents, b.tip_cents, b.visit_method, b.visit_ref = data.amount_cents, data.tip_cents, data.method, (data.ref or "").strip() or None
    b.checked_out_at, b.checked_out_by, b.status = datetime.now(UTC), user.email, "completed"
    session.commit()
    out = booking_out(session, [b], business.timezone)[0]
    if data.receipt and b.email:
        background.add_task(emails.deliver, emails.visit_receipt(business.name, emails.store_url(session, business), out))
    return out


@router.delete("/bookings/{booking_id}/checkout", response_model=BookingOut)
def undo_check_out(business_id: uuid.UUID, booking_id: uuid.UUID, user: CurrentUser, session: SessionDep) -> BookingOut:
    """Clears a checkout entered by mistake (the booking stays done)."""
    require_member(session, user, business_id)
    business = _business(session, business_id)
    b = session.scalar(select(Booking).where(Booking.id == booking_id, Booking.business_id == business_id))
    if b is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Booking not found")
    if b.settled_order_id is not None:
        raise HTTPException(status.HTTP_409_CONFLICT, "This was paid at the Register. Refund or cancel that sale instead.")
    b.visit_paid_cents = b.tip_cents = 0
    b.visit_method = b.visit_ref = b.checked_out_at = b.checked_out_by = None
    session.commit()
    return booking_out(session, [b], business.timezone)[0]



class SeriesCancel(BaseModel):
    notify: bool = True  # email the customer the cancelled dates


@router.post("/bookings/{booking_id}/cancel-following", response_model=list[BookingOut])
def cancel_following(business_id: uuid.UUID, booking_id: uuid.UUID, data: SeriesCancel, user: CurrentUser, session: SessionDep,
                     background: BackgroundTasks) -> list[BookingOut]:
    """Cancels this booking and every later one in its repeating series (e.g. a regular stops
    coming). Earlier ones are kept. Anyone on the team."""
    require_member(session, user, business_id)
    business = _business(session, business_id)
    b = session.scalar(select(Booking).where(Booking.id == booking_id, Booking.business_id == business_id))
    if b is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Booking not found")
    if b.series_id is None:
        raise HTTPException(status.HTTP_409_CONFLICT, "This booking isn't part of a repeating series")
    gone = list(session.scalars(select(Booking).where(Booking.business_id == business_id, Booking.series_id == b.series_id,
                                                      Booking.starts_at >= b.starts_at, Booking.status == "confirmed")
                                .order_by(Booking.starts_at).with_for_update()))
    if not gone:
        raise HTTPException(status.HTTP_409_CONFLICT, "Nothing left to cancel in this series")
    for x in gone:
        x.status = "cancelled"
        packs.give_back(session, x.pack_id, x.pack_credits, f"booking:{x.id}", f"Cancelled: {x.service_name}")
        booking_pay.refund(business, x)
    session.commit()
    for x in gone:
        if x.service_id:
            waitlist.opened(session, business, "class", x.service_id, x.starts_at, None, background)
    out = booking_out(session, gone, business.timezone)
    if data.notify and gone[0].email:
        background.add_task(emails.deliver, emails.booking_email(business.name, emails.store_url(session, business), out[0], "cancelled",
                                                                  series=[o.starts_at for o in out] if len(out) > 1 else None))
    return out
