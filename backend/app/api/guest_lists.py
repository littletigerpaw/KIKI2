"""Guest lists for event dates (clubs, bars, venues; part of the Events module).

- The team makes lists per date: the house list, a promoter's list, a birthday. Each can have a perk
  ("Free entry before 11pm"), a limit on people and plus-ones, and a time sign-ups close.
- Guests join public lists on the store (emailed a confirmation with their own cancel link).
- Promoters get a private link to add their people without a KIKI account.
- At the door the team searches everyone on tonight's lists and checks them in, with how many came.

A list's limit counts people: each guest plus their plus-ones."""

import secrets
import uuid
from datetime import UTC, datetime, timedelta
from typing import Annotated

from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException, Query, status
from pydantic import BaseModel, ConfigDict, EmailStr, Field
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app import emails
from app.auth import CurrentUser, require_member
from app.db import get_session
from app.hosts import business_for_host, require_module
from app.models import Business, Event, GuestEntry, GuestList, TicketSession

router = APIRouter(tags=["guest lists"])
SessionDep = Annotated[Session, Depends(get_session)]
HostQuery = Annotated[str, Query(max_length=253)]


# ---------- Shapes ----------

class EntryOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    list_id: uuid.UUID
    name: str
    email: str | None
    phone: str | None
    plus: int
    added_by: str
    status: str  # on_list | cancelled
    arrived: int  # how many of the party came in
    arrived_at: datetime | None
    created_at: datetime


class ListOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    session_id: uuid.UUID
    name: str
    promoter: str | None
    perk: str | None
    capacity: int | None
    max_plus: int
    closes_at: datetime | None
    public: bool
    share_token: str
    people: int = 0  # on the list, counting plus-ones
    arrived: int = 0
    open: bool = True  # still taking sign-ups
    entries: list[EntryOut] = []


class ListIn(BaseModel):
    name: str = Field(min_length=1, max_length=80)
    promoter: str | None = Field(default=None, max_length=120)
    perk: str | None = Field(default=None, max_length=200)
    capacity: int | None = Field(default=None, ge=1, le=10000)
    max_plus: int = Field(default=1, ge=0, le=20)
    closes_at: datetime | None = None
    public: bool = True


class EntryIn(BaseModel):
    name: str = Field(min_length=1, max_length=120)
    email: EmailStr | None = None
    phone: str | None = Field(default=None, max_length=40)
    plus: int = Field(default=0, ge=0, le=20)


# ---------- Helpers ----------

def _session(session: Session, business_id: uuid.UUID, session_id: uuid.UUID) -> tuple[TicketSession, Event]:
    s = session.scalar(select(TicketSession).where(TicketSession.id == session_id, TicketSession.business_id == business_id,
                                                   TicketSession.kind == "event"))
    event = session.get(Event, s.parent_id) if s else None
    if s is None or event is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Event date not found")
    return s, event


def _closes(gl: GuestList, s: TicketSession) -> datetime:
    return gl.closes_at or s.starts_at


def _is_open(gl: GuestList, s: TicketSession) -> bool:
    return s.status == "scheduled" and datetime.now(UTC) < _closes(gl, s)


def _people(session: Session, list_id: uuid.UUID) -> tuple[int, int]:
    on, came = session.execute(select(func.coalesce(func.sum(1 + GuestEntry.plus), 0), func.coalesce(func.sum(GuestEntry.arrived), 0))
                               .where(GuestEntry.list_id == list_id, GuestEntry.status == "on_list")).one()
    return int(on), int(came)


def _out(session: Session, gl: GuestList, s: TicketSession, entries: bool = True) -> ListOut:
    out = ListOut.model_validate(gl)
    out.people, out.arrived = _people(session, gl.id)
    out.open = _is_open(gl, s) and (gl.capacity is None or out.people < gl.capacity)
    if entries:
        rows = session.scalars(select(GuestEntry).where(GuestEntry.list_id == gl.id).order_by(func.lower(GuestEntry.name)))
        out.entries = [EntryOut.model_validate(e) for e in rows]
    return out


def _add(session: Session, business: Business, gl: GuestList, s: TicketSession, data: EntryIn, added_by: str, enforce: bool) -> GuestEntry:
    """Adds someone. `enforce`: guests and promoters must respect the closing time and the limits; the team may override."""
    if data.plus > gl.max_plus and enforce:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, f"Up to {gl.max_plus} plus-one{'s' if gl.max_plus != 1 else ''} on this list")
    if enforce and not _is_open(gl, s):
        raise HTTPException(status.HTTP_409_CONFLICT, "This guest list is closed")
    if gl.capacity is not None and enforce:
        people, _ = _people(session, gl.id)
        if people + 1 + data.plus > gl.capacity:
            left = max(0, gl.capacity - people)
            raise HTTPException(status.HTTP_409_CONFLICT, "This guest list is full" if left == 0 else f"Only {left} spot{'s' if left != 1 else ''} left on this list")
    email = str(data.email).lower() if data.email else None
    if email and session.scalar(select(GuestEntry.id).where(GuestEntry.list_id == gl.id, GuestEntry.status == "on_list",
                                                            func.lower(GuestEntry.email) == email)):
        raise HTTPException(status.HTTP_409_CONFLICT, "You're already on this list")
    entry = GuestEntry(business_id=business.id, list_id=gl.id, name=data.name.strip(), email=email, phone=(data.phone or "").strip() or None,
                       plus=data.plus, added_by=added_by, status="on_list", cancel_token=secrets.token_urlsafe(18))
    session.add(entry)
    session.flush()
    return entry


def _confirm(session: Session, business: Business, gl: GuestList, s: TicketSession, event: Event, entry: GuestEntry) -> emails.Email | None:
    if not entry.email:
        return None
    url = emails.store_url(session, business)
    return emails.guest_list_confirmation(business.name, url, f"{url}/guest-list/{entry.cancel_token}", entry.email, entry.name, event.name,
                                          s.starts_at, business.timezone, gl.name, gl.perk, entry.plus)


# ---------- The team ----------

@router.get("/businesses/{business_id}/event-dates/{session_id}/guest-lists", response_model=list[ListOut])
def lists(business_id: uuid.UUID, session_id: uuid.UUID, user: CurrentUser, session: SessionDep) -> list[ListOut]:
    require_member(session, user, business_id)
    s, _ = _session(session, business_id, session_id)
    rows = session.scalars(select(GuestList).where(GuestList.session_id == s.id).order_by(GuestList.created_at))
    return [_out(session, gl, s) for gl in rows]


@router.post("/businesses/{business_id}/event-dates/{session_id}/guest-lists", response_model=ListOut, status_code=status.HTTP_201_CREATED)
def create_list(business_id: uuid.UUID, session_id: uuid.UUID, data: ListIn, user: CurrentUser, session: SessionDep) -> ListOut:
    require_member(session, user, business_id, "admin")
    s, _ = _session(session, business_id, session_id)
    gl = GuestList(business_id=business_id, session_id=s.id, share_token=secrets.token_urlsafe(18), **data.model_dump())
    session.add(gl)
    session.commit()
    return _out(session, gl, s)


def _list(session: Session, business_id: uuid.UUID, list_id: uuid.UUID) -> tuple[GuestList, TicketSession]:
    gl = session.scalar(select(GuestList).where(GuestList.id == list_id, GuestList.business_id == business_id))
    if gl is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Guest list not found")
    s, _ = _session(session, business_id, gl.session_id)
    return gl, s


@router.put("/businesses/{business_id}/guest-lists/{list_id}", response_model=ListOut)
def update_list(business_id: uuid.UUID, list_id: uuid.UUID, data: ListIn, user: CurrentUser, session: SessionDep) -> ListOut:
    require_member(session, user, business_id, "admin")
    gl, s = _list(session, business_id, list_id)
    for k, v in data.model_dump().items():
        setattr(gl, k, v)
    session.commit()
    return _out(session, gl, s)


@router.post("/businesses/{business_id}/guest-lists/{list_id}/new-link", response_model=ListOut)
def new_link(business_id: uuid.UUID, list_id: uuid.UUID, user: CurrentUser, session: SessionDep) -> ListOut:
    """A new promoter link (the old one stops working), e.g. after a promoter leaves."""
    require_member(session, user, business_id, "admin")
    gl, s = _list(session, business_id, list_id)
    gl.share_token = secrets.token_urlsafe(18)
    session.commit()
    return _out(session, gl, s)


@router.delete("/businesses/{business_id}/guest-lists/{list_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_list(business_id: uuid.UUID, list_id: uuid.UUID, user: CurrentUser, session: SessionDep) -> None:
    require_member(session, user, business_id, "admin")
    gl, _ = _list(session, business_id, list_id)
    session.delete(gl)
    session.commit()


@router.post("/businesses/{business_id}/guest-lists/{list_id}/entries", response_model=ListOut, status_code=status.HTTP_201_CREATED)
def team_add(business_id: uuid.UUID, list_id: uuid.UUID, data: EntryIn, user: CurrentUser, session: SessionDep) -> ListOut:
    """The team adds someone (even after the list closed or past its limit, e.g. at the door)."""
    require_member(session, user, business_id)
    gl, s = _list(session, business_id, list_id)
    business = session.get(Business, business_id)
    _add(session, business, gl, s, data, user.email, enforce=False)  # type: ignore[arg-type]
    session.commit()
    return _out(session, gl, s)


class EntryUpdate(BaseModel):
    arrived: int | None = Field(default=None, ge=0, le=21)  # how many of the party came in (0 = undo)
    cancelled: bool | None = None


@router.patch("/businesses/{business_id}/guest-entries/{entry_id}", response_model=EntryOut)
def update_entry(business_id: uuid.UUID, entry_id: uuid.UUID, data: EntryUpdate, user: CurrentUser, session: SessionDep) -> GuestEntry:
    """Check someone in at the door (with how many came), undo it, or take them off the list."""
    require_member(session, user, business_id)
    e = session.scalar(select(GuestEntry).where(GuestEntry.id == entry_id, GuestEntry.business_id == business_id))
    if e is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Guest not found")
    if data.cancelled is not None:
        e.status = "cancelled" if data.cancelled else "on_list"
    if data.arrived is not None:
        if e.status == "cancelled" and data.arrived:
            raise HTTPException(status.HTTP_409_CONFLICT, "They were taken off the list")
        if data.arrived > 1 + e.plus:
            raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, f"{e.name} is on the list for {1 + e.plus}")
        e.arrived = data.arrived
        e.arrived_at = datetime.now(UTC) if data.arrived else None
    session.commit()
    return e


# ---------- The store: joining, a promoter's link, a guest's own link ----------

class PublicList(BaseModel):
    id: uuid.UUID
    name: str
    perk: str | None
    max_plus: int
    spots_left: int | None  # None = no limit
    closes_at: datetime
    open: bool


def _store(session: Session, host: str) -> Business:
    business, _ = business_for_host(session, host)
    require_module(session, business, "events")
    return business


@router.get("/shop/event-dates/{session_id}/guest-lists", response_model=list[PublicList])
def public_lists(session_id: uuid.UUID, session: SessionDep, host: HostQuery) -> list[PublicList]:
    """The guest lists anyone can join for this date."""
    business = _store(session, host)
    s, event = _session(session, business.id, session_id)
    if not event.active:
        return []
    out = []
    for gl in session.scalars(select(GuestList).where(GuestList.session_id == s.id, GuestList.public).order_by(GuestList.created_at)):
        people, _ = _people(session, gl.id)
        left = None if gl.capacity is None else max(0, gl.capacity - people)
        out.append(PublicList(id=gl.id, name=gl.name, perk=gl.perk, max_plus=gl.max_plus, spots_left=left, closes_at=_closes(gl, s),
                              open=_is_open(gl, s) and left != 0))
    return out


class JoinIn(EntryIn):
    email: EmailStr  # guests joining on the store always give an email (their confirmation and cancel link)


class Joined(BaseModel):
    name: str
    plus: int
    list_name: str
    perk: str | None
    event_name: str
    starts_at: datetime
    timezone: str
    cancelled: bool
    token: str


def _joined(gl: GuestList, s: TicketSession, event: Event, e: GuestEntry, tz: str) -> Joined:
    return Joined(name=e.name, plus=e.plus, list_name=gl.name, perk=gl.perk, event_name=event.name, starts_at=s.starts_at, timezone=tz,
                  cancelled=e.status == "cancelled", token=e.cancel_token)


@router.post("/shop/guest-lists/{list_id}/join", response_model=Joined, status_code=status.HTTP_201_CREATED)
def join(list_id: uuid.UUID, data: JoinIn, session: SessionDep, host: HostQuery, background: BackgroundTasks) -> Joined:
    business = _store(session, host)
    gl = session.scalar(select(GuestList).where(GuestList.id == list_id, GuestList.business_id == business.id, GuestList.public))
    if gl is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Guest list not found")
    s, event = _session(session, business.id, gl.session_id)
    entry = _add(session, business, gl, s, data, "store", enforce=True)
    session.commit()
    mail = _confirm(session, business, gl, s, event, entry)
    if mail:
        background.add_task(emails.deliver, mail)
    return _joined(gl, s, event, entry, business.timezone)


def _by_token(session: Session, business: Business, token: str) -> GuestEntry:
    e = session.scalar(select(GuestEntry).where(GuestEntry.business_id == business.id, GuestEntry.cancel_token == token)) if token else None
    if e is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "This link isn't valid")
    return e


@router.get("/shop/guest-list/{token}", response_model=Joined)
def my_spot(token: str, session: SessionDep, host: HostQuery) -> Joined:
    business = _store(session, host)
    e = _by_token(session, business, token)
    gl = session.get(GuestList, e.list_id)
    s, event = _session(session, business.id, gl.session_id)  # type: ignore[union-attr]
    return _joined(gl, s, event, e, business.timezone)  # type: ignore[arg-type]


@router.post("/shop/guest-list/{token}/cancel", response_model=Joined)
def cancel_my_spot(token: str, session: SessionDep, host: HostQuery) -> Joined:
    business = _store(session, host)
    e = _by_token(session, business, token)
    if e.arrived:
        raise HTTPException(status.HTTP_409_CONFLICT, "You've already been checked in")
    e.status = "cancelled"
    session.commit()
    return my_spot(token, session, host)


class PromoterView(BaseModel):
    list_name: str
    promoter: str | None
    perk: str | None
    event_name: str
    starts_at: datetime
    timezone: str
    max_plus: int
    spots_left: int | None
    open: bool
    guests: list[dict]  # name, plus, arrived (no emails or phone numbers)


def _promoter_list(session: Session, business: Business, token: str) -> tuple[GuestList, TicketSession, Event]:
    gl = session.scalar(select(GuestList).where(GuestList.business_id == business.id, GuestList.share_token == token)) if token else None
    if gl is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "This link isn't valid anymore")
    s, event = _session(session, business.id, gl.session_id)
    return gl, s, event


@router.get("/shop/guest-lists/promoter/{token}", response_model=PromoterView)
def promoter_view(token: str, session: SessionDep, host: HostQuery) -> PromoterView:
    """A promoter's private page: their list for the night, and a form to add names."""
    business = _store(session, host)
    gl, s, event = _promoter_list(session, business, token)
    people, _ = _people(session, gl.id)
    guests = [{"name": e.name, "plus": e.plus, "arrived": e.arrived} for e in session.scalars(
        select(GuestEntry).where(GuestEntry.list_id == gl.id, GuestEntry.status == "on_list").order_by(func.lower(GuestEntry.name)))]
    left = None if gl.capacity is None else max(0, gl.capacity - people)
    return PromoterView(list_name=gl.name, promoter=gl.promoter, perk=gl.perk, event_name=event.name, starts_at=s.starts_at, timezone=business.timezone,
                        max_plus=gl.max_plus, spots_left=left, open=_is_open(gl, s) and left != 0, guests=guests)


@router.post("/shop/guest-lists/promoter/{token}/entries", response_model=PromoterView, status_code=status.HTTP_201_CREATED)
def promoter_add(token: str, data: EntryIn, session: SessionDep, host: HostQuery, background: BackgroundTasks) -> PromoterView:
    business = _store(session, host)
    gl, s, event = _promoter_list(session, business, token)
    entry = _add(session, business, gl, s, data, "promoter", enforce=True)
    session.commit()
    mail = _confirm(session, business, gl, s, event, entry)
    if mail:
        background.add_task(emails.deliver, mail)
    return promoter_view(token, session, host)


# ---------- The door ----------

class DoorDate(BaseModel):
    id: uuid.UUID
    event_name: str
    starts_at: datetime
    capacity: int
    status: str


@router.get("/businesses/{business_id}/door/dates", response_model=list[DoorDate])
def door_dates(business_id: uuid.UUID, user: CurrentUser, session: SessionDep) -> list[DoorDate]:
    """Event dates from 12 hours ago to 36 hours ahead: tonight's (and tomorrow's) doors."""
    require_member(session, user, business_id)
    now = datetime.now(UTC)
    rows = session.execute(select(TicketSession, Event.name).join(Event, Event.id == TicketSession.parent_id).where(
        TicketSession.business_id == business_id, TicketSession.kind == "event", TicketSession.status == "scheduled",
        TicketSession.starts_at > now - timedelta(hours=12), TicketSession.starts_at < now + timedelta(hours=36)).order_by(TicketSession.starts_at))
    return [DoorDate(id=s.id, event_name=name, starts_at=s.starts_at, capacity=s.capacity, status=s.status) for s, name in rows]
