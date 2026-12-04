"""Reminders before visits: appointments and table reservations, tours and events, rental pickups.

Each business chooses how long before to remind (email, and text for customers who opted in).
A reminder is skipped if the booking was made after that point (no "see you tomorrow" for
something booked an hour ago), and each one is sent once (ReminderLog). Reminders include the
waiver link when someone still has to sign. Runs from the scheduled job and when the team opens
Reminders.
"""

from dataclasses import dataclass
from datetime import UTC, datetime, timedelta
from zoneinfo import ZoneInfo

from sqlalchemy import exists, select
from sqlalchemy.orm import Session

from app import emails, sms, waivers
from app.models import Booking, Business, Event, ReminderLog, Rental, RentalItem, TicketOrder, Tour

MAX_LEAD = 72  # hours


@dataclass
class Visit:
    kind: str  # booking | tickets | rental
    id: object
    name: str
    email: str
    phone: str | None
    sms_ok: bool
    starts_at: datetime
    created_at: datetime
    what: str
    where: str | None
    link: str | None


def settings(business: Business) -> tuple[list[int], list[int]]:
    s = business.reminder_settings or {}
    clean = lambda hours: sorted({int(h) for h in hours or [] if 1 <= int(h) <= MAX_LEAD}, reverse=True)  # noqa: E731
    return clean(s.get("email_hours", [24])), clean(s.get("sms_hours", [2]))


def _visits(session: Session, business: Business, until: datetime) -> list[Visit]:
    now = datetime.now(UTC)
    url = emails.store_url(session, business)
    out: list[Visit] = []
    for b in session.scalars(select(Booking).where(Booking.business_id == business.id, Booking.status == "confirmed", Booking.starts_at.between(now, until))):
        what = b.service_name if b.party_size == 1 or b.service_id else f"Table for {b.party_size}"
        out.append(Visit("booking", b.id, b.name, b.email, b.phone, b.sms_ok, b.starts_at, b.created_at, what, None, None))
    for t in session.scalars(select(TicketOrder).where(TicketOrder.business_id == business.id, TicketOrder.status == "confirmed", TicketOrder.starts_at.between(now, until))):
        where = None
        if t.kind == "tour" and (tour := session.get(Tour, t.parent_id)):
            where = tour.meeting_point
        elif t.kind == "event" and (ev := session.get(Event, t.parent_id)):
            where = ", ".join(x for x in (ev.venue_name, ev.venue_address) if x) or None
        out.append(Visit("tickets", t.id, t.name, t.email, t.phone, t.sms_ok, t.starts_at, t.created_at, t.parent_name, where,
                         f"{url}/ticket/{t.id}?key={t.access_key}"))
    for r in session.scalars(select(Rental).where(Rental.business_id == business.id, Rental.status == "confirmed", Rental.starts_at.between(now, until))):
        item = session.get(RentalItem, r.item_id)
        out.append(Visit("rental", r.id, r.name, r.email, r.phone, r.sms_ok, r.starts_at, r.created_at,
                         f"{r.quantity} × {r.item_name}" if r.quantity > 1 else r.item_name, item.location if item else None, f"{url}/rental/{r.id}?key={r.access_key}"))
    return out


def _sent(session: Session, business: Business, v: Visit, channel: str, lead: int) -> bool:
    return bool(session.scalar(select(exists().where(ReminderLog.business_id == business.id, ReminderLog.source_kind == v.kind,
                                                      ReminderLog.source_id == v.id, ReminderLog.channel == channel, ReminderLog.lead_hours == lead))))


def _waiver(session: Session, business: Business, v: Visit) -> str | None:
    link = waivers.link_for(session, business.id, {"booking": "booking", "tickets": "tickets", "rental": "rental"}[v.kind], v.id)
    if link and waivers.signed_count(session, link) < link.needed:
        return waivers.url(session, business, link)
    return None


def sweep(session: Session, business: Business) -> int:
    """Sends reminders that are due now. Returns how many were sent."""
    email_hours, sms_hours = settings(business)
    if not email_hours and not sms_hours:
        return 0
    now = datetime.now(UTC)
    zone = ZoneInfo(business.timezone)
    sent = 0
    for v in _visits(session, business, now + timedelta(hours=max(email_hours + sms_hours))):
        when = v.starts_at.astimezone(zone)
        day = "today" if when.date() == now.astimezone(zone).date() else "tomorrow" if when.date() == (now.astimezone(zone) + timedelta(days=1)).date() else f"{when:%A, %b %-d}"
        at = f"{day} at {when:%-I:%M %p}"
        plans = [("email", h) for h in email_hours] + ([("sms", h) for h in sms_hours] if v.sms_ok and sms.normalize(v.phone) else [])
        for channel, lead in plans:
            due = v.starts_at - timedelta(hours=lead)
            if now < due or v.created_at > due or _sent(session, business, v, channel, lead):
                continue
            # Only the latest due reminder per channel (if 24h and 2h are both due, send the 2h one).
            if any(c == channel and h < lead and now >= v.starts_at - timedelta(hours=h) and v.created_at <= v.starts_at - timedelta(hours=h) for c, h in plans):
                session.add(ReminderLog(business_id=business.id, source_kind=v.kind, source_id=v.id, channel=channel, lead_hours=lead, sent_to="(skipped)", label=v.what[:200]))
                continue
            waiver = _waiver(session, business, v)
            if channel == "email":
                emails.deliver(emails.reminder_email(business.name, v.email, v.name, v.what, at, v.where, v.link, waiver))
                to = v.email
            else:
                to = sms.normalize(v.phone) or ""
                text = f"{business.name}: reminder, {v.what} {at}" + (f" at {v.where}" if v.where else "") + "."
                if waiver:
                    text += f" Please sign your waiver first: {waiver}"
                elif v.link:
                    text += f" Details: {v.link}"
                sms.send(to, text + " Reply STOP to opt out.", business.name)
            session.add(ReminderLog(business_id=business.id, source_kind=v.kind, source_id=v.id, channel=channel, lead_hours=lead, sent_to=to, label=v.what[:200]))
            sent += 1
    session.commit()
    return sent
