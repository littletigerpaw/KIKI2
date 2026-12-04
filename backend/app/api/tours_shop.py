"""Tours and tickets on the store: browse tours, pick a date and tickets, buy, see and cancel.

Ticket purchases, ticket pages and cancelling are shared with events (same ticket engine).
"""

import secrets
import uuid
from datetime import UTC, datetime, timedelta
from typing import Annotated

from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException, Query, status
from fastapi.responses import RedirectResponse
from sqlalchemy.dialects.postgresql import insert
from pydantic import BaseModel
from sqlalchemy import select
from sqlalchemy.orm import Session

from app import emails, live, stripe_pay, ticket_payments
from app.api.tickets import OrderOut, expire, orders_out
from app.api.tours import SessionOut, Stop, sessions_out
from app.auth import CustomerEmail, MaybeCustomerEmail
from app.db import get_session
from app.hosts import business_for_host, require_module
from app.models import Business, Customer, PartnerClick, PartnerTour, TicketOrder, TicketSession, Tour
from app.partners import PROVIDER_NAMES, lightframe_url, tracked_link
from app.ticketing import Parent, TicketCheckout, TicketType, buy, can_customer_cancel, price_of, seats_left, sold

router = APIRouter(prefix="/shop", tags=["tours & tickets (store)"])
SessionDep = Annotated[Session, Depends(get_session)]
HostQuery = Annotated[str, Query(max_length=253, description="The store's address the customer is on")]
DAYS_SHOWN = 180


class PublicTour(BaseModel):
    id: uuid.UUID
    name: str
    summary: str
    description: str
    itinerary: list[Stop]
    duration_minutes: int
    meeting_point: str | None
    includes: list[str]
    excludes: list[str]
    bring: list[str]
    languages: list[str]
    difficulty: str | None
    min_age: int | None
    images: list[str]
    ticket_types: list[TicketType]
    max_per_order: int
    cancel_hours: int
    operator_name: str | None  # shown as "Operated by ..." for partner tours
    booking_mode: str  # instant | request
    confirm_hours: int
    from_price_cents: int
    next_departure: datetime | None


class TourDetail(PublicTour):
    departures: list[SessionOut]  # including sold-out ones (left = 0), for the calendar
    live_status: str | None = None  # ok | down, for live tours


def _store(session: Session, host: str, module: str) -> Business:
    business, _ = business_for_host(session, host)
    require_module(session, business, module)
    return business


def _public(tour: Tour, nxt: datetime | None) -> PublicTour:
    types = [TicketType.model_validate(t) for t in tour.ticket_types]
    return PublicTour(
        **{f: getattr(tour, f) for f in PublicTour.model_fields if f not in ("ticket_types", "from_price_cents", "next_departure", "itinerary")},
        itinerary=[Stop.model_validate(s) for s in tour.itinerary],
        ticket_types=types,
        from_price_cents=min(t.price_cents for t in types),
        next_departure=nxt,
    )


def _upcoming(session: Session, tour_ids: list[uuid.UUID]) -> list[TicketSession]:
    now = datetime.now(UTC)
    return list(
        session.scalars(
            select(TicketSession)
            .where(TicketSession.parent_id.in_(tour_ids), TicketSession.status == "scheduled", TicketSession.starts_at > now,
                   TicketSession.starts_at < now + timedelta(days=DAYS_SHOWN))
            .order_by(TicketSession.starts_at)
        )
    ) if tour_ids else []


@router.get("/tours", response_model=list[PublicTour])
def tours(session: SessionDep, host: HostQuery) -> list[PublicTour]:
    business = _store(session, host, "tours")
    found = list(session.scalars(select(Tour).where(Tour.business_id == business.id, Tour.active).order_by(Tour.created_at)))
    upcoming = _upcoming(session, [t.id for t in found])
    nxt = {}
    for s in upcoming:
        nxt.setdefault(s.parent_id, s.starts_at)
    return [_public(t, nxt.get(t.id)) for t in found]


@router.get("/tours/{tour_id}", response_model=TourDetail)
def tour(tour_id: uuid.UUID, session: SessionDep, host: HostQuery) -> TourDetail:
    business = _store(session, host, "tours")
    found = session.scalar(select(Tour).where(Tour.id == tour_id, Tour.business_id == business.id, Tour.active))
    if found is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "This tour isn't available")
    types = [TicketType.model_validate(t) for t in found.ticket_types]
    if found.booking_mode == "live":
        view = live.fetch(business, found)
        if view.status == "ok":
            departures = [
                SessionOut(id=live.departure_id(found.id, s.ref), starts_at=s.starts_at, ends_at=s.ends_at, capacity=s.seats_left, status="scheduled",
                           note=None, sold=0, left=s.seats_left, left_by_type={t.name: s.seats_left for t in types})
                for s in view.slots
            ]
            open_ones = [d for d in departures if d.left > 0]
            tour_out = _public(found, open_ones[0].starts_at if open_ones else None).model_dump()
            return TourDetail(**{**tour_out, "booking_mode": "instant"}, departures=departures, live_status="ok")
        # The operator's system is down: no dates (customers try again shortly), unless the
        # agency chose to take requests on departures we already know about.
        known = sessions_out(session, live.known_sessions(session, found), types) if found.fallback_to_request else []
        tour_out = _public(found, known[0].starts_at if known else None).model_dump()
        return TourDetail(**{**tour_out, "booking_mode": "request"}, departures=known, live_status="down")
    upcoming = _upcoming(session, [found.id])
    departures = sessions_out(session, upcoming, types)  # sold-out ones too: the calendar shows them greyed out
    return TourDetail(**_public(found, upcoming[0].starts_at if upcoming else None).model_dump(), departures=departures)


# ---------- Buying and managing tickets (tours now, events later) ----------

class Purchase(BaseModel):
    order: OrderOut
    access_key: str


def _parent(session: Session, business: Business, sess: TicketSession) -> Parent:
    if sess.kind == "tour":
        require_module(session, business, "tours")
        found = session.scalar(select(Tour).where(Tour.id == sess.parent_id, Tour.business_id == business.id, Tour.active))
        if found is None:
            raise HTTPException(status.HTTP_404_NOT_FOUND, "This tour isn't available")
        return Parent(
            "tour", found.id, found.name, [TicketType.model_validate(t) for t in found.ticket_types], found.max_per_order,
            booking_mode=found.booking_mode, confirm_hours=found.confirm_hours,
        )
    raise HTTPException(status.HTTP_404_NOT_FOUND, "Not available")


def _cancel_hours(session: Session, order: TicketOrder) -> int:
    if order.kind == "tour":
        found = session.get(Tour, order.parent_id)
        return found.cancel_hours if found else 24
    return 24


def _resolve(session: Session, business: Business, data: TicketCheckout) -> tuple[Parent, Tour | None, TicketSession | None]:
    """What's being booked: a live tour's departure (checked with the operator) or a known session."""
    if data.tour_id is not None:
        require_module(session, business, "tours")
        found = session.scalar(select(Tour).where(Tour.id == data.tour_id, Tour.business_id == business.id, Tour.active))
        if found is None or found.booking_mode != "live":
            raise HTTPException(status.HTTP_404_NOT_FOUND, "This tour isn't available")
        types = [TicketType.model_validate(t) for t in found.ticket_types]
        return Parent("tour", found.id, found.name, types, found.max_per_order), found, None
    sess = session.scalar(select(TicketSession).where(TicketSession.id == data.session_id, TicketSession.business_id == business.id))
    if sess is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "This date isn't available")
    return _parent(session, business, sess), None, sess


class PaymentStart(BaseModel):
    required: bool  # false = no card needed (free, or local test mode)
    client_secret: str | None = None
    payment_intent_id: str | None = None
    stripe_account: str | None = None  # the business's Stripe account (Stripe.js needs it)
    amount_cents: int = 0


@router.post("/tickets/pay", response_model=PaymentStart)
def prepare_payment(data: TicketCheckout, session: SessionDep, host: HostQuery) -> PaymentStart:
    """Step 1 of paying: checks the seats and price, then starts a card authorization on the
    business's own Stripe account. Nothing is charged until the booking is secured."""
    business, _ = business_for_host(session, host)
    parent, live_tour, sess = _resolve(session, business, data)
    total, quantity = price_of(parent, data)
    if live_tour is not None:
        live.check_live(business, live_tour, data)
    elif sess is not None:
        if sess.status != "scheduled" or sess.starts_at <= datetime.now(UTC):
            raise HTTPException(status.HTTP_409_CONFLICT, "This date isn't available anymore. Please pick another.")
        left, _ = seats_left(sess, parent.ticket_types, sold(session, [sess.id])[sess.id])
        if quantity > left:
            raise HTTPException(status.HTTP_409_CONFLICT, "That time just sold out. Please pick another." if left == 0 else f"Only {left} spots left at that time")
    if total == 0 or ticket_payments.mode(business) == "test":
        return PaymentStart(required=False, amount_cents=total)
    assert business.stripe_account_id
    try:
        intent = stripe_pay.create_intent(
            business.stripe_account_id, total, stripe_pay.platform_fee(total), str(data.email),
            f"{parent.name} · {quantity} {'ticket' if quantity == 1 else 'tickets'}",
            {"session_id": str(data.session_id), "lines": ticket_payments.lines_key([line.model_dump() for line in data.lines]),
             "kiki_business": str(business.id), "kind": parent.kind},
        )
    except stripe_pay.PaymentError as e:
        raise HTTPException(status.HTTP_502_BAD_GATEWAY, str(e)) from None
    return PaymentStart(required=True, client_secret=intent.client_secret, payment_intent_id=intent.id,
                        stripe_account=business.stripe_account_id, amount_cents=total)


@router.post("/tickets", status_code=status.HTTP_201_CREATED, response_model=Purchase)
def purchase(data: TicketCheckout, session: SessionDep, host: HostQuery, background: BackgroundTasks, email: MaybeCustomerEmail = None) -> Purchase:
    """Step 2: books it. With a card, the authorization is checked first, the seats are secured,
    and only then is the card charged (or held, for requests). If booking fails, the hold is released."""
    business, _ = business_for_host(session, host)
    customer = session.scalar(select(Customer).where(Customer.business_id == business.id, Customer.email == email)) if email else None
    parent, live_tour, _sess = _resolve(session, business, data)
    total, _ = price_of(parent, data)
    card = total > 0 and ticket_payments.mode(business) == "stripe"
    if card:
        ticket_payments.verify(business, data.payment_intent_id, total, str(data.session_id), [line.model_dump() for line in data.lines])
        if session.scalar(select(TicketOrder.id).where(TicketOrder.payment_intent_id == data.payment_intent_id)) is not None:
            raise HTTPException(status.HTTP_409_CONFLICT, "This payment was already used")
    try:
        if live_tour is not None:
            order = live.buy_live(session, business, live_tour, data, customer.id if customer else None, card_paid=card)
        else:
            order = buy(session, business.id, parent, data, customer.id if customer else None, card_paid=card)
    except HTTPException:
        if card:
            ticket_payments.failed(business, data.payment_intent_id)
        raise
    if card:
        try:
            ticket_payments.settle(business, order, data.payment_intent_id)
        except stripe_pay.PaymentError as e:
            if live_tour is not None:
                live.cancel_live(live_tour, order)
            order.status, order.decided_at, order.decline_reason = "cancelled", datetime.now(UTC), "Payment didn't go through"
            session.commit()
            ticket_payments.failed(business, data.payment_intent_id)
            raise HTTPException(status.HTTP_402_PAYMENT_REQUIRED, f"{e} You haven't been charged.") from None
        session.commit()
    out = orders_out(session, [order])[0]
    url = emails.store_url(session, business)
    if order.status == "requested":
        background.add_task(emails.deliver, emails.tickets_requested(business.name, url, out, order.access_key, business.timezone))
    else:
        background.add_task(emails.deliver, emails.tickets_confirmed(business.name, url, out, order.access_key, business.timezone))
    if team := emails.team_emails(session, business.id):
        background.add_task(emails.deliver, emails.new_tickets_alert(business.name, out, team, business.timezone))
    return Purchase(order=out, access_key=order.access_key)


class TicketPage(BaseModel):
    order: OrderOut
    can_cancel: bool
    cancel_hours: int
    meeting_point: str | None
    operator_name: str | None
    timezone: str


def _by_key(session: Session, business: Business, order_id: uuid.UUID, key: str) -> TicketOrder:
    order = session.scalar(select(TicketOrder).where(TicketOrder.id == order_id, TicketOrder.business_id == business.id))
    if order is None or not secrets.compare_digest(order.access_key, key):
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Booking not found")
    return order


def _page(session: Session, business: Business, order: TicketOrder) -> TicketPage:
    hours = _cancel_hours(session, order)
    meeting = operator = None
    if order.kind == "tour" and (found := session.get(Tour, order.parent_id)):
        meeting, operator = found.meeting_point, found.operator_name
    out = orders_out(session, [order])[0]
    if order.status != "confirmed":
        out.tickets = []  # codes only once the booking is confirmed
    return TicketPage(order=out, can_cancel=can_customer_cancel(order, hours), cancel_hours=hours, meeting_point=meeting,
                      operator_name=operator, timezone=business.timezone)


@router.get("/tickets/{order_id}", response_model=TicketPage)
def ticket_page(
    order_id: uuid.UUID, session: SessionDep, host: HostQuery, background: BackgroundTasks, key: Annotated[str, Query(max_length=60)]
) -> TicketPage:
    """A booking and its tickets, for whoever has its private link."""
    business, _ = business_for_host(session, host)
    expire(session, business, background)
    return _page(session, business, _by_key(session, business, order_id, key))


@router.post("/tickets/{order_id}/cancel", response_model=TicketPage)
def cancel(order_id: uuid.UUID, session: SessionDep, host: HostQuery, background: BackgroundTasks, key: Annotated[str, Query(max_length=60)]) -> TicketPage:
    """Customers cancel up to the tour's cutoff (e.g. 24 hours before)."""
    business, _ = business_for_host(session, host)
    order = _by_key(session, business, order_id, key)
    hours = _cancel_hours(session, order)
    if not can_customer_cancel(order, hours):
        if order.status in ("cancelled", "declined"):
            raise HTTPException(status.HTTP_409_CONFLICT, f"This booking is already {order.status}")
        raise HTTPException(status.HTTP_409_CONFLICT, f"Bookings can be cancelled up to {hours} hours before the start")
    if order.kind == "tour":
        live.cancel_live(session.get(Tour, order.parent_id), order)
    try:
        ticket_payments.cancelled(business, order)
    except stripe_pay.PaymentError as e:
        raise HTTPException(status.HTTP_502_BAD_GATEWAY, f"We couldn't refund your payment just now ({e}). Please try again.") from None
    order.status = "cancelled"
    session.commit()
    out = orders_out(session, [order])[0]
    background.add_task(emails.deliver, emails.tickets_cancelled(business.name, emails.store_url(session, business), out, "you cancelled it"))
    if team := emails.team_emails(session, business.id):
        background.add_task(emails.deliver, emails.tickets_cancelled(business.name, emails.store_url(session, business), out, f"{out.name} cancelled", to=team))
    return _page(session, business, order)


class MyBooking(BaseModel):
    order: OrderOut
    access_key: str


@router.get("/tickets", response_model=list[MyBooking])
def my_tickets(email: CustomerEmail, session: SessionDep, host: HostQuery) -> list[MyBooking]:
    business, _ = business_for_host(session, host)
    customer = session.scalar(select(Customer).where(Customer.business_id == business.id, Customer.email == email))
    if customer is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "There's no account for this email here yet")
    found = list(session.scalars(select(TicketOrder).where(TicketOrder.business_id == business.id, TicketOrder.customer_id == customer.id).order_by(TicketOrder.starts_at.desc())))
    return [MyBooking(order=o, access_key=f.access_key) for o, f in zip(orders_out(session, found), found, strict=True)]


# ---------- Partner tours (other operators, resold by the agency) ----------

class PublicPartnerTour(BaseModel):
    id: uuid.UUID
    provider: str
    provider_name: str
    operator_name: str
    name: str
    summary: str
    location: str | None
    image_url: str | None
    price_from_cents: int | None
    duration_minutes: int | None
    # FareHarbor only: the tracked link their overlay opens on top of the page (else book via /go)
    lightframe_url: str | None = None


@router.get("/partner-tours", response_model=list[PublicPartnerTour])
def partner_tours(session: SessionDep, host: HostQuery) -> list[PublicPartnerTour]:
    business = _store(session, host, "tours")
    found = session.scalars(
        select(PartnerTour).where(PartnerTour.business_id == business.id, PartnerTour.active).order_by(PartnerTour.position, PartnerTour.created_at)
    )
    return [
        PublicPartnerTour(
            **{f: getattr(p, f) for f in PublicPartnerTour.model_fields if f not in ("provider_name", "lightframe_url")},
            provider_name=PROVIDER_NAMES[p.provider],
            lightframe_url=lightframe_url(p.provider, p.booking_url, business.travel_profile),
        )
        for p in found
    ]


def _count_click(session: Session, business: Business, partner_id: uuid.UUID) -> PartnerTour:
    partner = session.scalar(select(PartnerTour).where(PartnerTour.id == partner_id, PartnerTour.business_id == business.id, PartnerTour.active))
    if partner is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "This tour isn't available")
    stmt = insert(PartnerClick).values(business_id=business.id, partner_tour_id=partner.id, day=datetime.now(UTC).date(), clicks=1)
    session.execute(stmt.on_conflict_do_update(index_elements=["business_id", "partner_tour_id", "day"], set_={"clicks": PartnerClick.clicks + 1}))
    session.commit()
    return partner


@router.post("/partner-tours/{partner_id}/click", status_code=status.HTTP_204_NO_CONTENT)
def count_partner_click(partner_id: uuid.UUID, session: SessionDep, host: HostQuery) -> None:
    """Counts a Book click that opens the partner's booking window in place (FareHarbor overlay)."""
    _count_click(session, _store(session, host, "tours"), partner_id)


@router.get("/partner-tours/{partner_id}/go", status_code=status.HTTP_307_TEMPORARY_REDIRECT)
def book_with_partner(partner_id: uuid.UUID, session: SessionDep, host: HostQuery) -> RedirectResponse:
    """Counts the click, then sends the customer to the partner's booking page with the
    agency's affiliate id, so the booking is credited to the agency."""
    business = _store(session, host, "tours")
    partner = _count_click(session, business, partner_id)
    return RedirectResponse(tracked_link(partner.provider, partner.booking_url, business.travel_profile), status_code=status.HTTP_307_TEMPORARY_REDIRECT)
