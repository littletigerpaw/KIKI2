"""Reports (Pro and Premium): sales across every module for a date range, compared with the period
before, by day and by source, top sellers, customers and members.

"Sales" is money taken: online and in-store orders, food orders, tickets, rentals, class packs,
gift cards sold, paid invoices, and appointments/classes (paid at the visit; ones paid with class
pack credits count when the pack was sold). Parts paid with a gift card are left out, since the
gift card itself was counted when it was sold. Cancelled, declined and unpaid ones don't count.
"""

import uuid
from collections import defaultdict
from datetime import UTC, date, datetime, time, timedelta
from typing import Annotated
from zoneinfo import ZoneInfo

from fastapi import APIRouter, Depends, HTTPException, Query, status
from pydantic import BaseModel
from sqlalchemy import case, func, select
from sqlalchemy.orm import Session

from app import billing
from app.auth import CurrentUser, require_member
from app.config import get_settings
from app.db import get_session
from app.models import (
    Booking, Business, BusinessModule, Customer, Document, FoodOrder, FoodOrderItem, GiftCard, Member, Membership, Order, OrderItem, Pack, Rental,
    Service, TicketOrder, TimeEntry, User,
)

router = APIRouter(prefix="/businesses/{business_id}/reports", tags=["reports"])
SessionDep = Annotated[Session, Depends(get_session)]
REPORT_PLANS = ("pro", "premium")

SOURCES = {
    "online": "Online store", "pos": "In store", "food": "Food orders", "tickets": "Tickets", "rentals": "Rentals",
    "bookings": "Appointments & classes", "packs": "Class packs", "gift_cards": "Gift cards sold", "invoices": "Invoices",
}


def allowed(business: Business) -> bool:
    """Reports are on Pro and Premium. Locally, a business without a plan gets them, for trying out."""
    if business.subscription_status in billing.ACTIVE:
        return business.plan in REPORT_PLANS
    return get_settings().app_env != "production" and business.subscription_status == "none"


class Source(BaseModel):
    key: str
    label: str
    cents: int
    count: int


class Day(BaseModel):
    date: date
    cents: int
    count: int


class TopItem(BaseModel):
    name: str
    source: str
    quantity: int
    cents: int


class Report(BaseModel):
    start: date
    end: date
    timezone: str
    total_cents: int
    count: int  # sales (orders, bookings, tickets...)
    average_cents: int
    previous_total_cents: int  # the same number of days just before
    previous_count: int
    sources: list[Source]
    days: list[Day]
    top_items: list[TopItem]
    customers: int  # different people who bought
    repeat_customers: int  # bought more than once in the period
    new_accounts: int  # store accounts created in the period
    active_members: int
    members_monthly_cents: int  # what active memberships bring in a month (yearly ones / 12)


Sale = tuple[str, datetime, int, str]  # (source, when, cents, who)


def _sales(session: Session, business_id: uuid.UUID, since: datetime, until: datetime) -> list[Sale]:
    out: list[Sale] = []
    for src, when, cents, who in session.execute(
        select(Order.source, Order.created_at, Order.total_cents - Order.gift_cents, Order.email)
        .where(Order.business_id == business_id, Order.status.not_in(["cancelled", "pending"]), Order.created_at >= since, Order.created_at < until)
    ):
        out.append(("pos" if src == "pos" else "online", when, cents, who))
    rows = [
        (select(FoodOrder.created_at, FoodOrder.total_cents - FoodOrder.gift_cents, FoodOrder.email)
         .where(FoodOrder.business_id == business_id, FoodOrder.status != "cancelled", FoodOrder.created_at >= since, FoodOrder.created_at < until), "food"),
        (select(TicketOrder.created_at, TicketOrder.total_cents - TicketOrder.gift_cents, TicketOrder.email)
         .where(TicketOrder.business_id == business_id, TicketOrder.status == "confirmed", TicketOrder.created_at >= since, TicketOrder.created_at < until), "tickets"),
        (select(Rental.created_at, Rental.total_cents - Rental.gift_cents, Rental.email)
         .where(Rental.business_id == business_id, Rental.status != "cancelled", Rental.created_at >= since, Rental.created_at < until), "rentals"),
        # Checked out at the visit: what was actually taken (online + at the visit + tip). Otherwise visits
        # that happened (or will) count at their price, and no-shows / cancellations what was kept online.
        # Paid at the Register: that sale counts the visit (and tip); only what was paid online counts here.
        (select(Booking.starts_at, case(
            (Booking.settled_order_id.is_not(None), Booking.paid_cents - Booking.refunded_cents),
            (Booking.checked_out_at.is_not(None), Booking.paid_cents - Booking.refunded_cents + Booking.visit_paid_cents + Booking.tip_cents),
            (Booking.status.in_(["confirmed", "completed"]) & (Booking.pack_credits == 0), Booking.price_cents),
            else_=Booking.paid_cents - Booking.refunded_cents), Booking.email)
         .where(Booking.business_id == business_id, Booking.starts_at >= since, Booking.starts_at < until,
                Booking.checked_out_at.is_not(None) | (Booking.status.in_(["confirmed", "completed"]) & (Booking.pack_credits == 0))
                | (Booking.paid_cents > Booking.refunded_cents)), "bookings"),
        (select(Pack.created_at, Pack.price_cents, Pack.holder_email)
         .where(Pack.business_id == business_id, Pack.source == "sold", Pack.created_at >= since, Pack.created_at < until), "packs"),
        (select(GiftCard.created_at, GiftCard.initial_cents, func.coalesce(GiftCard.purchaser_email, ""))
         .where(GiftCard.business_id == business_id, GiftCard.source == "sold", GiftCard.created_at >= since, GiftCard.created_at < until), "gift_cards"),
        (select(Document.paid_at, Document.total_cents, Document.customer_email)
         .where(Document.business_id == business_id, Document.paid_at.is_not(None), Document.paid_at >= since, Document.paid_at < until), "invoices"),
    ]
    for q, src in rows:
        out.extend((src, when, int(cents or 0), (who or "").lower()) for when, cents, who in session.execute(q))
    return out


def _top(session: Session, business_id: uuid.UUID, since: datetime, until: datetime) -> list[TopItem]:
    found: dict[tuple[str, str], list[int]] = defaultdict(lambda: [0, 0])

    def add(name: str, source: str, qty: int, cents: int) -> None:
        found[(name, source)][0] += qty
        found[(name, source)][1] += cents

    for name, src, qty, cents in session.execute(
        select(OrderItem.name, Order.source, func.sum(OrderItem.quantity), func.sum(OrderItem.quantity * OrderItem.unit_price_cents))
        .join(Order, Order.id == OrderItem.order_id)
        .where(Order.business_id == business_id, Order.status.not_in(["cancelled", "pending"]), Order.created_at >= since, Order.created_at < until)
        .group_by(OrderItem.name, Order.source)
    ):
        add(name, "pos" if src == "pos" else "online", int(qty), int(cents))
    for name, qty, cents in session.execute(
        select(FoodOrderItem.name, func.sum(FoodOrderItem.quantity), func.sum(FoodOrderItem.quantity * FoodOrderItem.unit_price_cents))
        .join(FoodOrder, FoodOrder.id == FoodOrderItem.order_id)
        .where(FoodOrder.business_id == business_id, FoodOrder.status != "cancelled", FoodOrder.created_at >= since, FoodOrder.created_at < until)
        .group_by(FoodOrderItem.name)
    ):
        add(name, "food", int(qty), int(cents))
    for name, qty, cents in session.execute(
        select(TicketOrder.parent_name, func.sum(TicketOrder.quantity), func.sum(TicketOrder.total_cents))
        .where(TicketOrder.business_id == business_id, TicketOrder.status == "confirmed", TicketOrder.created_at >= since, TicketOrder.created_at < until)
        .group_by(TicketOrder.parent_name)
    ):
        add(name, "tickets", int(qty), int(cents))
    for name, qty, cents in session.execute(
        select(Rental.item_name, func.sum(Rental.quantity), func.sum(Rental.total_cents))
        .where(Rental.business_id == business_id, Rental.status != "cancelled", Rental.created_at >= since, Rental.created_at < until)
        .group_by(Rental.item_name)
    ):
        add(name, "rentals", int(qty), int(cents))
    for name, qty, cents in session.execute(
        select(Booking.service_name, func.sum(Booking.party_size), func.sum(Booking.price_cents))
        .where(Booking.business_id == business_id, Booking.status.in_(["confirmed", "completed"]), Booking.starts_at >= since, Booking.starts_at < until)
        .group_by(Booking.service_name)
    ):
        add(name, "bookings", int(qty), int(cents))
    for name, qty, cents in session.execute(
        select(Pack.name, func.count(), func.sum(Pack.price_cents))
        .where(Pack.business_id == business_id, Pack.source == "sold", Pack.created_at >= since, Pack.created_at < until).group_by(Pack.name)
    ):
        add(name, "packs", int(qty), int(cents))
    items = [TopItem(name=n, source=s, quantity=q, cents=c) for (n, s), (q, c) in found.items()]
    return sorted(items, key=lambda i: (-i.cents, -i.quantity, i.name))[:10]


@router.get("", response_model=Report)
def report(business_id: uuid.UUID, user: CurrentUser, session: SessionDep,
           start: Annotated[date | None, Query(description="First day (the business's time zone); default 30 days ago")] = None,
           end: Annotated[date | None, Query(description="Last day, included; default today")] = None) -> Report:
    """Owners and admins."""
    require_member(session, user, business_id, minimum_role="admin")
    business = session.get(Business, business_id)
    assert business is not None
    if not allowed(business):
        raise HTTPException(status.HTTP_402_PAYMENT_REQUIRED, "Reports are on the Pro and Premium plans")
    tz = ZoneInfo(business.timezone)
    today = datetime.now(tz).date()
    end = end or today
    start = start or end - timedelta(days=29)
    if start > end or (end - start).days > 365:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, "Pick up to a year, with the start before the end")
    since = datetime.combine(start, time.min, tzinfo=tz)
    until = datetime.combine(end + timedelta(days=1), time.min, tzinfo=tz)
    length = until - since

    sales = _sales(session, business_id, since, until)
    before = _sales(session, business_id, since - length, since)
    by_source: dict[str, list[int]] = defaultdict(lambda: [0, 0])
    by_day: dict[date, list[int]] = defaultdict(lambda: [0, 0])
    buyers: dict[str, int] = defaultdict(int)
    for src, when, cents, who in sales:
        by_source[src][0] += cents
        by_source[src][1] += 1
        d = when.astimezone(tz).date()
        by_day[d][0] += cents
        by_day[d][1] += 1
        if who:
            buyers[who] += 1
    total = sum(s[2] for s in sales)

    on = set(session.scalars(select(BusinessModule.module).where(BusinessModule.business_id == business_id, BusinessModule.enabled)))
    members = list(session.scalars(select(Member).where(Member.business_id == business_id, Member.status.in_(["active", "trialing", "past_due"])))) if "memberships" in on else []
    return Report(
        start=start, end=end, timezone=business.timezone, total_cents=total, count=len(sales), average_cents=total // len(sales) if sales else 0,
        previous_total_cents=sum(s[2] for s in before), previous_count=len(before),
        sources=sorted((Source(key=k, label=SOURCES[k], cents=v[0], count=v[1]) for k, v in by_source.items()), key=lambda s: -s.cents),
        days=[Day(date=start + timedelta(days=i), cents=by_day[start + timedelta(days=i)][0], count=by_day[start + timedelta(days=i)][1])
              for i in range((end - start).days + 1)],
        top_items=_top(session, business_id, since, until),
        customers=len(buyers), repeat_customers=sum(1 for n in buyers.values() if n > 1),
        new_accounts=session.scalar(select(func.count()).where(Customer.business_id == business_id, Customer.created_at >= since, Customer.created_at < until)) or 0,
        active_members=len(members),
        members_monthly_cents=sum(m.price_cents if m.interval == "month" else m.price_cents // 12 for m in members),
    )



# ---------- By team member (for payroll) ----------

class TeamRow(BaseModel):
    user_id: uuid.UUID
    name: str
    appointments: int  # 1-on-1 bookings done (or still to come in the period)
    classes: int  # class sessions taught
    attendees: int  # people in those classes
    no_shows: int
    service_cents: int  # sales from their appointments and classes (before tips)
    tips_cents: int
    in_store_cents: int  # KIKI Register sales they rang up
    hours: float  # on the time clock
    pay_rate_cents: int | None
    commission_percent: float | None
    wages_cents: int  # hours x hourly rate
    commission_cents: int  # service sales x commission
    total_pay_cents: int  # wages + commission + tips


class TeamReport(BaseModel):
    start: date
    end: date
    rows: list[TeamRow]


@router.get("/team", response_model=TeamReport)
def team_report(business_id: uuid.UUID, user: CurrentUser, session: SessionDep,
                start: Annotated[date | None, Query()] = None, end: Annotated[date | None, Query()] = None) -> TeamReport:
    """What each team member did and earned in a period: appointments, classes, sales, tips, hours,
    and pay (hourly wages + commission on their services + tips). Owners and admins; Pro and Premium."""
    require_member(session, user, business_id, minimum_role="admin")
    business = session.get(Business, business_id)
    assert business is not None
    if not allowed(business):
        raise HTTPException(status.HTTP_402_PAYMENT_REQUIRED, "Reports are on the Pro and Premium plans")
    tz = ZoneInfo(business.timezone)
    end = end or datetime.now(tz).date()
    start = start or end - timedelta(days=13)
    if start > end or (end - start).days > 365:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, "Pick up to a year, with the start before the end")
    since = datetime.combine(start, time.min, tzinfo=tz)
    until = datetime.combine(end + timedelta(days=1), time.min, tzinfo=tz)

    members = list(session.execute(select(Membership, User).join(User, User.id == Membership.user_id).where(Membership.business_id == business_id)))
    groups = {s.id for s in session.scalars(select(Service).where(Service.business_id == business_id, Service.capacity > 1))}
    rows: dict[uuid.UUID, dict] = {m.user_id: {"appointments": 0, "sessions": set(), "attendees": 0, "no_shows": 0, "service": 0, "tips": 0,
                                               "in_store": 0, "seconds": 0.0} for m, _ in members}
    for b in session.scalars(select(Booking).where(Booking.business_id == business_id, Booking.staff_user_id.is_not(None),
                                                   Booking.starts_at >= since, Booking.starts_at < until, Booking.status != "cancelled")):
        r = rows.get(b.staff_user_id)
        if r is None:
            continue
        if b.status == "no_show":
            r["no_shows"] += 1
        elif b.service_id in groups:
            r["sessions"].add((b.service_id, b.starts_at))
            r["attendees"] += b.party_size
        else:
            r["appointments"] += 1
        kept = b.paid_cents - b.refunded_cents
        if b.checked_out_at:
            r["service"] += kept + b.visit_paid_cents
            r["tips"] += b.tip_cents
        elif b.status in ("confirmed", "completed") and not b.pack_credits:
            r["service"] += b.price_cents
        else:
            r["service"] += max(kept, 0)
    by_email = {u.email.lower(): m.user_id for m, u in members}
    # Bookings checked out at the Register count for whoever did them (above), not whoever rang them up.
    booking_lines: dict[uuid.UUID, int] = {}
    for oid, cents in session.execute(select(OrderItem.order_id, func.sum(OrderItem.unit_price_cents * OrderItem.quantity))
                                      .where(OrderItem.business_id == business_id, OrderItem.booking_id.is_not(None)).group_by(OrderItem.order_id)):
        booking_lines[oid] = int(cents)
    tip_to_booking = set(session.scalars(select(Booking.settled_order_id).where(Booking.business_id == business_id,
                                                                                Booking.settled_order_id.is_not(None), Booking.tip_cents > 0)))
    for oid, who, total, tip in session.execute(select(Order.id, Order.sold_by, Order.total_cents, Order.tip_cents).where(
            Order.business_id == business_id, Order.source == "pos", Order.status.not_in(["cancelled", "pending"]),
            Order.created_at >= since, Order.created_at < until)):
        uid = by_email.get((who or "").lower())
        if uid in rows:
            rows[uid]["in_store"] += total - (tip or 0) - booking_lines.get(oid, 0)
            if oid not in tip_to_booking:
                rows[uid]["tips"] += tip or 0
    now = datetime.now(UTC)
    for t in session.scalars(select(TimeEntry).where(TimeEntry.business_id == business_id, TimeEntry.clock_in < until,
                                                     (TimeEntry.clock_out.is_(None)) | (TimeEntry.clock_out > since))):
        if t.user_id in rows:
            a, b_ = max(t.clock_in, since), min(t.clock_out or now, until)
            rows[t.user_id]["seconds"] += max((b_ - a).total_seconds(), 0)

    out = []
    for m, u in members:
        r = rows[m.user_id]
        hours = round(r["seconds"] / 3600, 2)
        wages = round(hours * m.pay_rate_cents) if m.pay_rate_cents else 0
        pct = float(m.commission_percent) if m.commission_percent is not None else None
        commission = round(r["service"] * pct / 100) if pct else 0
        out.append(TeamRow(user_id=m.user_id, name=u.display_name or u.email.split("@")[0], appointments=r["appointments"], classes=len(r["sessions"]),
                           attendees=r["attendees"], no_shows=r["no_shows"], service_cents=r["service"], tips_cents=r["tips"], in_store_cents=r["in_store"],
                           hours=hours, pay_rate_cents=m.pay_rate_cents, commission_percent=pct, wages_cents=wages, commission_cents=commission,
                           total_pay_cents=wages + commission + r["tips"]))
    out.sort(key=lambda r: (-r.service_cents - r.in_store_cents, r.name))
    return TeamReport(start=start, end=end, rows=out)
