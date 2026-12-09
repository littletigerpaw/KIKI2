"""The dashboard home: today's agenda across every module, a few live counts, and a setup
checklist that fits the business's industry and tools."""

import uuid
from datetime import UTC, date, datetime, time, timedelta
from typing import Annotated
from zoneinfo import ZoneInfo

from fastapi import APIRouter, Depends
from pydantic import BaseModel
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app import hours as module_hours
from app.auth import CurrentUser, require_member
from app.db import get_session
from app.models import (
    Booking, Business, BusinessModule, Event, FoodOrder, MemberPlan, Membership, MenuItem, OpeningHours, Order, PackPlan, Product,
    Property, Rental, RentalItem, Service, Site, TicketSession, Tour, User,
)
from app.scheduling import TAKEN
from app.ticketing import sold

router = APIRouter(prefix="/businesses/{business_id}", tags=["overview"])
SessionDep = Annotated[Session, Depends(get_session)]
ACTIVE_FOOD = ("new", "preparing", "ready", "out_for_delivery")


class AgendaItem(BaseModel):
    at: datetime
    kind: str  # appointment | class | event | tour | pickup | return | food
    title: str
    detail: str
    page: str  # the dashboard page it's managed on, e.g. "bookings"
    done: bool = False  # finished, checked in, returned


class Count(BaseModel):
    label: str
    value: int
    page: str
    attention: bool = False  # needs someone to act


class Today(BaseModel):
    day: date
    timezone: str
    counts: list[Count]
    agenda: list[AgendaItem]


def _modules(session: Session, business_id: uuid.UUID) -> set[str]:
    return set(session.scalars(select(BusinessModule.module).where(BusinessModule.business_id == business_id, BusinessModule.enabled)))


def _name(u: User | None) -> str | None:
    return (u.display_name or u.email.split("@")[0]) if u else None


@router.get("/today", response_model=Today)
def today(business_id: uuid.UUID, user: CurrentUser, session: SessionDep) -> Today:
    """Everything happening today, soonest first, and what needs attention."""
    require_member(session, user, business_id)
    business = session.get(Business, business_id)
    assert business is not None
    tz = ZoneInfo(business.timezone)
    day = datetime.now(UTC).astimezone(tz).date()
    start = datetime.combine(day, time.min, tzinfo=tz)
    end = start + timedelta(days=1)
    on = _modules(session, business_id)
    agenda: list[AgendaItem] = []
    counts: list[Count] = []

    if on & {"bookings", "reservations"}:
        bookings = list(session.scalars(select(Booking).where(Booking.business_id == business_id, Booking.status.in_(TAKEN),
                                                              Booking.starts_at >= start, Booking.starts_at < end).order_by(Booking.starts_at)))
        services = {s.id: s for s in session.scalars(select(Service).where(Service.business_id == business_id))}
        staff = {u.id: u for u in session.scalars(select(User).where(User.id.in_({b.staff_user_id for b in bookings if b.staff_user_id})))}
        classes: dict[tuple[uuid.UUID, datetime], list[Booking]] = {}
        for b in bookings:
            svc = services.get(b.service_id) if b.service_id else None
            if svc is not None and svc.kind == "service" and svc.capacity > 1:
                classes.setdefault((svc.id, b.starts_at), []).append(b)
                continue
            who = _name(staff.get(b.staff_user_id)) if b.staff_user_id else None
            table = svc is not None and svc.kind == "table"
            agenda.append(AgendaItem(at=b.starts_at, kind="table" if table else "appointment",
                                     title=f"Table for {b.party_size}" if table else b.service_name,
                                     detail=f"{b.name}{f' with {who}' if who and not table else ''}{' · no-show' if b.status == 'no_show' else ''}",
                                     page="bookings", done=b.status != "confirmed"))
        # Timetabled classes show even before anyone books (and when cancelled).
        if "bookings" in on:
            from app.api.classes import _week

            for c in _week(session, business, day, 1, team=True).sessions:
                classes.pop((c.service_id, c.starts_at), None)
                if c.status == "cancelled":
                    detail = f"Cancelled{f': {c.cancel_reason}' if c.cancel_reason else ''}"
                else:
                    detail = f"{c.booked} of {c.capacity} booked{f' · {c.checked_in} here' if c.checked_in else ''}{f' · {c.waiting} waiting' if c.waiting else ''}"
                    detail += f" · {c.instructor.name}" if c.instructor else ""
                agenda.append(AgendaItem(at=c.starts_at, kind="class", title=c.name, detail=detail, page="bookings",
                                         done=c.status == "cancelled" or bool(c.booked and c.checked_in and c.checked_in >= c.booked)))
        for (sid, at), group in classes.items():
            svc = services[sid]
            booked = sum(b.party_size for b in group)
            here = sum(b.party_size for b in group if b.status == "completed")
            teacher = _name(staff.get(group[0].staff_user_id)) if group[0].staff_user_id else None
            agenda.append(AgendaItem(at=at, kind="class", title=svc.name, page="bookings", done=here >= booked,
                                     detail=f"{booked} of {svc.capacity} booked{f' · {here} here' if here else ''}{f' · {teacher}' if teacher else ''}"))
        counts.append(Count(label="Bookings today", value=sum(b.party_size if services.get(b.service_id) and services[b.service_id].capacity > 1 else 1
                                                                for b in bookings), page="bookings"))

    if on & {"events", "tours"}:
        dates = list(session.scalars(select(TicketSession).where(TicketSession.business_id == business_id, TicketSession.status == "scheduled",
                                                                 TicketSession.starts_at >= start, TicketSession.starts_at < end).order_by(TicketSession.starts_at)))
        if dates:
            taken = sold(session, [d.id for d in dates])
            names = {e.id: e.name for e in session.scalars(select(Event).where(Event.business_id == business_id))}
            names |= {t.id: t.name for t in session.scalars(select(Tour).where(Tour.business_id == business_id))}
            for d in dates:
                n = taken[d.id][""] - taken[d.id].get("held", 0)
                agenda.append(AgendaItem(at=d.starts_at, kind=d.kind, title=names.get(d.parent_id, "Date"), detail=f"{n} of {d.capacity} tickets sold",
                                         page="events" if d.kind == "event" else "tours"))
        counts.append(Count(label="Event & tour dates today", value=len(dates), page="events" if "events" in on else "tours"))

    if "rentals" in on:
        out = list(session.scalars(select(Rental).where(Rental.business_id == business_id, Rental.status.in_(("confirmed", "out")),
                                                        ((Rental.starts_at >= start) & (Rental.starts_at < end)) | ((Rental.ends_at >= start) & (Rental.ends_at < end)))))
        for r in out:
            if start <= r.starts_at < end:
                agenda.append(AgendaItem(at=r.starts_at, kind="pickup", title=f"Pickup: {r.item_name}{f' × {r.quantity}' if r.quantity > 1 else ''}",
                                         detail=f"#{r.number} · {r.name}", page="rentals", done=r.status == "out"))
            if start <= r.ends_at < end:
                agenda.append(AgendaItem(at=r.ends_at, kind="return", title=f"Return: {r.item_name}{f' × {r.quantity}' if r.quantity > 1 else ''}",
                                         detail=f"#{r.number} · {r.name}", page="rentals"))
        counts.append(Count(label="Rental pickups & returns", value=len(out), page="rentals"))

    if "menu" in on:
        active = list(session.scalars(select(FoodOrder).where(FoodOrder.business_id == business_id, FoodOrder.status.in_(ACTIVE_FOOD))))
        for f in active:
            if f.scheduled_for and start <= f.scheduled_for < end:
                agenda.append(AgendaItem(at=f.scheduled_for, kind="food", title=f"Order #{f.number} ({f.kind})", detail=f.name, page="kitchen"))
        counts.append(Count(label="Food orders in progress", value=len(active), page="kitchen", attention=any(f.status == "new" for f in active)))

    if "products" in on:
        to_ship = session.scalar(select(func.count()).where(Order.business_id == business_id, Order.status == "paid")) or 0
        counts.append(Count(label="Online orders to fulfil", value=to_ship, page="orders", attention=to_ship > 0))

    agenda.sort(key=lambda a: (a.at, a.title))
    return Today(day=day, timezone=business.timezone, counts=counts, agenda=agenda[:60])


class Step(BaseModel):
    key: str
    label: str
    hint: str
    done: bool
    page: str  # dashboard page; "" = the home page
    optional: bool = False


# Module -> (what to add first, the model to count, its dashboard page).
FIRST: dict[str, tuple[str, type, str]] = {
    "products": ("a product", Product, "products"),
    "bookings": ("a service you can be booked for", Service, "bookings"),
    "menu": ("your menu", MenuItem, "menu"),
    "tours": ("a tour", Tour, "tours"),
    "events": ("an event", Event, "events"),
    "rentals": ("something to rent", RentalItem, "rentals"),
    "listings": ("a listing", Property, "listings"),
    "memberships": ("a membership plan", MemberPlan, "memberships"),
    "packs": ("a class pack", PackPlan, "packs"),
}
HOURS_PAGE = {"bookings": "bookings", "reservations": "bookings", "menu": "menu", "rentals": "rentals"}


@router.get("/setup", response_model=list[Step])
def setup(business_id: uuid.UUID, user: CurrentUser, session: SessionDep) -> list[Step]:
    """What's left to get the business ready, in a sensible order (only for the tools it uses)."""
    require_member(session, user, business_id)
    business = session.get(Business, business_id)
    assert business is not None
    on = _modules(session, business_id)
    steps: list[Step] = []

    timed = [m for m in module_hours.TIMED if m in on]
    if timed:
        has = session.scalar(select(OpeningHours.id).where(OpeningHours.business_id == business_id).limit(1)) is not None
        steps.append(Step(key="hours", label="Set your opening hours", hint="When customers can book, order or pick up.", done=has, page=HOURS_PAGE[timed[0]]))
    for module, (what, model, page) in FIRST.items():
        if module not in on:
            continue
        q = select(func.count()).select_from(model).where(model.business_id == business_id)
        if model is Service:
            q = q.where(Service.kind == "service")
        n = session.scalar(q) or 0
        steps.append(Step(key=f"first_{module}", label=f"Add {what}", hint="We added samples to start from. Edit them to make them yours." if n else "", done=n > 0, page=page))
    steps.append(Step(key="payments", label="Connect payments", hint="Take cards, Apple Pay and Google Pay. Money goes straight to your bank.",
                      done=bool(business.stripe_account_id), page="settings"))
    prof = business.profile or {}
    steps.append(Step(key="profile", label="Add your logo and contact details", hint="Shown on your store and in Google and link previews.",
                      done=bool(prof.get("logo_url") or prof.get("phone") or prof.get("address")), page="settings"))
    published = session.scalar(select(Site.id).where(Site.business_id == business_id, Site.published_at.is_not(None)).limit(1)) is not None
    steps.append(Step(key="website", label="Publish your website", hint="Your free address works the moment you publish.", done=published, page=""))
    team = session.scalar(select(func.count()).where(Membership.business_id == business_id)) or 0
    steps.append(Step(key="team", label="Invite your team", hint="Give staff their own login.", done=team > 1, page="", optional=True))
    return steps
