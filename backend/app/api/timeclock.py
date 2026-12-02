"""Time clock: team members punch in and out; managers (owners and admins) see everyone's
hours for payroll and can fix mistakes. Every fix records who made it and when.

Staff only ever see their own hours, and never pay rates.
"""

import uuid
from datetime import UTC, date, datetime, timedelta
from typing import Annotated
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

from fastapi import APIRouter, Depends, HTTPException, Query, status
from pydantic import BaseModel, Field, model_validator
from sqlalchemy import or_, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.auth import ROLE_RANK, CurrentUser, require_member
from app.db import get_session
from app.models import Membership, TimeEntry, User

router = APIRouter(prefix="/businesses/{business_id}/timeclock", tags=["time clock"])
SessionDep = Annotated[Session, Depends(get_session)]
TzQuery = Annotated[str, Query(max_length=64, description="The viewer's time zone, e.g. America/Chicago")]

MAX_RANGE_DAYS = 92
CLOCK_SKEW = timedelta(minutes=5)  # how far in the future a manual time may be


# ---------- Shapes ----------

class Entry(BaseModel):
    id: uuid.UUID
    user_id: uuid.UUID
    name: str
    clock_in: datetime
    clock_out: datetime | None
    minutes: int  # the whole shift (an open shift counts up to now)
    note: str | None
    edited_at: datetime | None
    edited_by_name: str | None


class MyClock(BaseModel):
    open_entry: Entry | None
    today_minutes: int
    week_minutes: int
    recent: list[Entry]


class PunchIn(BaseModel):
    note: str | None = Field(default=None, max_length=300)


class PersonHours(BaseModel):
    user_id: uuid.UUID
    name: str
    email: str
    role: str | None  # None = no longer on the team
    minutes: int
    on_clock: bool
    pay_rate_cents: int | None = None  # managers only
    est_pay_cents: int | None = None  # managers only


class Timesheet(BaseModel):
    start: date
    end: date
    people: list[PersonHours]
    entries: list[Entry]


class EntryIn(BaseModel):
    clock_in: datetime
    clock_out: datetime | None = None
    note: str | None = Field(default=None, max_length=300)

    @model_validator(mode="after")
    def _check(self) -> "EntryIn":
        if self.clock_in.tzinfo is None or (self.clock_out and self.clock_out.tzinfo is None):
            raise ValueError("Times need a time zone")
        if self.clock_out and self.clock_out <= self.clock_in:
            raise ValueError("Punch out must be after punch in")
        now = datetime.now(UTC) + CLOCK_SKEW
        if self.clock_in > now or (self.clock_out and self.clock_out > now):
            raise ValueError("Times can't be in the future")
        return self


class NewEntry(EntryIn):
    user_id: uuid.UUID


# ---------- Helpers ----------

def _zone(tz: str) -> ZoneInfo:
    try:
        return ZoneInfo(tz)
    except (ZoneInfoNotFoundError, ValueError):
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, "Unknown time zone") from None


def _minutes(entry: TimeEntry, start: datetime | None = None, end: datetime | None = None) -> int:
    """Whole minutes worked, optionally only the part inside [start, end)."""
    begin = max(entry.clock_in, start) if start else entry.clock_in
    finish = entry.clock_out or datetime.now(UTC)
    if end:
        finish = min(finish, end)
    return max(int((finish - begin).total_seconds() // 60), 0)


def _names(session: Session, ids: set[uuid.UUID]) -> dict[uuid.UUID, User]:
    return {u.id: u for u in session.scalars(select(User).where(User.id.in_(ids)))} if ids else {}


def _entries_out(session: Session, entries: list[TimeEntry]) -> list[Entry]:
    people = _names(session, {e.user_id for e in entries} | {e.edited_by for e in entries if e.edited_by})

    def name(user_id: uuid.UUID | None) -> str | None:
        user = people.get(user_id) if user_id else None
        return (user.display_name or user.email) if user else None

    return [
        Entry(
            id=e.id,
            user_id=e.user_id,
            name=name(e.user_id) or "Former team member",
            clock_in=e.clock_in,
            clock_out=e.clock_out,
            minutes=_minutes(e),
            note=e.note,
            edited_at=e.edited_at,
            edited_by_name=name(e.edited_by),
        )
        for e in entries
    ]


def _open_entry(session: Session, business_id: uuid.UUID, user_id: uuid.UUID) -> TimeEntry | None:
    return session.scalar(
        select(TimeEntry).where(
            TimeEntry.business_id == business_id, TimeEntry.user_id == user_id, TimeEntry.clock_out.is_(None)
        )
    )


def _overlapping(session: Session, business_id: uuid.UUID, user_id: uuid.UUID, data: EntryIn, skip: uuid.UUID | None) -> bool:
    finish = data.clock_out or datetime.now(UTC)
    query = select(TimeEntry.id).where(
        TimeEntry.business_id == business_id,
        TimeEntry.user_id == user_id,
        TimeEntry.clock_in < finish,
        or_(TimeEntry.clock_out.is_(None), TimeEntry.clock_out > data.clock_in),
    )
    if skip:
        query = query.where(TimeEntry.id != skip)
    return session.scalar(query.limit(1)) is not None


def _save(session: Session) -> None:
    try:
        session.commit()
    except IntegrityError:
        session.rollback()
        raise HTTPException(status.HTTP_409_CONFLICT, "That person already has an open shift") from None


# ---------- Punching in and out (everyone on the team) ----------

@router.get("/me", response_model=MyClock)
def my_clock(business_id: uuid.UUID, user: CurrentUser, session: SessionDep, tz: TzQuery = "UTC") -> MyClock:
    """Am I on the clock, and how many hours have I worked today and this week (Monday to Sunday)?"""
    require_member(session, user, business_id)
    zone = _zone(tz)
    today = datetime.now(zone).date()
    day_start = datetime.combine(today, datetime.min.time(), tzinfo=zone)
    week_start = day_start - timedelta(days=today.weekday())
    mine = TimeEntry.business_id == business_id, TimeEntry.user_id == user.id
    this_week = list(
        session.scalars(
            select(TimeEntry).where(*mine, or_(TimeEntry.clock_out.is_(None), TimeEntry.clock_out > week_start))
        )
    )
    recent = list(session.scalars(select(TimeEntry).where(*mine).order_by(TimeEntry.clock_in.desc()).limit(10)))
    open_entry = _open_entry(session, business_id, user.id)
    return MyClock(
        open_entry=_entries_out(session, [open_entry])[0] if open_entry else None,
        today_minutes=sum(_minutes(e, day_start) for e in this_week),
        week_minutes=sum(_minutes(e, week_start) for e in this_week),
        recent=_entries_out(session, recent),
    )


@router.post("/punch-in", status_code=status.HTTP_201_CREATED, response_model=Entry)
def punch_in(business_id: uuid.UUID, data: PunchIn, user: CurrentUser, session: SessionDep) -> Entry:
    require_member(session, user, business_id)
    if _open_entry(session, business_id, user.id):
        raise HTTPException(status.HTTP_409_CONFLICT, "You're already punched in")
    entry = TimeEntry(business_id=business_id, user_id=user.id, clock_in=datetime.now(UTC), note=data.note)
    session.add(entry)
    _save(session)
    return _entries_out(session, [entry])[0]


@router.post("/punch-out", response_model=Entry)
def punch_out(business_id: uuid.UUID, data: PunchIn, user: CurrentUser, session: SessionDep) -> Entry:
    require_member(session, user, business_id)
    entry = _open_entry(session, business_id, user.id)
    if entry is None:
        raise HTTPException(status.HTTP_409_CONFLICT, "You're not punched in")
    entry.clock_out = max(datetime.now(UTC), entry.clock_in + timedelta(seconds=1))
    if data.note:
        entry.note = f"{entry.note} · {data.note}" if entry.note else data.note
    session.commit()
    return _entries_out(session, [entry])[0]


# ---------- Timesheets (managers see everyone; staff see themselves) ----------

@router.get("/timesheet", response_model=Timesheet)
def timesheet(
    business_id: uuid.UUID,
    user: CurrentUser,
    session: SessionDep,
    start: Annotated[date, Query(description="First day, in the viewer's time zone")],
    end: Annotated[date, Query(description="Last day (included)")],
    tz: TzQuery = "UTC",
) -> Timesheet:
    me = require_member(session, user, business_id)
    manager = ROLE_RANK[me.role] >= ROLE_RANK["admin"]
    if end < start or (end - start).days >= MAX_RANGE_DAYS:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, f"Choose up to {MAX_RANGE_DAYS} days, ending after the start")
    zone = _zone(tz)
    since = datetime.combine(start, datetime.min.time(), tzinfo=zone)
    until = datetime.combine(end + timedelta(days=1), datetime.min.time(), tzinfo=zone)

    query = select(TimeEntry).where(
        TimeEntry.business_id == business_id,
        TimeEntry.clock_in < until,
        or_(TimeEntry.clock_out.is_(None), TimeEntry.clock_out > since),
    )
    if not manager:
        query = query.where(TimeEntry.user_id == user.id)
    entries = list(session.scalars(query.order_by(TimeEntry.clock_in.desc())))

    members = {m.user_id: m for m in session.scalars(select(Membership).where(Membership.business_id == business_id))}
    shown_ids = set(members) if manager else {user.id}
    shown_ids |= {e.user_id for e in entries}
    people = _names(session, shown_ids)

    rows: list[PersonHours] = []
    for user_id in shown_ids:
        person = people.get(user_id)
        if person is None:
            continue
        membership = members.get(user_id)
        mine = [e for e in entries if e.user_id == user_id]
        minutes = sum(_minutes(e, since, until) for e in mine)
        rate = membership.pay_rate_cents if membership else None
        rows.append(
            PersonHours(
                user_id=user_id,
                name=person.display_name or person.email,
                email=person.email,
                role=membership.role if membership else None,
                minutes=minutes,
                on_clock=any(e.clock_out is None for e in mine),
                pay_rate_cents=rate if manager else None,
                est_pay_cents=(minutes * rate + 30) // 60 if manager and rate is not None else None,
            )
        )
    rows.sort(key=lambda r: (r.role is None, -r.minutes, r.name.lower()))

    shown = _entries_out(session, entries)
    for out, entry in zip(shown, entries, strict=True):
        out.minutes = _minutes(entry, since, until)  # only the part inside the period counts here
    return Timesheet(start=start, end=end, people=rows, entries=shown)


# ---------- Fixing the record (managers) ----------

def _entry(session: Session, business_id: uuid.UUID, entry_id: uuid.UUID) -> TimeEntry:
    entry = session.scalar(select(TimeEntry).where(TimeEntry.id == entry_id, TimeEntry.business_id == business_id))
    if entry is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Shift not found")
    return entry


@router.post("/entries", status_code=status.HTTP_201_CREATED, response_model=Entry)
def add_entry(business_id: uuid.UUID, data: NewEntry, user: CurrentUser, session: SessionDep) -> Entry:
    """Adds a shift someone forgot to punch."""
    require_member(session, user, business_id, minimum_role="admin")
    if session.scalar(select(Membership).where(Membership.business_id == business_id, Membership.user_id == data.user_id)) is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "That person isn't on this team")
    if _overlapping(session, business_id, data.user_id, data, None):
        raise HTTPException(status.HTTP_409_CONFLICT, "This overlaps another shift for the same person")
    entry = TimeEntry(
        business_id=business_id,
        user_id=data.user_id,
        clock_in=data.clock_in,
        clock_out=data.clock_out,
        note=data.note,
        edited_by=user.id,
        edited_at=datetime.now(UTC),
    )
    session.add(entry)
    _save(session)
    return _entries_out(session, [entry])[0]


@router.put("/entries/{entry_id}", response_model=Entry)
def fix_entry(business_id: uuid.UUID, entry_id: uuid.UUID, data: EntryIn, user: CurrentUser, session: SessionDep) -> Entry:
    """Corrects a shift's times or note (for example, a forgotten punch-out)."""
    require_member(session, user, business_id, minimum_role="admin")
    entry = _entry(session, business_id, entry_id)
    if _overlapping(session, business_id, entry.user_id, data, entry.id):
        raise HTTPException(status.HTTP_409_CONFLICT, "This overlaps another shift for the same person")
    entry.clock_in, entry.clock_out, entry.note = data.clock_in, data.clock_out, data.note
    entry.edited_by, entry.edited_at = user.id, datetime.now(UTC)
    _save(session)
    return _entries_out(session, [entry])[0]


@router.delete("/entries/{entry_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_entry(business_id: uuid.UUID, entry_id: uuid.UUID, user: CurrentUser, session: SessionDep) -> None:
    require_member(session, user, business_id, minimum_role="admin")
    session.delete(_entry(session, business_id, entry_id))
    session.commit()
