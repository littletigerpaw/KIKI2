"""Which times can be booked, and booking them without double-booking.

Times are worked out in the business's own time zone. A service is either:
- an appointment (capacity 1): it needs one of the service's team members (or, if none are
  chosen, the business as a whole) to be free for the length of the service plus cleanup time;
- a group (capacity > 1, a tour or class): it has seats, and bookings share a start time.

Creating a booking takes a lock for that business, so two people can't book the same time.
"""

import uuid
from dataclasses import dataclass, field
from datetime import UTC, date, datetime, time, timedelta
from zoneinfo import ZoneInfo

from fastapi import HTTPException, status
from sqlalchemy import select, text
from sqlalchemy.orm import Session

from app import hours as module_hours
from app import waitlist
from app.models import Booking, Business, ClassCancellation, Closure, Membership, Room, Service, StaffHours, StaffTimeOff
from app.staff import hidden_ids

def module_of(service: Service) -> str:
    """Which module's hours and rules a service follows."""
    return "reservations" if service.kind == "table" else "bookings"


# Bookings that take a place (checked-in and no-shows still had theirs).
TAKEN = ("confirmed", "completed", "no_show")


@dataclass
class Slot:
    start: datetime  # in the business's time zone
    staff: list[uuid.UUID] = field(default_factory=list)  # free team members (appointments with staff)
    seats_left: int | None = None  # groups only
    rooms: list[uuid.UUID] = field(default_factory=list)  # free rooms, for services that need one


def cancelled_starts(session: Session, service_id: uuid.UUID, start: datetime, end: datetime) -> set[datetime]:
    """Sessions of a timetabled class that were cancelled, between start and end."""
    return set(session.scalars(select(ClassCancellation.starts_at).where(
        ClassCancellation.service_id == service_id, ClassCancellation.starts_at >= start, ClassCancellation.starts_at <= end)))


def is_group(service: Service) -> bool:
    """Tours, classes and restaurant tables share seats per time; appointments take a person."""
    return service.capacity > 1 or service.kind == "table"


def zone(business: Business) -> ZoneInfo:
    return ZoneInfo(business.timezone)


def bookable_staff(session: Session, business_id: uuid.UUID, service: Service) -> list[uuid.UUID | None]:
    """Who can take this appointment: chosen team members still on the team, or the business itself."""
    if not service.staff_ids:
        return [None]
    members = set(session.scalars(select(Membership.user_id).where(Membership.business_id == business_id)))
    hidden = hidden_ids(session, business_id)
    on_team = [s for s in service.staff_ids if s in members]
    if not on_team:
        return [None]
    # Hidden team members aren't offered online. If everyone is hidden, nobody can be booked.
    return [s for s in on_team if s not in hidden]


def pick_add_ons(service: Service, names: list[str]) -> list[dict]:
    """The service's add-ons with these names (in the service's order). 422 for one it doesn't offer."""
    if not names:
        return []
    if is_group(service):
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, "Add-ons are for appointments")
    offered = {a["name"]: a for a in service.add_ons or []}
    missing = [n for n in names if n not in offered]
    if missing:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, f"{missing[0]} isn't offered with {service.name} anymore")
    wanted = set(names)
    return [a for a in service.add_ons if a["name"] in wanted]


def by_size(service: Service, size: str | None) -> tuple[int, int]:
    """(price, extra minutes) for a pet of this size, when the service prices by size; else its own."""
    rule = next((o for o in service.size_options or [] if size and o.get("size") == size), None)
    if rule is None:
        return service.price_cents, 0
    minutes = rule.get("minutes") or service.duration_minutes
    return int(rule.get("price_cents", service.price_cents)), int(minutes) - service.duration_minutes


def party_cents(service: Service, guests: int | None) -> int:
    """A party's extra-guest charge (guests over what the package includes). 422 over the most guests."""
    if service.included_guests is None:
        return 0
    if not guests:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, "How many guests are coming?")
    if service.max_guests and guests > service.max_guests:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, f"Up to {service.max_guests} guests")
    return max(0, guests - service.included_guests) * (service.extra_guest_cents or 0)


def add_on_minutes(add_ons: list[dict]) -> int:
    return sum(int(a.get("minutes") or 0) for a in add_ons)


def add_on_cents(add_ons: list[dict]) -> int:
    return sum(int(a.get("price_cents") or 0) for a in add_ons)


def day_slots(session: Session, business: Business, service: Service, day: date, now: datetime | None = None,
              except_hold: uuid.UUID | None = None, full: list[datetime] | None = None, walk_in: bool = False,
              extra_minutes: int = 0) -> list[Slot]:
    """Free start times. Group classes leave out seats held for waitlist offers (except
    `except_hold`, the offer being booked); their full times are added to `full` if given.
    `walk_in` (the team adding or moving someone) ignores the notice period (any time that hasn't
    ended) and how far ahead customers can book."""
    tz = zone(business)
    now = now or datetime.now(UTC)
    today = now.astimezone(tz).date()
    module = module_of(service)
    rules = module_hours.rules(business, module)
    if day < today or (day > today + timedelta(days=rules["max_days_ahead"]) and not walk_in):  # the team books any distance ahead
        return []
    if session.get(Closure, (business.id, day)):
        return []
    # Includes the night before if it runs past midnight; only starts on this day are kept below.
    periods = module_hours.periods_around(session, business, module, day, tz)
    length = timedelta(minutes=service.duration_minutes + extra_minutes)  # add-ons make an appointment longer
    earliest = now - length + timedelta(seconds=1) if walk_in else now + timedelta(minutes=rules["min_notice_minutes"])
    blocked_for = length + timedelta(minutes=service.buffer_minutes)
    step = timedelta(minutes=business.slot_minutes)

    starts: list[datetime] = []
    teachers: dict[datetime, uuid.UUID] = {}
    if is_group(service) and service.class_times:
        # A class on a timetable runs only at its set times (opening hours don't apply).
        cancelled = cancelled_starts(session, service.id, datetime.combine(day, time.min, tzinfo=tz), datetime.combine(day, time.max, tzinfo=tz))
        for ct in sorted(service.class_times, key=lambda c: c["start"]):
            if ct["weekday"] != day.weekday():
                continue
            t = datetime.combine(day, time.fromisoformat(ct["start"]), tzinfo=tz)
            if t >= earliest and t not in cancelled:
                starts.append(t)
                if ct.get("instructor_id"):
                    teachers[t] = uuid.UUID(ct["instructor_id"])
        periods = []
    for opens, closes in periods:
        t = opens
        while t + length <= closes:
            if t >= earliest and t.date() == day:
                starts.append(t)
            t = (t.astimezone(UTC) + step).astimezone(tz)  # step in real time, safe across clock changes
    starts.sort()
    if not starts:
        return []

    window_start, window_end = starts[0] - timedelta(days=1), starts[-1] + blocked_for
    booked = list(
        session.scalars(
            select(Booking).where(
                Booking.business_id == business.id,
                Booking.status.in_(TAKEN),
                Booking.starts_at < window_end,
                Booking.blocked_until > window_start,
            )
        )
    )

    if is_group(service):
        held = waitlist.held_for_classes(session, service.id, starts[0], starts[-1], except_hold)
        slots = []
        for start in starts:
            taken = sum(b.party_size for b in booked if b.service_id == service.id and b.starts_at == start) + held.get(start, 0)
            if taken < service.capacity:
                slots.append(Slot(start=start, seats_left=service.capacity - taken, staff=[teachers[start]] if start in teachers else []))
            elif full is not None:
                full.append(start)
        return slots

    # Appointments: group bookings (tours, classes) don't take up a team member.
    group_ids = set(
        session.scalars(
            select(Service.id).where(Service.business_id == business.id, (Service.capacity > 1) | (Service.kind == "table"))
        )
    )
    blocking = [b for b in booked if b.service_id not in group_ids]
    resources = bookable_staff(session, business.id, service)
    if not resources:
        return []
    # A service that needs a room: one of its (active) rooms must be free too.
    rooms: list[uuid.UUID] = []
    if service.room_ids:
        active = set(session.scalars(select(Room.id).where(Room.business_id == business.id, Room.id.in_(service.room_ids), Room.active)))
        rooms = [r for r in service.room_ids if r in active]  # in the service's order of preference
        if not rooms:
            return []
    people = [r for r in resources if r is not None]
    working = staff_windows(session, business.id, people, day, tz)
    away = time_off(session, business.id, people, datetime.combine(day, time.min, tzinfo=tz) - timedelta(days=1),
                    datetime.combine(day, time.min, tzinfo=tz) + timedelta(days=2))
    slots = []
    for start in starts:
        end = start + blocked_for
        free = [
            r for r in resources
            if not any((b.staff_user_id == r or r in (b.extra_staff_ids or [])) and b.starts_at < end and b.blocked_until > start for b in blocking)
            and (r is None or r not in working or any(p0 <= start and start + length <= p1 for p0, p1 in working[r]))
            and not any(who == r and a0 < end and a1 > start for who, a0, a1 in away)
        ]
        if not free:
            continue
        named = [r for r in free if r is not None]
        if service.staff_needed > 1 and None not in free and len(named) < service.staff_needed:
            continue  # side by side: enough people free at the same time
        open_rooms = [room for room in rooms if not any(b.room_id == room and b.starts_at < end and b.blocked_until > start for b in booked)]
        if rooms and not open_rooms:
            continue
        slots.append(Slot(start=start, staff=[r for r in free if r is not None], rooms=open_rooms))
    return slots


def staff_windows(session: Session, business_id: uuid.UUID, people: list[uuid.UUID], day: date, tz) -> dict[uuid.UUID, list[tuple[datetime, datetime]]]:
    """When each team member with their own working hours works around this day (the night before
    included if it runs past midnight). People without their own hours work the business's hours
    and aren't in the result."""
    if not people:
        return {}
    rows = list(session.scalars(select(StaffHours).where(StaffHours.business_id == business_id, StaffHours.user_id.in_(people))))
    out: dict[uuid.UUID, list[tuple[datetime, datetime]]] = {}
    for h in rows:
        out.setdefault(h.user_id, [])
        for d in (day - timedelta(days=1), day):
            if h.weekday == d.weekday():
                ends = d + timedelta(days=1) if h.closes <= h.opens else d
                out[h.user_id].append((datetime.combine(d, h.opens, tzinfo=tz), datetime.combine(ends, h.closes, tzinfo=tz)))
    return out


def time_off(session: Session, business_id: uuid.UUID, people: list[uuid.UUID], since: datetime, until: datetime) -> list[tuple[uuid.UUID, datetime, datetime]]:
    """Team members' time off overlapping [since, until)."""
    if not people:
        return []
    return [(t.user_id, t.starts_at, t.ends_at) for t in session.scalars(select(StaffTimeOff).where(
        StaffTimeOff.business_id == business_id, StaffTimeOff.user_id.in_(people), StaffTimeOff.starts_at < until, StaffTimeOff.ends_at > since))]


def book(
    session: Session,
    business: Business,
    service: Service,
    start: datetime,
    *,
    staff_id: uuid.UUID | None,
    party_size: int,
    name: str,
    email: str,
    phone: str | None,
    notes: str | None,
    customer_id: uuid.UUID | None,
    except_hold: uuid.UUID | None = None,
    walk_in: bool = False,
    add_ons: list[dict] | None = None,
    size: str | None = None,
    guests: int | None = None,
) -> Booking:
    """Books the time if it's still free. Raises 409 if someone just took it."""
    # One booking at a time per business, so the check below can't race another booking.
    session.execute(text("SELECT pg_advisory_xact_lock(hashtextextended(:key, 0))"), {"key": f"bookings:{business.id}"})
    local_start = start.astimezone(zone(business))
    add_ons = add_ons or []
    base_price, size_extra = by_size(service, size)
    extra = add_on_minutes(add_ons) + size_extra
    slot = next((s for s in day_slots(session, business, service, local_start.date(), except_hold=except_hold, walk_in=walk_in, extra_minutes=extra)
                 if s.start == local_start), None)
    if slot is None:
        raise HTTPException(status.HTTP_409_CONFLICT, "That time isn't available anymore. Please pick another.")

    chosen: uuid.UUID | None = None
    others: list[uuid.UUID] = []  # side by side: the other team members on it
    if service.max_party and party_size > service.max_party:
        raise HTTPException(
            status.HTTP_422_UNPROCESSABLE_CONTENT, f"For groups over {service.max_party}, please contact us directly"
        )
    if is_group(service):
        if party_size > (slot.seats_left or 0):
            left = slot.seats_left or 0
            raise HTTPException(status.HTTP_409_CONFLICT, f"Only {left} {'spot' if left == 1 else 'spots'} left at that time")
        chosen = slot.staff[0] if slot.staff else None  # the class's instructor
    else:
        needed = service.staff_needed or 1
        if party_size != needed:
            raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT,
                                "This service is for one person per booking" if needed == 1 else f"This is booked for {needed} people together")
        if staff_id is not None:
            if staff_id not in slot.staff:
                raise HTTPException(status.HTTP_409_CONFLICT, "That team member isn't free then. Please pick another time.")
            chosen = staff_id
        elif slot.staff:
            chosen = slot.staff[0]
        others = [p for p in slot.staff if p != chosen][: needed - 1] if needed > 1 else []

    length = timedelta(minutes=service.duration_minutes + extra)
    booking = Booking(
        business_id=business.id,
        service_id=service.id,
        service_name=service.name,
        staff_user_id=chosen,
        customer_id=customer_id,
        name=name.strip(),
        email=email.lower(),
        phone=phone,
        notes=notes,
        party_size=party_size,
        starts_at=local_start,
        ends_at=local_start + length,
        blocked_until=local_start + length + timedelta(minutes=service.buffer_minutes),
        price_cents=(base_price + add_on_cents(add_ons)) * party_size + party_cents(service, guests),
        guests=guests if service.included_guests is not None else None,
        size=size if service.size_options else None,
        add_ons=add_ons,
        room_id=slot.rooms[0] if slot.rooms else None,  # the first free room, in the service's order
        extra_staff_ids=others if not is_group(service) else [],
        status="confirmed",
    )
    session.add(booking)
    session.commit()
    return booking


def move(session: Session, business: Business, booking: Booking, service: Service, start: datetime, *,
         staff_id: uuid.UUID | None = None, walk_in: bool = False) -> None:
    """Moves a booking to a new time if it's free (the booking's own place doesn't count against
    it). Keeps everything else: payment, class pack credits, discount. Raises 409 (nothing changed)."""
    session.execute(text("SELECT pg_advisory_xact_lock(hashtextextended(:key, 0))"), {"key": f"bookings:{business.id}"})
    status_was = booking.status
    booking.status = "cancelled"  # just while checking, so it doesn't block itself
    session.flush()
    local = start.astimezone(zone(business))

    def fail(message: str) -> HTTPException:
        session.rollback()
        return HTTPException(status.HTTP_409_CONFLICT, message)

    extra = add_on_minutes(booking.add_ons or []) + by_size(service, booking.size)[1]  # moved with the same add-ons and size
    slot = next((s for s in day_slots(session, business, service, local.date(), walk_in=walk_in, extra_minutes=extra) if s.start == local), None)
    if slot is None:
        raise fail("That time isn't available. Please pick another.")
    if is_group(service):
        if booking.party_size > (slot.seats_left or 0):
            raise fail(f"Only {slot.seats_left or 0} spots left at that time")
        chosen = slot.staff[0] if slot.staff else None
    elif staff_id is not None:
        if staff_id not in slot.staff:
            raise fail("That team member isn't free then. Please pick another time.")
        chosen = staff_id
    else:
        chosen = booking.staff_user_id if booking.staff_user_id in slot.staff else (slot.staff[0] if slot.staff else None)
    if not is_group(service) and (service.staff_needed or 1) > 1:  # side by side: keep the same partners where they're free
        rest = [p for p in slot.staff if p != chosen]
        keep = [p for p in booking.extra_staff_ids if p in rest]
        booking.extra_staff_ids = (keep + [p for p in rest if p not in keep])[: service.staff_needed - 1]
    length = timedelta(minutes=service.duration_minutes + extra)
    if slot.rooms:  # keep the same room if it's free then, otherwise the first free one
        booking.room_id = booking.room_id if booking.room_id in slot.rooms else slot.rooms[0]
    elif not service.room_ids:
        booking.room_id = None
    booking.starts_at, booking.ends_at = local, local + length
    booking.blocked_until = local + length + timedelta(minutes=service.buffer_minutes)
    booking.staff_user_id, booking.status = chosen, status_was
