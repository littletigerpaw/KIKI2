"""Class timetables: the week's classes on the store's Schedule page, the team's view with how
many are booked, cancelling one session (everyone booked is told and gets credits back), and
the class roster: who's coming, checking people in, no-shows and walk-ins."""

import uuid
from datetime import UTC, date, datetime, time, timedelta
from typing import Annotated, Literal

from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException, Query, status
from pydantic import BaseModel, Field
from sqlalchemy import func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app import booking_pay, emails, packs, waitlist, waivers
from app.api.bookings import booking_out
from app.auth import CurrentUser, require_member
from app.db import get_session
from app.hosts import business_for_host, require_module
from app.models import Booking, Business, ClassCancellation, Customer, Service, User, WaitlistEntry
from app.scheduling import TAKEN, book, day_slots, is_group, zone
from app.staff import cards

router = APIRouter(tags=["class schedule"])
SessionDep = Annotated[Session, Depends(get_session)]
HostQuery = Annotated[str, Query(max_length=253)]
StartQuery = Annotated[date | None, Query(alias="start", description="First day; default today")]
DaysQuery = Annotated[int, Query(ge=1, le=14)]


class Instructor(BaseModel):
    id: uuid.UUID
    name: str
    photo_url: str | None = None


class ClassSession(BaseModel):
    service_id: uuid.UUID
    name: str
    description: str
    starts_at: datetime
    ends_at: datetime
    instructor: Instructor | None
    price_cents: int
    capacity: int
    status: str  # open | full | cancelled
    spots_left: int | None = None  # store
    booked: int | None = None  # team: people booked
    checked_in: int | None = None  # team: people checked in
    waiting: int | None = None  # team: people on the waitlist
    cancel_reason: str | None = None


class Week(BaseModel):
    timezone: str
    waitlist: bool
    sessions: list[ClassSession]


def _timetabled(session: Session, business_id: uuid.UUID) -> list[Service]:
    found = session.scalars(select(Service).where(Service.business_id == business_id, Service.kind == "service", Service.active).order_by(Service.name))
    return [s for s in found if is_group(s) and s.class_times]


def _times(business: Business, service: Service, first: date, days: int) -> list[tuple[datetime, uuid.UUID | None]]:
    """Every timetabled session of this class in these days (local time), with its instructor."""
    tz = zone(business)
    out = []
    for i in range(days):
        d = first + timedelta(days=i)
        for ct in service.class_times:
            if ct["weekday"] == d.weekday():
                out.append((datetime.combine(d, time.fromisoformat(ct["start"]), tzinfo=tz), uuid.UUID(ct["instructor_id"]) if ct.get("instructor_id") else None))
    return out


def _reasons(session: Session, service_ids: list[uuid.UUID], start: datetime, end: datetime) -> dict[tuple[uuid.UUID, datetime], str | None]:
    if not service_ids:
        return {}
    rows = session.execute(select(ClassCancellation.service_id, ClassCancellation.starts_at, ClassCancellation.reason).where(
        ClassCancellation.service_id.in_(service_ids), ClassCancellation.starts_at >= start, ClassCancellation.starts_at <= end))
    return {(sid, at): reason for sid, at, reason in rows}


def _week(session: Session, business: Business, first: date | None, days: int, team: bool) -> Week:
    tz = zone(business)
    first = first or datetime.now(UTC).astimezone(tz).date()
    start = datetime.combine(first, time.min, tzinfo=tz)
    end = start + timedelta(days=days)
    services = _timetabled(session, business.id)
    reasons = _reasons(session, [s.id for s in services], start, end)
    teacher_ids = {uuid.UUID(ct["instructor_id"]) for s in services for ct in s.class_times if ct.get("instructor_id")}
    public = cards(session, business.id, list(teacher_ids)) if teacher_ids else {}
    names = {u.id: u.display_name or u.email.split("@")[0] for u in session.scalars(select(User).where(User.id.in_(teacher_ids)))} if team and teacher_ids else {}

    booked: dict[tuple[uuid.UUID, datetime], int] = {}
    here: dict[tuple[uuid.UUID, datetime], int] = {}
    waiting: dict[tuple[uuid.UUID, datetime], int] = {}
    if team and services:
        ids = [s.id for s in services]
        for sid, at, st, n in session.execute(select(Booking.service_id, Booking.starts_at, Booking.status, func.sum(Booking.party_size)).where(
                Booking.service_id.in_(ids), Booking.status.in_(TAKEN), Booking.starts_at >= start, Booking.starts_at < end)
                .group_by(Booking.service_id, Booking.starts_at, Booking.status)):
            booked[(sid, at)] = booked.get((sid, at), 0) + int(n)
            if st == "completed":
                here[(sid, at)] = int(n)
        for sid, at, n in session.execute(select(WaitlistEntry.service_id, WaitlistEntry.starts_at, func.sum(WaitlistEntry.party_size)).where(
                WaitlistEntry.service_id.in_(ids), WaitlistEntry.status.in_(waitlist.OPEN), WaitlistEntry.starts_at >= start, WaitlistEntry.starts_at < end)
                .group_by(WaitlistEntry.service_id, WaitlistEntry.starts_at)):
            waiting[(sid, at)] = int(n)

    out: list[ClassSession] = []
    for svc in services:
        open_by_day: dict[date, tuple[dict[datetime, int], set[datetime]]] = {}
        for at, teacher in _times(business, svc, first, days):
            key = (svc.id, at)
            instructor = None
            if teacher and (team and teacher in names):
                instructor = Instructor(id=teacher, name=names[teacher])
            elif teacher and teacher in public:
                card = public[teacher]
                instructor = Instructor(id=teacher, name=card.name, photo_url=card.photo_url)
            base = dict(service_id=svc.id, name=svc.name, description=svc.description, starts_at=at, ends_at=at + timedelta(minutes=svc.duration_minutes),
                        instructor=instructor, price_cents=svc.price_cents, capacity=svc.capacity)
            if key in reasons:
                out.append(ClassSession(**base, status="cancelled", cancel_reason=reasons[key], booked=0 if team else None))
                continue
            if team:
                n = booked.get(key, 0)
                out.append(ClassSession(**base, status="full" if n >= svc.capacity else "open", booked=n,
                                       checked_in=here.get(key, 0), waiting=waiting.get(key, 0)))
                continue
            d = at.date()
            if d not in open_by_day:
                full: list[datetime] = []
                slots = day_slots(session, business, svc, d, full=full)
                open_by_day[d] = ({s.start: s.seats_left or 0 for s in slots}, set(full))
            free, full_set = open_by_day[d]
            if at in free:
                out.append(ClassSession(**base, status="open", spots_left=free[at]))
            elif at in full_set:
                out.append(ClassSession(**base, status="full", spots_left=0))
            # else: past, too soon to book, or beyond how far ahead bookings open: not shown
    out.sort(key=lambda c: (c.starts_at, c.name))
    return Week(timezone=business.timezone, waitlist=waitlist.module_on(session, business.id), sessions=out)


@router.get("/shop/schedule", response_model=Week)
def store_schedule(session: SessionDep, host: HostQuery, first: StartQuery = None, days: DaysQuery = 7) -> Week:
    """The class timetable for the store's Schedule page."""
    business, _ = business_for_host(session, host)
    require_module(session, business, "bookings")
    return _week(session, business, first, days, team=False)


@router.get("/businesses/{business_id}/classes", response_model=Week)
def team_schedule(business_id: uuid.UUID, user: CurrentUser, session: SessionDep, first: StartQuery = None, days: DaysQuery = 7) -> Week:
    """This week's classes with how many are booked and waiting."""
    require_member(session, user, business_id)
    business = session.get(Business, business_id)
    assert business is not None
    return _week(session, business, first, days, team=True)


class CancelIn(BaseModel):
    service_id: uuid.UUID
    starts_at: datetime
    reason: str | None = Field(default=None, max_length=300, description="Told to everyone booked, e.g. 'Ana is unwell'")


def _class(session: Session, business_id: uuid.UUID, service_id: uuid.UUID) -> Service:
    svc = session.scalar(select(Service).where(Service.id == service_id, Service.business_id == business_id))
    if svc is None or not is_group(svc):
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Class not found")
    return svc


@router.post("/businesses/{business_id}/classes/cancel", response_model=Week)
def cancel_session(business_id: uuid.UUID, data: CancelIn, user: CurrentUser, session: SessionDep, background: BackgroundTasks) -> Week:
    """Cancels one session of a class: everyone booked is emailed and gets class pack credits back,
    and its waitlist ends. Owners and admins."""
    require_member(session, user, business_id, minimum_role="admin")
    business = session.get(Business, business_id)
    assert business is not None
    if data.starts_at.tzinfo is None:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, "The time needs a time zone")
    if data.starts_at <= datetime.now(UTC):
        raise HTTPException(status.HTTP_409_CONFLICT, "This class has already started")
    svc = _class(session, business_id, data.service_id)
    reason = (data.reason or "").strip() or None
    session.add(ClassCancellation(business_id=business_id, service_id=svc.id, starts_at=data.starts_at, reason=reason, by_email=user.email))
    try:
        session.flush()
    except IntegrityError:
        session.rollback()
        raise HTTPException(status.HTTP_409_CONFLICT, "This class is already cancelled") from None
    bookings = list(session.scalars(select(Booking).where(Booking.business_id == business_id, Booking.service_id == svc.id,
                                                          Booking.starts_at == data.starts_at, Booking.status.in_(TAKEN))))
    for b in bookings:
        b.status = "cancelled"
        packs.give_back(session, b.pack_id, b.pack_credits, f"booking:{b.id}", f"Class cancelled: {b.service_name}")
        booking_pay.refund(business, b)
    for e in session.scalars(select(WaitlistEntry).where(WaitlistEntry.service_id == svc.id, WaitlistEntry.starts_at == data.starts_at,
                                                         WaitlistEntry.status.in_(waitlist.OPEN))):
        e.status = "removed"
    session.commit()
    url = emails.store_url(session, business)
    for out, b in zip(booking_out(session, bookings, business.timezone, full_names=False), bookings, strict=True):
        background.add_task(emails.deliver, emails.class_cancelled(business.name, url, out, reason, b.pack_credits))
    return _week(session, business, data.starts_at.astimezone(zone(business)).date(), 1, team=True)


@router.delete("/businesses/{business_id}/classes/cancel", response_model=Week)
def restore_session(business_id: uuid.UUID, user: CurrentUser, session: SessionDep,
                    service_id: Annotated[uuid.UUID, Query()], starts_at: Annotated[datetime, Query()]) -> Week:
    """Puts a cancelled session back on the timetable (people who were booked need to book again)."""
    require_member(session, user, business_id, minimum_role="admin")
    business = session.get(Business, business_id)
    assert business is not None
    found = session.scalar(select(ClassCancellation).where(ClassCancellation.business_id == business_id, ClassCancellation.service_id == service_id,
                                                           ClassCancellation.starts_at == starts_at))
    if found is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "That class isn't cancelled")
    session.delete(found)
    session.commit()
    return _week(session, business, starts_at.astimezone(zone(business)).date(), 1, team=True)



# ---------- Roster: who's coming, check-in, no-shows, walk-ins ----------

class WaiverState(BaseModel):
    signed: int
    needed: int
    url: str  # open it on the desk tablet to sign there


class RosterPerson(BaseModel):
    booking_id: uuid.UUID
    name: str
    email: str
    phone: str | None
    notes: str | None
    party_size: int
    status: str  # confirmed (not here yet) | completed (checked in) | no_show
    pack_credits: int  # paid with class pack credits; otherwise pays price_cents at the desk
    price_cents: int
    visits: int  # classes and appointments they've come to before this one
    waiver: WaiverState | None  # None: no forms needed


class Waiting(BaseModel):
    name: str
    party_size: int
    status: str  # waiting | offered


class Roster(BaseModel):
    service_id: uuid.UUID
    name: str
    starts_at: datetime
    ends_at: datetime
    capacity: int
    instructor: str | None
    cancelled: bool
    booked: int
    checked_in: int
    people: list[RosterPerson]
    waiting: list[Waiting]


def _roster(session: Session, business: Business, svc: Service, starts_at: datetime) -> Roster:
    at = starts_at.astimezone(zone(business))
    bookings = list(session.scalars(select(Booking).where(Booking.business_id == business.id, Booking.service_id == svc.id,
                                                          Booking.starts_at == at, Booking.status.in_(TAKEN)).order_by(Booking.name)))
    emails_ = list({b.email for b in bookings if b.email})
    visits = dict(session.execute(select(Booking.email, func.count()).where(
        Booking.business_id == business.id, Booking.email.in_(emails_), Booking.status == "completed", Booking.starts_at < at).group_by(Booking.email)).all()) if emails_ else {}
    people = []
    for b in bookings:
        link = waivers.link_for(session, business.id, "booking", b.id)
        waiver = WaiverState(signed=waivers.signed_count(session, link), needed=link.needed, url=waivers.url(session, business, link)) if link else None
        people.append(RosterPerson(booking_id=b.id, name=b.name, email=b.email, phone=b.phone, notes=b.notes, party_size=b.party_size, status=b.status,
                                   pack_credits=b.pack_credits, price_cents=b.price_cents, visits=visits.get(b.email, 0), waiver=waiver))
    teacher = next((uuid.UUID(ct["instructor_id"]) for ct in svc.class_times or []
                    if ct.get("instructor_id") and ct["weekday"] == at.weekday() and time.fromisoformat(ct["start"]) == at.time().replace(tzinfo=None)), None)
    if teacher is None and bookings and bookings[0].staff_user_id:
        teacher = bookings[0].staff_user_id
    user = session.get(User, teacher) if teacher else None
    line = list(session.scalars(select(WaitlistEntry).where(WaitlistEntry.service_id == svc.id, WaitlistEntry.starts_at == at,
                                                            WaitlistEntry.status.in_(waitlist.OPEN)).order_by(WaitlistEntry.created_at)))
    cancelled = session.scalar(select(ClassCancellation.id).where(ClassCancellation.service_id == svc.id, ClassCancellation.starts_at == at)) is not None
    return Roster(
        service_id=svc.id, name=svc.name, starts_at=at, ends_at=at + timedelta(minutes=svc.duration_minutes), capacity=svc.capacity,
        instructor=(user.display_name or user.email.split("@")[0]) if user else None, cancelled=cancelled,
        booked=sum(b.party_size for b in bookings), checked_in=sum(b.party_size for b in bookings if b.status == "completed"),
        people=people, waiting=[Waiting(name=e.name, party_size=e.party_size, status=e.status) for e in line],
    )


def _aware(starts_at: datetime) -> datetime:
    if starts_at.tzinfo is None:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, "The time needs a time zone")
    return starts_at


@router.get("/businesses/{business_id}/classes/roster", response_model=Roster)
def roster(business_id: uuid.UUID, user: CurrentUser, session: SessionDep,
           service_id: Annotated[uuid.UUID, Query()], starts_at: Annotated[datetime, Query()]) -> Roster:
    """Everyone booked into one class, for checking people in."""
    require_member(session, user, business_id)
    business = session.get(Business, business_id)
    assert business is not None
    return _roster(session, business, _class(session, business_id, service_id), _aware(starts_at))


class AttendanceIn(BaseModel):
    service_id: uuid.UUID
    starts_at: datetime
    status: Literal["completed", "no_show"]


@router.post("/businesses/{business_id}/classes/attendance", response_model=Roster)
def mark_rest(business_id: uuid.UUID, data: AttendanceIn, user: CurrentUser, session: SessionDep) -> Roster:
    """Checks in everyone not marked yet, or (once the class has started) marks them no-shows.
    One person at a time is PATCH /bookings/{id}."""
    require_member(session, user, business_id)
    business = session.get(Business, business_id)
    assert business is not None
    svc = _class(session, business_id, data.service_id)
    at = _aware(data.starts_at)
    if data.status == "no_show" and at > datetime.now(UTC):
        raise HTTPException(status.HTTP_409_CONFLICT, "No-shows can be marked once the class has started")
    for b in session.scalars(select(Booking).where(Booking.business_id == business_id, Booking.service_id == svc.id,
                                                   Booking.starts_at == at, Booking.status == "confirmed")):
        b.status = data.status
    session.commit()
    return _roster(session, business, svc, at)


class WalkInIn(BaseModel):
    service_id: uuid.UUID
    starts_at: datetime
    name: str = Field(min_length=1, max_length=120)
    email: str | None = Field(default=None, max_length=320, pattern=r"^$|^[^@\s]+@[^@\s]+\.[^@\s]+$")
    phone: str | None = Field(default=None, max_length=40)
    party_size: int = Field(default=1, ge=1, le=20)
    use_pack: bool = False  # pay with their class pack (the one expiring soonest)
    check_in: bool = True


@router.post("/businesses/{business_id}/classes/walk-in", response_model=Roster, status_code=status.HTTP_201_CREATED)
def walk_in(business_id: uuid.UUID, data: WalkInIn, user: CurrentUser, session: SessionDep, background: BackgroundTasks) -> Roster:
    """Adds someone at the desk, up until the class ends (the booking notice period doesn't apply)."""
    require_member(session, user, business_id)
    business = session.get(Business, business_id)
    assert business is not None
    svc = _class(session, business_id, data.service_id)
    at = _aware(data.starts_at)
    email = (data.email or "").strip().lower()
    customer = session.scalar(select(Customer).where(Customer.business_id == business_id, Customer.email == email)) if email else None
    entry = pack_id = None
    if data.use_pack:
        found = packs.for_use(session, business_id, customer.id, "service", svc.id) if customer else []
        if not found:
            raise HTTPException(status.HTTP_409_CONFLICT, f"{data.name.strip()} has no class pack with credits for this class"
                                + ("" if email else ". Add their email to find it"))
        pack_id = found[0].id
        when = at.astimezone(zone(business)).strftime("%a %b %-d, %-I:%M %p")
        _, entry = packs.use(session, business_id, customer.id if customer else None, pack_id, "service", svc.id, data.party_size, f"{svc.name}, {when} (at the desk)")
    b = book(session, business, svc, at, staff_id=None, party_size=data.party_size, name=data.name, email=email, phone=data.phone or None,
             notes=None, customer_id=customer.id if customer else None, walk_in=True)
    if entry is not None:
        b.pack_id, b.pack_credits, entry.ref = pack_id, data.party_size, f"booking:{b.id}"
    if data.check_in:
        b.status = "completed"
    session.commit()
    if email:
        waivers.offer(session, business, background, source_kind="booking", source_id=b.id, subject_kind="service", subject_id=svc.id,
                      label=f"{svc.name}, {at.astimezone(zone(business)).strftime('%a %b %-d, %-I:%M %p')}", starts_at=b.starts_at,
                      needed=b.party_size, name=b.name, email=email)
    return _roster(session, business, svc, at)
