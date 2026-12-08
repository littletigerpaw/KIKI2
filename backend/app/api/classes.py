"""Class timetables: the week's classes on the store's Schedule page, the team's view with how
many are booked, and cancelling one session (everyone booked is told and gets credits back)."""

import uuid
from datetime import UTC, date, datetime, time, timedelta
from typing import Annotated

from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException, Query, status
from pydantic import BaseModel, Field
from sqlalchemy import func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app import emails, packs, waitlist
from app.api.bookings import booking_out
from app.auth import CurrentUser, require_member
from app.db import get_session
from app.hosts import business_for_host, require_module
from app.models import Booking, Business, ClassCancellation, Service, User, WaitlistEntry
from app.scheduling import day_slots, is_group, zone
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
    waiting: dict[tuple[uuid.UUID, datetime], int] = {}
    if team and services:
        ids = [s.id for s in services]
        for sid, at, n in session.execute(select(Booking.service_id, Booking.starts_at, func.sum(Booking.party_size)).where(
                Booking.service_id.in_(ids), Booking.status == "confirmed", Booking.starts_at >= start, Booking.starts_at < end).group_by(Booking.service_id, Booking.starts_at)):
            booked[(sid, at)] = int(n)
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
                out.append(ClassSession(**base, status="full" if n >= svc.capacity else "open", booked=n, waiting=waiting.get(key, 0)))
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
                                                          Booking.starts_at == data.starts_at, Booking.status == "confirmed")))
    for b in bookings:
        b.status = "cancelled"
        packs.give_back(session, b.pack_id, b.pack_credits, f"booking:{b.id}", f"Class cancelled: {b.service_name}")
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

