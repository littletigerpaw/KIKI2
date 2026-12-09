"""Hours & rules for every module.

The business has one set of opening hours (scope "") and closed days that apply everywhere.
A module that takes orders or bookings at set times (bookings, table reservations, online
ordering, rentals) can keep its own hours instead, e.g. a kitchen taking orders 11am to 9pm
while the shop is open 9 to 5. Closed days (holidays) always apply to everything.

Each module also has its own rules (notice, how far ahead, cancellation, last orders, when
ticket sales close), stored in `businesses.module_rules[module]`. Bookings' notice, how far
ahead and time step stay in their original business columns.
"""

import uuid
from dataclasses import dataclass
from datetime import date, datetime, time, timedelta

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models import Business, Closure, OpeningHours

# Modules that can keep their own opening hours.
TIMED = ("bookings", "reservations", "menu", "rentals")


@dataclass(frozen=True)
class Rule:
    key: str
    label: str
    help: str
    unit: str  # minutes | hours | days
    default: int
    lo: int
    hi: int


_NOTICE = Rule("min_notice_minutes", "Minimum notice", "How soon before the start time someone can book online.", "minutes", 60, 0, 20160)
_AHEAD = Rule("max_days_ahead", "Book up to", "How far ahead customers can book.", "days", 60, 1, 365)
_CANCEL = Rule("cancel_hours", "Customers can cancel up to", "Before the start time. 0 = any time before it starts.", "hours", 0, 0, 720)
_SALES = Rule("sales_close_minutes", "Online sales close", "Before each date starts. 0 = right up to the start.", "minutes", 0, 0, 10080)

RULES: dict[str, list[Rule]] = {
    "bookings": [
        _NOTICE, _AHEAD,
        Rule("slot_minutes", "Start times every", "How often an appointment can start (e.g. every 30 minutes).", "minutes", 30, 5, 240),
        _CANCEL,
    ],
    "reservations": [_NOTICE, _AHEAD, _CANCEL],
    "menu": [
        Rule("last_order_minutes", "Last orders", "Stop taking orders this long before closing.", "minutes", 0, 0, 240),
        Rule("schedule_days", "Order ahead up to", "Days ahead customers can schedule an order (0 = today only).", "days", 1, 0, 14),
    ],
    "rentals": [
        Rule("min_notice_hours", "Minimum notice", "How soon before pickup someone can book online.", "hours", 0, 0, 720),
        Rule("max_days_ahead", "Book up to", "How far ahead customers can book.", "days", 365, 1, 730),
    ],
    "tours": [_SALES],
    "events": [_SALES],
}

# Bookings' rules that live in business columns.
_COLUMNS = ("min_notice_minutes", "max_days_ahead", "slot_minutes")


def own_hours(business: Business, module: str) -> bool:
    return module in TIMED and bool((business.module_rules or {}).get(module, {}).get("own_hours"))


def scope(business: Business, module: str) -> str:
    """Which hours a module follows: its own, or the business's ("")."""
    return module if own_hours(business, module) else ""


def rules(business: Business, module: str) -> dict[str, int]:
    """The module's rules, with defaults for anything not set. Table reservations start from
    the booking rules until changed."""
    saved = (business.module_rules or {}).get(module, {})
    out = {}
    for r in RULES.get(module, []):
        if module == "bookings" and r.key in _COLUMNS:
            out[r.key] = getattr(business, r.key)
        elif r.key in saved:
            out[r.key] = int(saved[r.key])
        elif module == "reservations" and r.key in _COLUMNS:
            out[r.key] = getattr(business, r.key)
        else:
            out[r.key] = r.default
    return out


def rule(business: Business, module: str, key: str) -> int:
    return rules(business, module)[key]


def save_rules(business: Business, module: str, own: bool | None, values: dict[str, int]) -> None:
    """Values must already be checked against RULES."""
    current = dict((business.module_rules or {}).get(module, {}))
    for k, v in values.items():
        if module == "bookings" and k in _COLUMNS:
            setattr(business, k, v)
        else:
            current[k] = v
    if own is not None and module in TIMED:
        current["own_hours"] = own
    business.module_rules = {**(business.module_rules or {}), module: current}  # a new dict, so the change is saved


def weekly(session: Session, business_id: uuid.UUID, scope_: str) -> list[OpeningHours]:
    return list(session.scalars(select(OpeningHours).where(OpeningHours.business_id == business_id, OpeningHours.scope == scope_)
                                .order_by(OpeningHours.weekday, OpeningHours.opens)))


def has_hours(session: Session, business: Business, module: str) -> bool:
    return session.scalar(select(OpeningHours.id).where(OpeningHours.business_id == business.id, OpeningHours.scope == scope(business, module)).limit(1)) is not None


def closed(session: Session, business_id: uuid.UUID, day: date) -> bool:
    return session.get(Closure, (business_id, day)) is not None


def open_periods(session: Session, business: Business, module: str, day: date, tz) -> list[tuple[datetime, datetime]]:
    """When the module is open on this day (local times); none on a closed day."""
    if closed(session, business.id, day):
        return []
    rows = session.scalars(select(OpeningHours).where(OpeningHours.business_id == business.id, OpeningHours.scope == scope(business, module),
                                                      OpeningHours.weekday == day.weekday()).order_by(OpeningHours.opens))
    return [(datetime.combine(day, h.opens, tzinfo=tz), datetime.combine(day, h.closes, tzinfo=tz)) for h in rows]


def period_times(session: Session, business: Business, module: str, day: date) -> list[tuple[time, time]]:
    """The day's open periods as plain times (for code that builds its own datetimes)."""
    if closed(session, business.id, day):
        return []
    rows = session.scalars(select(OpeningHours).where(OpeningHours.business_id == business.id, OpeningHours.scope == scope(business, module),
                                                      OpeningHours.weekday == day.weekday()).order_by(OpeningHours.opens))
    return [(h.opens, h.closes) for h in rows]


def open_on(session: Session, business: Business, module: str, day: date) -> bool:
    """Open at all that day? Without hours set, every day but closed days counts as open."""
    if closed(session, business.id, day):
        return False
    return not has_hours(session, business, module) or bool(period_times(session, business, module, day))


def sales_close(business: Business, kind: str) -> timedelta:
    """How long before a tour or event date online sales stop."""
    return timedelta(minutes=rule(business, "tours" if kind == "tour" else "events", "sales_close_minutes"))
