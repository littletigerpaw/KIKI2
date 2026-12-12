"""Tours & trips from the dashboard: the tours themselves and their departure dates.

Owners and admins create tours and schedule departures; everyone on the team sees them and
works the passenger lists (see tickets.py).
"""

import uuid
from datetime import UTC, date, datetime, time, timedelta
from decimal import Decimal
from typing import Annotated, Literal
from zoneinfo import ZoneInfo

from fastapi import APIRouter, Depends, HTTPException, Query, status
from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.auth import CurrentUser, require_member
from app.db import get_session
from app.models import Business, TicketSession, Tour
from app.schemas import URL_PATTERN
from app.live import departure_id, fetch
from app.suppliers import PLATFORMS, adapter
from app.ticketing import TicketType, check_types, seats_left, sold

router = APIRouter(prefix="/businesses/{business_id}", tags=["tours"])
SessionDep = Annotated[Session, Depends(get_session)]
MAX_DEPARTURES_AT_ONCE = 400


class Stop(BaseModel):
    title: str = Field(min_length=1, max_length=120)
    details: str = Field(default="", max_length=2000)


def _clean_list(v: list[str]) -> list[str]:
    return list(dict.fromkeys(x.strip() for x in v if x.strip()))


class TourIn(BaseModel):
    name: str = Field(min_length=1, max_length=160)
    summary: str = Field(default="", max_length=300)
    description: str = Field(default="", max_length=8000)
    itinerary: list[Stop] = Field(default=[], max_length=60)
    duration_minutes: int = Field(ge=15, le=60 * 24 * 60, description="Up to 60 days")
    meeting_point: str | None = Field(default=None, max_length=300)
    includes: list[Annotated[str, Field(max_length=100)]] = Field(default=[], max_length=30)
    excludes: list[Annotated[str, Field(max_length=100)]] = Field(default=[], max_length=30)
    bring: list[Annotated[str, Field(max_length=100)]] = Field(default=[], max_length=30)
    languages: list[Annotated[str, Field(max_length=40)]] = Field(default=[], max_length=15)
    difficulty: Literal["easy", "moderate", "challenging"] | None = None
    min_age: int | None = Field(default=None, ge=0, le=99)
    images: list[Annotated[str, Field(max_length=2000, pattern=URL_PATTERN)]] = Field(default=[], max_length=30)
    ticket_types: list[TicketType] = Field(max_length=10)
    max_per_order: int = Field(default=10, ge=1, le=500)
    cancel_hours: int = Field(default=24, ge=0, le=24 * 60)
    active: bool = True
    # A partner-operated tour (booked on this site; the business books it with the operator)
    operator_name: str | None = Field(default=None, max_length=120, description="Empty = your own tour")
    supplier: Literal["fareharbor", "viator", "bokun", "rezdy", "peek", "direct", "test"] | None = None
    supplier_ref: str | None = Field(default=None, max_length=500, description="Their product link or id (team only)")
    commission_percent: Decimal | None = Field(default=None, ge=0, le=100, decimal_places=2)
    booking_mode: Literal["instant", "request", "live"] = "instant"
    confirm_hours: int = Field(default=24, ge=1, le=24 * 14)
    fallback_to_request: bool = Field(default=False, description="Live tours: take requests while the operator's system is down")

    @model_validator(mode="after")
    def _partner(self) -> "TourIn":
        self.operator_name = (self.operator_name or "").strip() or None
        if self.operator_name is None:  # your own tour: no supplier details, always instant
            self.supplier = self.supplier_ref = self.commission_percent = None
            self.booking_mode = "instant"
        if self.booking_mode == "live":
            if adapter(self.supplier) is None:
                raise ValueError(f"{PLATFORMS.get(self.supplier or '', ('That platform', ''))[0]} isn't connected to KIKI yet, so live booking isn't available")
            if not (self.supplier_ref or "").strip():
                raise ValueError("Enter the tour's product ID in the operator's system")
            self.supplier_ref = (self.supplier_ref or "").strip()
        return self

    @field_validator("includes", "excludes", "bring", "languages")
    @classmethod
    def _lists(cls, v: list[str]) -> list[str]:
        return _clean_list(v)

    @field_validator("ticket_types")
    @classmethod
    def _types(cls, v: list[TicketType]) -> list[TicketType]:
        return check_types(v)


class TourOut(TourIn):
    model_config = ConfigDict(from_attributes=True)
    id: uuid.UUID
    next_departure: datetime | None = None


class SessionOut(BaseModel):
    id: uuid.UUID
    starts_at: datetime
    ends_at: datetime
    capacity: int
    status: str
    note: str | None
    sold: int
    left: int
    left_by_type: dict[str, int]
    term_id: uuid.UUID | None = None  # courses: the term this class belongs to
    classes: int | None = None  # courses on the store: how many classes the term has
    last_at: datetime | None = None  # ...and when the last one is


class DepartureIn(BaseModel):
    starts_at: datetime
    capacity: int = Field(ge=1, le=100_000)
    note: str | None = Field(default=None, max_length=300)

    @model_validator(mode="after")
    def _zone(self) -> "DepartureIn":
        if self.starts_at.tzinfo is None:
            raise ValueError("The time needs a time zone")
        return self


class RepeatIn(BaseModel):
    """Departures on chosen weekdays at chosen times, between two dates (business time zone)."""

    first_day: date
    last_day: date
    weekdays: list[int] = Field(min_length=1, max_length=7, description="0 = Monday")
    times: list[time] = Field(min_length=1, max_length=12)
    capacity: int = Field(ge=1, le=100_000)
    note: str | None = Field(default=None, max_length=300)

    @model_validator(mode="after")
    def _check(self) -> "RepeatIn":
        if self.last_day < self.first_day or (self.last_day - self.first_day).days > 366:
            raise ValueError("Choose up to a year, ending after it starts")
        if any(d < 0 or d > 6 for d in self.weekdays):
            raise ValueError("Weekdays are 0 (Monday) to 6 (Sunday)")
        return self


class CapacityIn(BaseModel):
    capacity: int = Field(ge=1, le=100_000)
    note: str | None = Field(default=None, max_length=300)


def _tour(session: Session, business_id: uuid.UUID, tour_id: uuid.UUID) -> Tour:
    tour = session.scalar(select(Tour).where(Tour.id == tour_id, Tour.business_id == business_id))
    if tour is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Tour not found")
    return tour


def sessions_out(session: Session, found: list[TicketSession], types: list[TicketType]) -> list[SessionOut]:
    counts = sold(session, [s.id for s in found])
    out = []
    for s in found:
        left, by_type = seats_left(s, types, counts[s.id])
        out.append(
            SessionOut(id=s.id, starts_at=s.starts_at, ends_at=s.ends_at, capacity=s.capacity, status=s.status, note=s.note,
                       sold=counts[s.id][""] - counts[s.id].get("held", 0), left=left if s.status == "scheduled" else 0, left_by_type=by_type,
                       term_id=s.term_id)
        )
    return out


def _types(tour: Tour) -> list[TicketType]:
    return [TicketType.model_validate(t) for t in tour.ticket_types]


# ---------- Tours ----------

@router.get("/tours", response_model=list[TourOut])
def list_tours(business_id: uuid.UUID, user: CurrentUser, session: SessionDep) -> list[TourOut]:
    require_member(session, user, business_id)
    tours = list(session.scalars(select(Tour).where(Tour.business_id == business_id).order_by(Tour.created_at)))
    now = datetime.now(UTC)
    out = []
    for t in tours:
        nxt = session.scalar(
            select(TicketSession.starts_at).where(TicketSession.parent_id == t.id, TicketSession.status == "scheduled", TicketSession.starts_at > now)
            .order_by(TicketSession.starts_at).limit(1)
        )
        item = TourOut.model_validate(t)
        item.next_departure = nxt
        out.append(item)
    return out


@router.post("/tours", status_code=status.HTTP_201_CREATED, response_model=TourOut)
def add_tour(business_id: uuid.UUID, data: TourIn, user: CurrentUser, session: SessionDep) -> Tour:
    require_member(session, user, business_id, minimum_role="admin")
    tour = Tour(business_id=business_id, **data.model_dump(mode="json"))
    session.add(tour)
    session.commit()
    return tour


@router.put("/tours/{tour_id}", response_model=TourOut)
def edit_tour(business_id: uuid.UUID, tour_id: uuid.UUID, data: TourIn, user: CurrentUser, session: SessionDep) -> Tour:
    """Changes apply to new bookings; tickets already sold keep their price."""
    require_member(session, user, business_id, minimum_role="admin")
    tour = _tour(session, business_id, tour_id)
    for key, value in data.model_dump(mode="json").items():
        setattr(tour, key, value)
    session.commit()
    return tour


@router.delete("/tours/{tour_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_tour(business_id: uuid.UUID, tour_id: uuid.UUID, user: CurrentUser, session: SessionDep) -> None:
    """Only possible with no upcoming bookings; otherwise hide it (switch it off) instead."""
    require_member(session, user, business_id, minimum_role="admin")
    tour = _tour(session, business_id, tour_id)
    upcoming = [s.id for s in session.scalars(select(TicketSession).where(TicketSession.parent_id == tour.id, TicketSession.starts_at > datetime.now(UTC)))]
    if any(c[""] for c in sold(session, upcoming).values()):
        raise HTTPException(status.HTTP_409_CONFLICT, "This tour has upcoming bookings. Switch it off instead, or cancel those dates first.")
    for s in session.scalars(select(TicketSession).where(TicketSession.parent_id == tour.id)):
        session.delete(s)
    session.delete(tour)
    session.commit()


# ---------- Departures ----------

@router.get("/tours/{tour_id}/departures", response_model=list[SessionOut])
def departures(
    business_id: uuid.UUID,
    tour_id: uuid.UUID,
    user: CurrentUser,
    session: SessionDep,
    past: Annotated[bool, Query(description="Include the last 30 days")] = False,
) -> list[SessionOut]:
    require_member(session, user, business_id)
    tour = _tour(session, business_id, tour_id)
    if tour.booking_mode == "live":
        return live_departures(session, business_id, tour)
    since = datetime.now(UTC) - (timedelta(days=30) if past else timedelta(hours=12))
    found = list(
        session.scalars(
            select(TicketSession).where(TicketSession.parent_id == tour.id, TicketSession.starts_at >= since).order_by(TicketSession.starts_at).limit(500)
        )
    )
    return sessions_out(session, found, _types(tour))


@router.post("/tours/{tour_id}/departures", status_code=status.HTTP_201_CREATED, response_model=list[SessionOut])
def add_departures(
    business_id: uuid.UUID, tour_id: uuid.UUID, data: DepartureIn | RepeatIn, user: CurrentUser, session: SessionDep
) -> list[SessionOut]:
    """One departure, or a repeating schedule (e.g. Tue, Thu, Sat at 9:00 and 14:00 all summer)."""
    require_member(session, user, business_id, minimum_role="admin")
    tour = _tour(session, business_id, tour_id)
    business = session.get(Business, business_id)
    assert business is not None
    created = create_sessions(session, business, "tour", tour.id, tour.duration_minutes, data)
    return sessions_out(session, created, _types(tour))


def create_sessions(session: Session, business: Business, kind: str, parent_id: uuid.UUID, minutes: int, data: DepartureIn | RepeatIn,
                    term: bool = False) -> list[TicketSession]:
    """Adds one date or a repeating schedule for a tour or an event (never the same start twice).
    `term`: a course's dates added together become one term (enrolled in as a whole)."""
    length = timedelta(minutes=minutes)
    if isinstance(data, DepartureIn):
        starts = [data.starts_at]
    else:
        tz = ZoneInfo(business.timezone)
        starts = [
            datetime.combine(data.first_day + timedelta(days=i), t, tzinfo=tz)
            for i in range((data.last_day - data.first_day).days + 1)
            if (data.first_day + timedelta(days=i)).weekday() in data.weekdays
            for t in sorted(set(data.times))
        ]
    now = datetime.now(UTC)
    starts = [s for s in starts if s > now]
    if not starts:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, "No future dates match")
    if len(starts) > MAX_DEPARTURES_AT_ONCE:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, f"That's {len(starts)} dates; add up to {MAX_DEPARTURES_AT_ONCE} at a time")
    existing = set(session.scalars(select(TicketSession.starts_at).where(TicketSession.parent_id == parent_id, TicketSession.status == "scheduled")))
    term_id = uuid.uuid4() if term else None
    created = [
        TicketSession(business_id=business.id, kind=kind, parent_id=parent_id, starts_at=s, ends_at=s + length, capacity=data.capacity, note=data.note,
                      term_id=term_id)
        for s in starts
        if s not in existing
    ]
    session.add_all(created)
    session.commit()
    return created


@router.patch("/departures/{session_id}", response_model=SessionOut)
def edit_departure(business_id: uuid.UUID, session_id: uuid.UUID, data: CapacityIn, user: CurrentUser, session: SessionDep) -> SessionOut:
    """Change seats or the team note. Seats can't go below what's already sold."""
    require_member(session, user, business_id, minimum_role="admin")
    sess = session.scalar(select(TicketSession).where(TicketSession.id == session_id, TicketSession.business_id == business_id, TicketSession.kind == "tour"))
    if sess is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Departure not found")
    taken = sold(session, [sess.id])[sess.id][""]
    if data.capacity < taken:
        raise HTTPException(status.HTTP_409_CONFLICT, f"{taken} seats are already sold")
    sess.capacity, sess.note = data.capacity, data.note
    session.commit()
    tour = _tour(session, business_id, sess.parent_id)
    return sessions_out(session, [sess], _types(tour))[0]


def live_departures(session: Session, business_id: uuid.UUID, tour: Tour) -> list[SessionOut]:
    """A live tour's departures as the operator reports them, with what this business sold on each."""
    business = session.get(Business, business_id)
    assert business is not None
    view = fetch(business, tour)
    ours = {s.id: s for s in session.scalars(select(TicketSession).where(TicketSession.parent_id == tour.id))}
    counts = sold(session, list(ours))
    out = []
    for slot in view.slots:
        sid = departure_id(tour.id, slot.ref)
        mine = counts.get(sid, {}).get("", 0)
        out.append(SessionOut(id=sid, starts_at=slot.starts_at, ends_at=slot.ends_at, capacity=slot.seats_left + mine, status="scheduled",
                              note=f"Live · {slot.ref}", sold=mine, left=slot.seats_left, left_by_type={t["name"]: slot.seats_left for t in tour.ticket_types}))
    return out


class Connection(BaseModel):
    id: str
    name: str
    connected: bool
    note: str


@router.get("/supplier-connections", response_model=list[Connection])
def connections(business_id: uuid.UUID, user: CurrentUser, session: SessionDep) -> list[Connection]:
    """Which operator platforms KIKI can book live with."""
    require_member(session, user, business_id)
    return [
        Connection(id=k, name=name, connected=adapter(k) is not None, note=note)
        for k, (name, note) in PLATFORMS.items()
        if k != "test" or adapter("test") is not None
    ]
