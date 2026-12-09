"""Waitlists for full classes and sold-out event/tour dates.

People join in order. When seats open (a cancellation, a bigger room), `fill` offers them to the
first people in line whose group fits, and holds those seats for them until the offer expires
(a few hours, never later than shortly before the start). Held seats don't show as free to anyone
else: `held_for_classes` and `held_for_sessions` are subtracted wherever seats are counted.
Unclaimed offers expire and the seats go to the next person (`sweep`, run by the scheduled job,
also catches openings nobody announced, such as a declined request).
"""

import secrets
import uuid
from datetime import UTC, datetime, timedelta

from fastapi import BackgroundTasks, HTTPException, status
from sqlalchemy import func, select, text
from sqlalchemy.orm import Session

from app import emails
from app.models import Booking, Business, BusinessModule, Service, TicketSession, WaitlistEntry

HOLD = timedelta(hours=4)
CUTOFF = timedelta(minutes=30)  # offers end this long before the start
MIN_HOLD = timedelta(minutes=15)  # less time than this to claim isn't worth offering
OPEN = ("waiting", "offered")


def module_on(session: Session, business_id: uuid.UUID) -> bool:
    return bool(session.scalar(select(BusinessModule.enabled).where(BusinessModule.business_id == business_id, BusinessModule.module == "waitlist")))


def _active_offer(now: datetime):
    return (WaitlistEntry.status == "offered") & (WaitlistEntry.offer_expires_at > now)


def held_for_classes(session: Session, service_id: uuid.UUID, start: datetime, end: datetime, except_id: uuid.UUID | None = None) -> dict[datetime, int]:
    """Seats held for waitlist offers, per class start time, between start and end."""
    q = (select(WaitlistEntry.starts_at, func.sum(WaitlistEntry.party_size))
         .where(WaitlistEntry.service_id == service_id, WaitlistEntry.starts_at >= start, WaitlistEntry.starts_at <= end, _active_offer(datetime.now(UTC)))
         .group_by(WaitlistEntry.starts_at))
    if except_id is not None:
        q = q.where(WaitlistEntry.id != except_id)
    return {s: int(n) for s, n in session.execute(q)}


def held_for_sessions(session: Session, session_ids: list[uuid.UUID], except_id: uuid.UUID | None = None) -> dict[uuid.UUID, int]:
    """Seats held for waitlist offers, per event/tour date."""
    if not session_ids:
        return {}
    q = (select(WaitlistEntry.session_id, func.sum(WaitlistEntry.party_size))
         .where(WaitlistEntry.session_id.in_(session_ids), _active_offer(datetime.now(UTC))).group_by(WaitlistEntry.session_id))
    if except_id is not None:
        q = q.where(WaitlistEntry.id != except_id)
    return {s: int(n) for s, n in session.execute(q)}


def _lock(session: Session, business_id: uuid.UUID, entry_kind: str, session_id: uuid.UUID | None) -> None:
    """The same locks booking uses, so an offer and a booking can't take the same seat."""
    key = f"bookings:{business_id}" if entry_kind == "class" else f"session:{session_id}"
    session.execute(text("SELECT pg_advisory_xact_lock(hashtextextended(:key, 0))"), {"key": key})


def free_seats(session: Session, business_id: uuid.UUID, kind: str, service_id: uuid.UUID | None, starts_at: datetime,
               session_id: uuid.UUID | None, except_id: uuid.UUID | None = None) -> int:
    """Seats nobody has booked or is being offered."""
    if kind == "class":
        service = session.get(Service, service_id) if service_id else None
        if service is None or not service.active:
            return 0
        taken = session.scalar(select(func.coalesce(func.sum(Booking.party_size), 0)).where(
            Booking.business_id == business_id, Booking.service_id == service_id, Booking.starts_at == starts_at,
            Booking.status.in_(("confirmed", "completed", "no_show")))) or 0
        held = held_for_classes(session, service_id, starts_at, starts_at, except_id).get(starts_at, 0)
        return max(service.capacity - taken - held, 0)
    from app.ticketing import seats_left, sold  # here, as ticketing counts holds through this module

    sess = session.get(TicketSession, session_id) if session_id else None
    if sess is None or sess.status != "scheduled":
        return 0
    return seats_left(sess, [], sold(session, [sess.id], except_hold=except_id)[sess.id])[0]


def find(session: Session, business_id: uuid.UUID, token: str) -> WaitlistEntry:
    entry = session.scalar(select(WaitlistEntry).where(WaitlistEntry.business_id == business_id, WaitlistEntry.token == token))
    if entry is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "We couldn't find that waitlist spot")
    return entry


def join(session: Session, business: Business, *, kind: str, service_id: uuid.UUID | None, session_id: uuid.UUID | None,
         starts_at: datetime, label: str, party_size: int, name: str, email: str, phone: str | None, customer_id: uuid.UUID | None) -> WaitlistEntry:
    if not module_on(session, business.id):
        raise HTTPException(status.HTTP_404_NOT_FOUND, "This business doesn't have a waitlist")
    if starts_at - CUTOFF <= datetime.now(UTC):
        raise HTTPException(status.HTTP_409_CONFLICT, "It's too close to the start to join the waitlist")
    email = email.lower()
    _lock(session, business.id, kind, session_id)
    if free_seats(session, business.id, kind, service_id, starts_at, session_id) >= party_size:
        raise HTTPException(status.HTTP_409_CONFLICT, "Good news: there's room now. Book it instead.")
    same = select(WaitlistEntry.id).where(WaitlistEntry.business_id == business.id, WaitlistEntry.email == email, WaitlistEntry.starts_at == starts_at,
                                          WaitlistEntry.status.in_(OPEN))
    same = same.where(WaitlistEntry.service_id == service_id) if kind == "class" else same.where(WaitlistEntry.session_id == session_id)
    if session.scalar(same):
        raise HTTPException(status.HTTP_409_CONFLICT, "You're already on this waitlist")
    entry = WaitlistEntry(business_id=business.id, kind=kind, service_id=service_id, session_id=session_id, starts_at=starts_at, label=label,
                          customer_id=customer_id, name=name.strip(), email=email, phone=phone, party_size=party_size, status="waiting",
                          token=secrets.token_urlsafe(24))
    session.add(entry)
    session.commit()
    return entry


def place(session: Session, entry: WaitlistEntry) -> int:
    """Where this person is in line (1 = next)."""
    q = select(func.count()).where(WaitlistEntry.business_id == entry.business_id, WaitlistEntry.status == "waiting",
                                   WaitlistEntry.starts_at == entry.starts_at, WaitlistEntry.created_at < entry.created_at)
    q = q.where(WaitlistEntry.service_id == entry.service_id) if entry.kind == "class" else q.where(WaitlistEntry.session_id == entry.session_id)
    return (session.scalar(q) or 0) + 1


def fill(session: Session, business: Business, kind: str, service_id: uuid.UUID | None, starts_at: datetime, session_id: uuid.UUID | None) -> list[WaitlistEntry]:
    """Offers open seats to the people waiting, first come first served (a group too big for what's
    open is skipped for now, keeping its place). Commits; returns who to tell."""
    now = datetime.now(UTC)
    expires = min(now + HOLD, starts_at - CUTOFF)
    if expires - now < MIN_HOLD:
        return []
    _lock(session, business.id, kind, session_id)
    line = select(WaitlistEntry).where(WaitlistEntry.business_id == business.id, WaitlistEntry.status == "waiting", WaitlistEntry.starts_at == starts_at)
    line = line.where(WaitlistEntry.service_id == service_id) if kind == "class" else line.where(WaitlistEntry.session_id == session_id)
    waiting = list(session.scalars(line.order_by(WaitlistEntry.created_at)))
    if not waiting:
        return []
    free = free_seats(session, business.id, kind, service_id, starts_at, session_id)
    offered = []
    for entry in waiting:
        if free <= 0:
            break
        if entry.party_size <= free:
            entry.status, entry.offered_at, entry.offer_expires_at = "offered", now, expires
            free -= entry.party_size
            offered.append(entry)
    session.commit()
    return offered


def offer_url(session: Session, business: Business, entry: WaitlistEntry) -> str:
    return f"{emails.store_url(session, business)}/waitlist/{entry.token}"


def offer_emails(session: Session, business: Business, entries: list[WaitlistEntry]) -> list[emails.Email]:
    return [emails.waitlist_offer(business.name, offer_url(session, business, e), e.label, e.starts_at, e.party_size,
                                  e.offer_expires_at or e.starts_at, e.email, e.name, business.timezone) for e in entries]


def opened(session: Session, business: Business, kind: str, service_id: uuid.UUID | None, starts_at: datetime,
           session_id: uuid.UUID | None, background: BackgroundTasks) -> None:
    """Seats just opened (e.g. a cancellation): offer them to the waitlist right away (after the change is committed)."""
    if module_on(session, business.id) and starts_at > datetime.now(UTC):
        for email in offer_emails(session, business, fill(session, business, kind, service_id, starts_at, session_id)):
            background.add_task(emails.deliver, email)


def claimed(entry: WaitlistEntry, ref: str) -> None:
    entry.status, entry.booked_ref = "booked", ref


def hold_for(session: Session, business_id: uuid.UUID, token: str | None, kind: str, *, service_id: uuid.UUID | None = None,
             starts_at: datetime | None = None, session_id: uuid.UUID | None = None, quantity: int = 1) -> WaitlistEntry | None:
    """The offer someone is booking with (its held seats are theirs), or None without a token."""
    if not token:
        return None
    entry = find(session, business_id, token)
    same = (entry.kind == kind and (entry.service_id == service_id and entry.starts_at == starts_at if kind == "class" else entry.session_id == session_id))
    if not same:
        raise HTTPException(status.HTTP_409_CONFLICT, "This waitlist offer is for a different time")
    if entry.status != "offered" or not entry.offer_expires_at or entry.offer_expires_at <= datetime.now(UTC):
        raise HTTPException(status.HTTP_409_CONFLICT, "This waitlist offer has ended" if entry.status != "booked" else "You've already booked this spot")
    if quantity > entry.party_size:
        raise HTTPException(status.HTTP_409_CONFLICT, f"Your waitlist spot is for {entry.party_size} {'person' if entry.party_size == 1 else 'people'}")
    return entry


def sweep(session: Session, business: Business) -> int:
    """Expires unclaimed offers and past waitlists, then offers any open seats. Returns offers sent."""
    now = datetime.now(UTC)
    for e in session.scalars(select(WaitlistEntry).where(WaitlistEntry.business_id == business.id, WaitlistEntry.status.in_(OPEN),
                                                          (WaitlistEntry.starts_at <= now) | ((WaitlistEntry.status == "offered") & (WaitlistEntry.offer_expires_at <= now)))):
        e.status = "expired"
    session.commit()
    targets = session.execute(
        select(WaitlistEntry.kind, WaitlistEntry.service_id, WaitlistEntry.starts_at, WaitlistEntry.session_id)
        .where(WaitlistEntry.business_id == business.id, WaitlistEntry.status == "waiting", WaitlistEntry.starts_at > now).distinct()
    ).all()
    sent = 0
    for kind, service_id, starts_at, session_id in targets:
        offered = fill(session, business, kind, service_id, starts_at, session_id)
        for email in offer_emails(session, business, offered):
            emails.deliver(email)
        sent += len(offered)
    return sent
