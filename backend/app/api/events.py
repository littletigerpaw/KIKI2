"""Events & tickets from the dashboard: the events and their dates.

Same ticket engine as tours: dates are sessions (kind 'event'), and guest lists, check-in,
cancelling and payments all go through tickets.py and the shared checkout.
"""

import uuid
from datetime import UTC, datetime, timedelta
from typing import Annotated, Literal

from fastapi import APIRouter, Depends, HTTPException, Query, status
from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.api.tours import CapacityIn, DepartureIn, RepeatIn, SessionOut, _clean_list, create_sessions, sessions_out
from app.auth import CurrentUser, require_member
from app.db import get_session
from app.models import Business, Event, TicketSession
from app.schemas import URL_PATTERN
from app.ticketing import TicketType, check_types, sold

router = APIRouter(prefix="/businesses/{business_id}", tags=["events"])
SessionDep = Annotated[Session, Depends(get_session)]

Category = Literal["music", "class", "workshop", "food", "sports", "festival", "nightlife", "community", "other"]


class EventIn(BaseModel):
    name: str = Field(min_length=1, max_length=160)
    summary: str = Field(default="", max_length=300)
    description: str = Field(default="", max_length=8000)
    category: Category = "other"
    duration_minutes: int = Field(ge=15, le=60 * 24 * 14, description="Up to 14 days")
    venue_name: str | None = Field(default=None, max_length=160)
    venue_address: str | None = Field(default=None, max_length=300)
    online_url: str | None = Field(default=None, max_length=500, pattern=URL_PATTERN, description="Online events: the link guests get on their ticket")
    lineup: list[Annotated[str, Field(max_length=120)]] = Field(default=[], max_length=40)
    min_age: int | None = Field(default=None, ge=0, le=99)
    images: list[Annotated[str, Field(max_length=2000, pattern=URL_PATTERN)]] = Field(default=[], max_length=30)
    course: bool = False  # a term course: dates added together are one term, enrolled in once
    ticket_types: list[TicketType] = Field(max_length=10)
    max_per_order: int = Field(default=10, ge=1, le=500)
    cancel_hours: int = Field(default=48, ge=-1, le=24 * 60, description="-1 = no cancellations")
    active: bool = True

    @model_validator(mode="after")
    def _where(self) -> "EventIn":
        self.venue_name = (self.venue_name or "").strip() or None
        self.venue_address = (self.venue_address or "").strip() or None
        if not (self.venue_name or self.venue_address or self.online_url):
            raise ValueError("Add where it happens: a venue, an address or an online link")
        return self

    @field_validator("lineup")
    @classmethod
    def _lineup(cls, v: list[str]) -> list[str]:
        return _clean_list(v)

    @field_validator("ticket_types")
    @classmethod
    def _types(cls, v: list[TicketType]) -> list[TicketType]:
        return check_types(v)


class EventOut(EventIn):
    model_config = ConfigDict(from_attributes=True)
    id: uuid.UUID
    next_date: datetime | None = None
    dates_ahead: int = 0
    sold_ahead: int = 0


def find_event(session: Session, business_id: uuid.UUID, event_id: uuid.UUID) -> Event:
    event = session.scalar(select(Event).where(Event.id == event_id, Event.business_id == business_id))
    if event is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Event not found")
    return event


def types_of(event: Event) -> list[TicketType]:
    return [TicketType.model_validate(t) for t in event.ticket_types]


def _upcoming(session: Session, event_id: uuid.UUID) -> list[TicketSession]:
    return list(session.scalars(
        select(TicketSession).where(TicketSession.parent_id == event_id, TicketSession.status == "scheduled", TicketSession.starts_at > datetime.now(UTC))
        .order_by(TicketSession.starts_at)
    ))


@router.get("/events", response_model=list[EventOut])
def list_events(business_id: uuid.UUID, user: CurrentUser, session: SessionDep) -> list[EventOut]:
    require_member(session, user, business_id)
    out = []
    for e in session.scalars(select(Event).where(Event.business_id == business_id).order_by(Event.created_at)):
        ahead = _upcoming(session, e.id)
        counts = sold(session, [s.id for s in ahead])
        item = EventOut.model_validate(e)
        item.next_date = ahead[0].starts_at if ahead else None
        item.dates_ahead, item.sold_ahead = len(ahead), sum(c[""] - c.get("held", 0) for c in counts.values())
        out.append(item)
    return out


@router.post("/events", status_code=status.HTTP_201_CREATED, response_model=EventOut)
def add_event(business_id: uuid.UUID, data: EventIn, user: CurrentUser, session: SessionDep) -> Event:
    require_member(session, user, business_id, minimum_role="admin")
    event = Event(business_id=business_id, **data.model_dump(mode="json"))
    session.add(event)
    session.commit()
    return event


@router.put("/events/{event_id}", response_model=EventOut)
def edit_event(business_id: uuid.UUID, event_id: uuid.UUID, data: EventIn, user: CurrentUser, session: SessionDep) -> Event:
    """Changes apply to new tickets; tickets already sold keep their price."""
    require_member(session, user, business_id, minimum_role="admin")
    event = find_event(session, business_id, event_id)
    for key, value in data.model_dump(mode="json").items():
        setattr(event, key, value)
    session.commit()
    return event


@router.delete("/events/{event_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_event(business_id: uuid.UUID, event_id: uuid.UUID, user: CurrentUser, session: SessionDep) -> None:
    """Only with no tickets sold for upcoming dates; otherwise switch it off or cancel those dates."""
    require_member(session, user, business_id, minimum_role="admin")
    event = find_event(session, business_id, event_id)
    if any(c[""] for c in sold(session, [s.id for s in _upcoming(session, event.id)]).values()):
        raise HTTPException(status.HTTP_409_CONFLICT, "This event has tickets sold for upcoming dates. Switch it off instead, or cancel those dates first.")
    for s in session.scalars(select(TicketSession).where(TicketSession.parent_id == event.id)):
        session.delete(s)
    session.delete(event)
    session.commit()


@router.get("/events/{event_id}/dates", response_model=list[SessionOut])
def event_dates(
    business_id: uuid.UUID, event_id: uuid.UUID, user: CurrentUser, session: SessionDep,
    past: Annotated[bool, Query(description="Include the last 30 days")] = False,
) -> list[SessionOut]:
    require_member(session, user, business_id)
    event = find_event(session, business_id, event_id)
    since = datetime.now(UTC) - (timedelta(days=30) if past else timedelta(hours=12))
    found = list(session.scalars(
        select(TicketSession).where(TicketSession.parent_id == event.id, TicketSession.starts_at >= since).order_by(TicketSession.starts_at).limit(500)
    ))
    return sessions_out(session, found, types_of(event))


@router.post("/events/{event_id}/dates", status_code=status.HTTP_201_CREATED, response_model=list[SessionOut])
def add_dates(business_id: uuid.UUID, event_id: uuid.UUID, data: DepartureIn | RepeatIn, user: CurrentUser, session: SessionDep) -> list[SessionOut]:
    """One date, or a repeating schedule (e.g. a class every Tuesday at 18:30 all spring)."""
    require_member(session, user, business_id, minimum_role="admin")
    event = find_event(session, business_id, event_id)
    business = session.get(Business, business_id)
    assert business is not None
    created = create_sessions(session, business, "event", event.id, event.duration_minutes, data, term=event.course)
    return sessions_out(session, created, types_of(event))


@router.patch("/event-dates/{session_id}", response_model=SessionOut)
def edit_date(business_id: uuid.UUID, session_id: uuid.UUID, data: CapacityIn, user: CurrentUser, session: SessionDep) -> SessionOut:
    """Change how many tickets a date has (never below what's sold) or its team note."""
    require_member(session, user, business_id, minimum_role="admin")
    sess = session.scalar(select(TicketSession).where(TicketSession.id == session_id, TicketSession.business_id == business_id, TicketSession.kind == "event"))
    if sess is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Date not found")
    taken = sold(session, [sess.id])[sess.id][""]
    if data.capacity < taken:
        raise HTTPException(status.HTTP_409_CONFLICT, f"{taken} tickets are already sold")
    sess.capacity, sess.note = data.capacity, data.note
    session.commit()
    return sessions_out(session, [sess], types_of(find_event(session, business_id, sess.parent_id)))[0]
