"""Rentals: when a rental starts and ends, how many units are free, and what it costs.

- Hourly items (kayaks, bikes): a start time and a number of hours.
- Daily items (gear, cars): pick up on the first day at pickup_time, return on the last day at
  return_time (a 1-day rental is pickup and return the same day).
- Nightly items (cabins, campsites): check in at pickup_time, check out at return_time `length`
  nights later.

A rental blocks its units until it ends plus the item's turnover time (cleaning, charging).
Booking locks the item so two people can't take the last unit at the same moment.
"""

import calendar as cal
from dataclasses import dataclass
from datetime import UTC, date, datetime, timedelta
from zoneinfo import ZoneInfo

from fastapi import HTTPException, status
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.models import Rental, RentalItem

ACTIVE = ("confirmed", "out")
STEP = timedelta(minutes=30)  # hourly start times are offered every half hour


def window(item: RentalItem, tz: str, length: int, start_date: date | None = None, start: datetime | None = None) -> tuple[datetime, datetime]:
    zone = ZoneInfo(tz)
    if item.rate_unit == "hour":
        if start is None or start.tzinfo is None:
            raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, "Choose a start time")
        return start, start + timedelta(hours=length)
    if start_date is None:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, "Choose a date")
    begins = datetime.combine(start_date, item.pickup_time, tzinfo=zone)
    last = start_date + timedelta(days=length - 1 if item.rate_unit == "day" else length)
    return begins, datetime.combine(last, item.return_time, tzinfo=zone)


def in_use(session: Session, item: RentalItem, starts: datetime, ends: datetime, exclude: object = None) -> int:
    """Units already rented for any part of [starts, ends + turnover)."""
    q = select(func.coalesce(func.sum(Rental.quantity), 0)).where(
        Rental.item_id == item.id, Rental.status.in_(ACTIVE),
        Rental.starts_at < ends + timedelta(minutes=item.buffer_minutes), Rental.blocked_until > starts,
    )
    if exclude is not None:
        q = q.where(Rental.id != exclude)
    return session.scalar(q) or 0


def left(session: Session, item: RentalItem, starts: datetime, ends: datetime) -> int:
    return max(item.units - in_use(session, item, starts, ends), 0)


def check(item: RentalItem, length: int, starts: datetime) -> None:
    unit = {"hour": "hour", "day": "day", "night": "night"}[item.rate_unit]
    if not item.min_length <= length <= item.max_length:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, f"Choose {item.min_length} to {item.max_length} {unit}s")
    if starts <= datetime.now(UTC):
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, "Choose a time in the future")


def _in_season(day: date, start: str, end: str) -> bool:
    """`start`/`end` are "MM-DD"; a season can wrap the new year (Dec 15 – Jan 5)."""
    md = day.strftime("%m-%d")
    return start <= md <= end if start <= end else (md >= start or md <= end)


def nightly(item: RentalItem, night: date) -> tuple[int, str]:
    """(price, why) for one night or day: a season's price, else the weekend price (Fri/Sat nights), else the normal one."""
    for s in item.seasons or []:
        if _in_season(night, s["start"], s["end"]):
            return int(s["price_cents"]), s.get("name") or "Season"
    if item.rate_unit == "night" and item.weekend_price_cents is not None and night.weekday() in (4, 5):
        return item.weekend_price_cents, "Weekend"
    return item.price_cents, ""


def breakdown(item: RentalItem, length: int, quantity: int, start: date | None = None) -> tuple[list[tuple[date, int, str]], int]:
    """(each night/day with its price and why, the cleaning fee) for a stay starting `start`."""
    if item.rate_unit == "hour" or start is None:
        return [], item.cleaning_fee_cents * quantity
    return [(start + timedelta(days=i), *nightly(item, start + timedelta(days=i))) for i in range(length)], item.cleaning_fee_cents * quantity


def price(item: RentalItem, length: int, quantity: int, start: date | None = None) -> int:
    """The rental's price before tax: night by night (seasons, weekends) plus the cleaning fee."""
    nights, fee = breakdown(item, length, quantity, start)
    if not nights:
        return item.price_cents * length * quantity + fee
    return sum(p for _, p, _ in nights) * quantity + fee


@dataclass
class Day:
    date: date
    left: int


def month(session: Session, item: RentalItem, tz: str, first: date, length: int) -> list[Day]:
    """Daily/nightly items: how many are free for a `length` rental starting each day of the month."""
    today = datetime.now(ZoneInfo(tz)).date()
    out = []
    for d in range(1, cal.monthrange(first.year, first.month)[1] + 1):
        day = first.replace(day=d)
        if day < today:
            out.append(Day(day, 0))
            continue
        starts, ends = window(item, tz, length, start_date=day)
        out.append(Day(day, left(session, item, starts, ends) if starts > datetime.now(UTC) else 0))
    return out


@dataclass
class Slot:
    start: datetime
    left: int


def times(session: Session, item: RentalItem, tz: str, day: date, hours: int) -> list[Slot]:
    """Hourly items: start times that day (between pickup and return times) and how many are free."""
    zone = ZoneInfo(tz)
    t = datetime.combine(day, item.pickup_time, tzinfo=zone)
    closes = datetime.combine(day, item.return_time, tzinfo=zone)
    now = datetime.now(UTC)
    out = []
    while t + timedelta(hours=hours) <= closes:
        if t > now:
            out.append(Slot(t, left(session, item, t, t + timedelta(hours=hours))))
        t += STEP
    return out


def next_number(session: Session, business_id: object) -> int:
    return (session.scalar(select(func.max(Rental.number)).where(Rental.business_id == business_id)) or 1000) + 1

