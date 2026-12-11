"""Rentals: the dashboard (items, pickups and returns, damage charges) and the store (browse,
see what's free, book and pay, cancel)."""

import secrets
import uuid
from decimal import Decimal
from datetime import UTC, date, datetime, time, timedelta
from typing import Annotated, Literal
from zoneinfo import ZoneInfo

from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException, Query, status
from pydantic import BaseModel, ConfigDict, EmailStr, Field
from sqlalchemy import select
from sqlalchemy.orm import Session

from app import billing, emails, giftcards, payments, pricing, profiles, rentals, stripe_pay, tax, waivers
from app import hours as module_hours
from app.api import profiles as profile_api
from app.auth import CurrentUser, MaybeCustomerEmail, require_member
from app.db import get_session
from app.hosts import business_for_host, require_module
from app.models import Business, Customer, Profile, Rental, RentalItem
from app.schemas import URL_PATTERN

router = APIRouter(tags=["rentals"])
SessionDep = Annotated[Session, Depends(get_session)]
HostQuery = Annotated[str, Query(max_length=253)]
KIND = "rental"


class Season(BaseModel):
    name: str = Field(default="", max_length=40)  # "Summer", "Holidays"
    start: str = Field(pattern=r"^(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$")  # "MM-DD"
    end: str = Field(pattern=r"^(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$")
    price_cents: int = Field(ge=0, le=10_000_000)


class ItemIn(BaseModel):
    name: str = Field(min_length=1, max_length=160)
    category: str | None = Field(default=None, max_length=60)
    description: str = Field(default="", max_length=8000)
    images: list[Annotated[str, Field(max_length=2000, pattern=URL_PATTERN)]] = Field(default=[], max_length=30)
    rate_unit: Literal["hour", "day", "night"]
    kind: Literal["equipment", "boarding", "lodging"] = "equipment"  # boarding: "drop off / pick up" and which pet; lodging: "check in / out"
    weekend_price_cents: int | None = Field(default=None, ge=0, le=10_000_000)  # nightly: Friday and Saturday nights
    seasons: list[Season] = Field(default=[], max_length=24)
    cleaning_fee_cents: int = Field(default=0, ge=0, le=10_000_000)
    tax_percent: Decimal | None = Field(default=None, ge=0, le=50, decimal_places=3)  # its own rate (lodging tax)
    max_guests: int | None = Field(default=None, ge=1, le=1000)
    price_cents: int = Field(ge=0, le=10_000_000)
    units: int = Field(ge=1, le=10_000)
    min_length: int = Field(default=1, ge=1, le=365)
    max_length: int = Field(default=14, ge=1, le=365)
    deposit_cents: int = Field(default=0, ge=0, le=10_000_000)
    pickup_time: time = time(9)
    return_time: time = time(17)
    buffer_minutes: int = Field(default=0, ge=0, le=7 * 24 * 60)
    location: str | None = Field(default=None, max_length=300)
    cancel_hours: int = Field(default=48, ge=0, le=24 * 60)
    active: bool = True


class ItemOut(ItemIn):
    model_config = ConfigDict(from_attributes=True)
    id: uuid.UUID


class RentalOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: uuid.UUID
    number: int
    item_id: uuid.UUID
    item_name: str
    rate_unit: str
    quantity: int
    length: int
    starts_at: datetime
    ends_at: datetime
    name: str
    email: str
    phone: str | None
    notes: str | None
    total_cents: int
    tax_cents: int = 0
    gift_cents: int
    discount_code: str | None = None
    discount_cents: int = 0
    deposit_cents: int
    damage_cents: int
    damage_note: str | None
    card_on_file: bool = False
    status: str
    picked_up_at: datetime | None
    returned_at: datetime | None
    created_at: datetime
    profile_summary: str | None = None  # boarding: the pet staying
    guests: int | None = None


class RentalIn(BaseModel):
    item_id: uuid.UUID
    start_date: date | None = None  # daily / nightly
    start: datetime | None = None  # hourly
    length: int = Field(ge=1, le=365)
    quantity: int = Field(default=1, ge=1, le=100)
    name: str = Field(min_length=1, max_length=120)
    email: EmailStr
    phone: str | None = Field(default=None, pattern=r"^[0-9+()\-. ]{5,40}$")
    notes: str | None = Field(default=None, max_length=1000)
    gift_code: str | None = Field(default=None, max_length=30)
    discount_code: str | None = Field(default=None, max_length=40)
    payment_intent_id: str | None = Field(default=None, max_length=64)
    sms_ok: bool = False  # agreed to text reminders
    guests: int | None = Field(default=None, ge=1, le=1000)  # stays: how many people
    profile_id: uuid.UUID | None = None  # boarding: one of their pets
    new_profile: profile_api.ProfileIn | None = None  # or a new one, saved for next time


class StatusIn(BaseModel):
    status: Literal["out", "returned", "cancelled"]


class DamageIn(BaseModel):
    amount_cents: int = Field(gt=0, le=10_000_000)
    note: str = Field(min_length=3, max_length=500)


def _out(r: Rental, session: Session | None = None) -> RentalOut:
    out = RentalOut.model_validate(r)
    out.card_on_file = bool(r.card_method) or (r.payment_ref or "").startswith("test_")
    if session is not None and r.profile_id:
        p = session.get(Profile, r.profile_id)
        out.profile_summary = profiles.summary(p.kind, p.name, p.details) if p else None
    return out


def _stay_profile(session: Session, business: Business, it: RentalItem, data: RentalIn, signed_in: str | None) -> Profile | None:
    """Boarding: which pet is staying (one of theirs, or a new one). Required when the business requires profiles."""
    if it.kind != "boarding":
        return None
    owner = (signed_in or str(data.email)).lower()
    if data.profile_id is not None:
        return profile_api.owned(session, business.id, data.profile_id, owner)
    if data.new_profile is not None:
        return profile_api.create(session, business, owner, data.new_profile)
    cfg = profiles.settings(business)
    if cfg["required"]:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, f"Tell us which {profiles.KINDS[cfg['kind']]['label'].lower()} is staying")
    return None


# ---------- Dashboard ----------

def _item(session: Session, business_id: uuid.UUID, item_id: uuid.UUID, lock: bool = False) -> RentalItem:
    q = select(RentalItem).where(RentalItem.id == item_id, RentalItem.business_id == business_id)
    item = session.scalar(q.with_for_update() if lock else q)
    if item is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Item not found")
    return item


@router.get("/businesses/{business_id}/rental-items", response_model=list[ItemOut])
def list_items(business_id: uuid.UUID, user: CurrentUser, session: SessionDep) -> list[RentalItem]:
    require_member(session, user, business_id)
    return list(session.scalars(select(RentalItem).where(RentalItem.business_id == business_id).order_by(RentalItem.created_at)))


@router.post("/businesses/{business_id}/rental-items", status_code=status.HTTP_201_CREATED, response_model=ItemOut)
def add_item(business_id: uuid.UUID, data: ItemIn, user: CurrentUser, session: SessionDep) -> RentalItem:
    require_member(session, user, business_id, minimum_role="admin")
    if data.min_length > data.max_length:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, "The shortest rental can't be longer than the longest")
    item = RentalItem(business_id=business_id, **data.model_dump())
    session.add(item)
    session.commit()
    return item


@router.put("/businesses/{business_id}/rental-items/{item_id}", response_model=ItemOut)
def edit_item(business_id: uuid.UUID, item_id: uuid.UUID, data: ItemIn, user: CurrentUser, session: SessionDep) -> RentalItem:
    """Changes apply to new rentals (booked ones keep their price and times)."""
    require_member(session, user, business_id, minimum_role="admin")
    if data.min_length > data.max_length:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, "The shortest rental can't be longer than the longest")
    item = _item(session, business_id, item_id)
    for key, value in data.model_dump().items():
        setattr(item, key, value)
    session.commit()
    return item


@router.get("/businesses/{business_id}/rentals", response_model=list[RentalOut])
def list_rentals(business_id: uuid.UUID, user: CurrentUser, session: SessionDep, view: Literal["upcoming", "today", "past"] = "upcoming") -> list[RentalOut]:
    """`today`: pickups and returns today; `upcoming`: everything not finished; `past`: returned and cancelled."""
    require_member(session, user, business_id)
    business = session.get(Business, business_id)
    assert business is not None
    q = select(Rental).where(Rental.business_id == business_id)
    if view == "today":
        zone = ZoneInfo(business.timezone)
        start = datetime.combine(datetime.now(zone).date(), time(0), tzinfo=zone)
        end = start + timedelta(days=1)
        q = q.where(Rental.status.in_(rentals.ACTIVE), ((Rental.starts_at >= start) & (Rental.starts_at < end)) | ((Rental.ends_at >= start) & (Rental.ends_at < end)) | (Rental.status == "out"))
        q = q.order_by(Rental.starts_at)
    elif view == "upcoming":
        q = q.where(Rental.status.in_(rentals.ACTIVE)).order_by(Rental.starts_at)
    else:
        q = q.where(Rental.status.in_(["returned", "cancelled"])).order_by(Rental.starts_at.desc())
    return [_out(r, session) for r in session.scalars(q.limit(500))]


def _rental(session: Session, business_id: uuid.UUID, rental_id: uuid.UUID) -> Rental:
    r = session.scalar(select(Rental).where(Rental.id == rental_id, Rental.business_id == business_id).with_for_update())
    if r is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Rental not found")
    return r


def _cancel(session: Session, business: Business, r: Rental) -> None:
    payments.refund(business, r.payment_ref)
    giftcards.restore(session, r.gift_card_id, r.gift_cents, f"Rental #{r.number} cancelled")
    r.status = "cancelled"


@router.post("/businesses/{business_id}/rentals/{rental_id}/status", response_model=RentalOut)
def set_status(business_id: uuid.UUID, rental_id: uuid.UUID, data: StatusIn, user: CurrentUser, session: SessionDep) -> RentalOut:
    """Picked up, returned, or cancelled (cancelling refunds the customer). Anyone on the team can
    hand out and take back; cancelling needs an owner or admin."""
    require_member(session, user, business_id, minimum_role="admin" if data.status == "cancelled" else "staff")
    business = session.get(Business, business_id)
    assert business is not None
    r = _rental(session, business_id, rental_id)
    allowed = {"confirmed": {"out", "cancelled"}, "out": {"returned"}, "returned": set(), "cancelled": set()}
    if data.status not in allowed[r.status]:
        raise HTTPException(status.HTTP_409_CONFLICT, f"A rental that's {r.status} can't become {data.status}")
    now = datetime.now(UTC)
    if data.status == "out":
        r.status, r.picked_up_at = "out", now
    elif data.status == "returned":
        r.status, r.returned_at = "returned", now
        r.blocked_until = max(min(r.blocked_until, now + timedelta(minutes=session.get(RentalItem, r.item_id).buffer_minutes)), now)  # early returns free the units
    else:
        _cancel(session, business, r)
    session.commit()
    return _out(r, session)


@router.post("/businesses/{business_id}/rentals/{rental_id}/damage", response_model=RentalOut)
def charge_damage(business_id: uuid.UUID, rental_id: uuid.UUID, data: DamageIn, user: CurrentUser, session: SessionDep) -> RentalOut:
    """Charges the card on file for damage, up to the deposit. Owners and admins."""
    require_member(session, user, business_id, minimum_role="admin")
    business = session.get(Business, business_id)
    assert business is not None
    r = _rental(session, business_id, rental_id)
    if r.status not in ("out", "returned"):
        raise HTTPException(status.HTTP_409_CONFLICT, "Damage can be charged once the rental has been picked up")
    if r.damage_cents + data.amount_cents > r.deposit_cents:
        raise HTTPException(status.HTTP_409_CONFLICT, f"That's more than the ${r.deposit_cents / 100:.2f} damage deposit")
    if r.card_customer and r.card_method and business.stripe_account_id:
        try:
            stripe_pay.charge_saved(business.stripe_account_id, r.card_customer, r.card_method, data.amount_cents,
                                    stripe_pay.platform_fee(data.amount_cents, billing.fee_percent(business)),
                                    f"{business.name} · Damage, rental #{r.number}: {data.note}", {"kiki_rental": str(r.id)},
                                    key=f"{r.id}-{r.damage_cents}-{data.amount_cents}")
        except stripe_pay.PaymentError as e:
            raise HTTPException(status.HTTP_402_PAYMENT_REQUIRED, f"The card couldn't be charged: {e}") from None
    elif not (r.payment_ref or "").startswith("test_"):
        raise HTTPException(status.HTTP_409_CONFLICT, "There's no card on file for this rental")
    r.damage_cents += data.amount_cents
    r.damage_note = "; ".join(x for x in (r.damage_note, data.note.strip()) if x)[:500]
    session.commit()
    return _out(r, session)


# ---------- Store ----------

class PublicItem(BaseModel):
    id: uuid.UUID
    name: str
    category: str | None
    description: str
    images: list[str]
    rate_unit: str
    kind: str = "equipment"
    weekend_price_cents: int | None = None
    seasons: list[dict] = []
    cleaning_fee_cents: int = 0
    max_guests: int | None = None
    price_cents: int
    units: int
    min_length: int
    max_length: int
    deposit_cents: int
    pickup_time: time
    return_time: time
    location: str | None
    cancel_hours: int


class DayOut(BaseModel):
    date: date
    left: int


class SlotOut(BaseModel):
    start: datetime
    left: int


class Placed(BaseModel):
    rental: RentalOut
    access_key: str


class RentalPage(BaseModel):
    rental: RentalOut
    kind: str = "equipment"
    location: str | None
    can_cancel: bool
    cancel_hours: int
    waiver_url: str | None
    timezone: str


def _store(session: Session, host: str) -> Business:
    business, _ = business_for_host(session, host)
    require_module(session, business, "rentals")
    return business


def _public(session: Session, business: Business, item_id: uuid.UUID, lock: bool = False) -> RentalItem:
    q = select(RentalItem).where(RentalItem.id == item_id, RentalItem.business_id == business.id, RentalItem.active)
    item = session.scalar(q.with_for_update() if lock else q)
    if item is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "This item isn't available")
    return item


@router.get("/shop/rentals", response_model=list[PublicItem])
def items(session: SessionDep, host: HostQuery) -> list[PublicItem]:
    business = _store(session, host)
    found = session.scalars(select(RentalItem).where(RentalItem.business_id == business.id, RentalItem.active).order_by(RentalItem.created_at))
    return [PublicItem.model_validate(i, from_attributes=True) for i in found]


@router.get("/shop/rentals/{item_id}", response_model=PublicItem)
def item(item_id: uuid.UUID, session: SessionDep, host: HostQuery) -> PublicItem:
    business = _store(session, host)
    return PublicItem.model_validate(_public(session, business, item_id), from_attributes=True)


@router.get("/shop/rentals/{item_id}/calendar", response_model=list[DayOut])
def calendar(item_id: uuid.UUID, session: SessionDep, host: HostQuery, month: Annotated[str, Query(pattern=r"^\d{4}-\d{2}$")],
             length: Annotated[int, Query(ge=1, le=365)] = 1) -> list[DayOut]:
    """Daily/nightly items: how many are free for a rental of `length` starting on each day."""
    business = _store(session, host)
    it = _public(session, business, item_id)
    if it.rate_unit == "hour":
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, "Hourly items use /times")
    first = date.fromisoformat(f"{month}-01")
    return [DayOut(date=d.date, left=d.left if _open_day(session, business, d.date) else 0)
            for d in rentals.month(session, it, business.timezone, first, max(length, it.min_length))]


@router.get("/shop/rentals/{item_id}/times", response_model=list[SlotOut])
def start_times(item_id: uuid.UUID, session: SessionDep, host: HostQuery, day: date, hours: Annotated[int, Query(ge=1, le=24)] = 1) -> list[SlotOut]:
    """Hourly items: start times on that day and how many are free."""
    business = _store(session, host)
    it = _public(session, business, item_id)
    if it.rate_unit != "hour":
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, "Daily and nightly items use /calendar")
    if not _open_day(session, business, day):
        return []
    soonest = datetime.now(UTC) + timedelta(hours=module_hours.rule(business, "rentals", "min_notice_hours"))
    return [SlotOut(start=s.start, left=s.left) for s in rentals.times(session, it, business.timezone, day, hours) if s.start >= soonest]


def _open_day(session: Session, business: Business, day: date) -> bool:
    """Pickups and returns only on days the rentals are open, within how far ahead they can be booked."""
    today = datetime.now(ZoneInfo(business.timezone)).date()
    return day <= today + timedelta(days=module_hours.rule(business, "rentals", "max_days_ahead")) and module_hours.open_on(session, business, "rentals", day)


def _priced(session: Session, business: Business, it: RentalItem, data: RentalIn) -> tuple[datetime, datetime, int]:
    """(start, end, total including sales tax). The tax part is `_tax` of the price."""
    starts, ends = rentals.window(it, business.timezone, data.length, data.start_date, data.start)
    rentals.check(it, data.length, starts)
    notice = module_hours.rule(business, "rentals", "min_notice_hours")
    if notice and starts < datetime.now(UTC) + timedelta(hours=notice):
        raise HTTPException(status.HTTP_409_CONFLICT, f"Rentals need to be booked at least {notice} {'hour' if notice == 1 else 'hours'} ahead")
    zone = ZoneInfo(business.timezone)
    if not _open_day(session, business, starts.astimezone(zone).date()):
        raise HTTPException(status.HTTP_409_CONFLICT, "We're closed for pickups that day. Please pick another.")
    if not module_hours.open_on(session, business, "rentals", ends.astimezone(zone).date()):
        raise HTTPException(status.HTTP_409_CONFLICT, "We're closed for returns that day. Please choose a different length.")
    if data.quantity > it.units:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, f"There are only {it.units} in total")
    free = rentals.left(session, it, starts, ends)
    if data.quantity > free:
        raise HTTPException(status.HTTP_409_CONFLICT, "None left for those dates. Please pick others." if free == 0 else f"Only {free} left for those dates")
    base = rentals.price(it, data.length, data.quantity, _start_day(it, data, business))
    base -= _discount(session, business, it, data)[1]
    if it.max_guests and data.guests and data.guests > it.max_guests * data.quantity:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, f"Up to {it.max_guests * data.quantity} guests")
    return starts, ends, base + _tax(business, base, it)


def _discount(session: Session, business: Business, it: RentalItem, data: RentalIn) -> tuple[str | None, int]:
    """(the discount code, what it takes off before tax)."""
    sale = pricing.find_code(session, business.id, data.discount_code, "rentals")
    return (sale.code, pricing.code_off(rentals.price(it, data.length, data.quantity, _start_day(it, data, business)), sale)) if sale else (None, 0)


def _tax(business: Business, base: int, it: RentalItem | None = None) -> int:
    """Sales tax, or the room type's own rate (e.g. lodging tax) when it has one."""
    rate = it.tax_percent if it is not None and it.tax_percent is not None else tax.rate(business, "rentals")
    return tax.of(base, rate)


def _start_day(it: RentalItem, data: "RentalIn", business: Business) -> date | None:
    if it.rate_unit == "hour":
        return None
    return data.start_date


def _match(data: RentalIn) -> str:
    return payments.match_key({"item": str(data.item_id), "start": str(data.start_date or data.start), "length": data.length, "qty": data.quantity})


@router.post("/shop/rentals/pay", response_model=payments.PaymentStart)
def start_payment(data: RentalIn, session: SessionDep, host: HostQuery) -> payments.PaymentStart:
    """Step 1: checks it's free and the price, then starts the card payment (keeping the card on
    file when the item has a damage deposit)."""
    business = _store(session, host)
    it = _public(session, business, data.item_id)
    _, _, total = _priced(session, business, it, data)
    due = total - giftcards.preview(session, business.id, data.gift_code, total)
    return payments.start(session, business, due, str(data.email), f"{business.name} · {it.name} rental", KIND, _match(data), save_card=it.deposit_cents > 0)


@router.post("/shop/rentals", status_code=status.HTTP_201_CREATED, response_model=Placed)
def book(data: RentalIn, session: SessionDep, host: HostQuery, background: BackgroundTasks, email: MaybeCustomerEmail = None) -> Placed:
    """Step 2: books it (the item is locked so nobody takes the last one at the same moment), then charges."""
    business = _store(session, host)
    customer = session.scalar(select(Customer).where(Customer.business_id == business.id, Customer.email == email)) if email else None
    try:
        it = _public(session, business, data.item_id, lock=True)
        guest = _stay_profile(session, business, it, data, email)
        starts, ends, total = _priced(session, business, it, data)
        card = payments.verify(business, data.payment_intent_id, total - giftcards.preview(session, business.id, data.gift_code, total), KIND, _match(data))
        if card and session.scalar(select(Rental.id).where(Rental.business_id == business.id, Rental.payment_ref == card.intent_id)):
            raise HTTPException(status.HTTP_409_CONFLICT, payments.ALREADY_USED)
        gift_card, gift, entry = giftcards.redeem(session, business.id, data.gift_code, total)
        due = total - gift
        number = rentals.next_number(session, business.id)
        code, off = _discount(session, business, it, data)
        if entry is not None:
            entry.ref = f"Rental #{number}"
        r = Rental(
            business_id=business.id, number=number, access_key=secrets.token_urlsafe(18), item_id=it.id, item_name=it.name, rate_unit=it.rate_unit,
            quantity=data.quantity, length=data.length, starts_at=starts, ends_at=ends, blocked_until=ends + timedelta(minutes=it.buffer_minutes),
            customer_id=customer.id if customer else None, name=data.name.strip(), email=str(data.email).lower(), phone=data.phone, notes=data.notes,
            total_cents=total, tax_cents=_tax(business, rentals.price(it, data.length, data.quantity, _start_day(it, data, business)) - off, it), guests=data.guests, discount_code=code, discount_cents=off, deposit_cents=it.deposit_cents, gift_card_id=gift_card.id if gift_card else None, gift_cents=gift,
            payment_ref=card.intent_id if card else (payments.charge(business_id=business.id, amount_cents=due, email=str(data.email)) if due else None),
            card_customer=card.customer if card else None, card_method=card.payment_method if card else None,
            sms_ok=data.sms_ok and bool(data.phone), profile_id=guest.id if guest else None,
        )
        session.add(r)
        session.flush()
        r.card_label = payments.capture(session, card, due)
        session.commit()
    except HTTPException as problem:
        if problem.detail != payments.ALREADY_USED:
            payments.release(business, data.payment_intent_id)
        raise
    zone = ZoneInfo(business.timezone)
    when = f"{r.starts_at.astimezone(zone):%a %b %-d, %-I:%M %p} to {r.ends_at.astimezone(zone):%a %b %-d, %-I:%M %p}"
    link = f"{emails.store_url(session, business)}/rental/{r.id}?key={r.access_key}"
    label = f"{r.quantity} × {r.item_name}" if r.quantity > 1 else r.item_name
    background.add_task(emails.deliver, emails.rental_confirmed(business.name, r.email, r.name, label, when, link, r.deposit_cents, it.location))
    waivers.offer(session, business, background, source_kind="rental", source_id=r.id, subject_kind="rental", subject_id=it.id,
                  label=f"{label}, {r.starts_at.astimezone(zone):%a %b %-d}", starts_at=r.starts_at, needed=r.quantity, name=r.name, email=r.email)
    return Placed(rental=_out(r, session), access_key=r.access_key)


def _by_key(session: Session, business: Business, rental_id: uuid.UUID, key: str) -> Rental:
    r = session.scalar(select(Rental).where(Rental.id == rental_id, Rental.business_id == business.id).with_for_update())
    if r is None or not secrets.compare_digest(r.access_key, key):
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Rental not found")
    return r


def _page(session: Session, business: Business, r: Rental) -> RentalPage:
    it = session.get(RentalItem, r.item_id)
    hours = it.cancel_hours if it else 48
    link = waivers.link_for(session, business.id, "rental", r.id)
    unsigned = link is not None and waivers.signed_count(session, link) < link.needed
    return RentalPage(
        rental=_out(r, session), location=it.location if it else None, cancel_hours=hours, timezone=business.timezone, kind=it.kind if it else "equipment",
        can_cancel=r.status == "confirmed" and r.starts_at - timedelta(hours=hours) > datetime.now(UTC),
        waiver_url=waivers.url(session, business, link) if link and unsigned and r.status in rentals.ACTIVE else None,
    )


@router.get("/shop/rental-bookings/{rental_id}", response_model=RentalPage)
def rental_page(rental_id: uuid.UUID, session: SessionDep, host: HostQuery, key: Annotated[str, Query(max_length=60)]) -> RentalPage:
    business = _store(session, host)
    return _page(session, business, _by_key(session, business, rental_id, key))


@router.post("/shop/rental-bookings/{rental_id}/cancel", response_model=RentalPage)
def customer_cancel(rental_id: uuid.UUID, session: SessionDep, host: HostQuery, key: Annotated[str, Query(max_length=60)]) -> RentalPage:
    """Customers cancel up to the item's cutoff and get their money back."""
    business = _store(session, host)
    r = _by_key(session, business, rental_id, key)
    if not _page(session, business, r).can_cancel:
        raise HTTPException(status.HTTP_409_CONFLICT, "This rental can't be cancelled online anymore. Please contact the store.")
    _cancel(session, business, r)
    session.commit()
    return _page(session, business, r)


class NightOut(BaseModel):
    date: date
    price_cents: int
    label: str  # "Weekend", a season's name, or ""


class Quote(BaseModel):
    nights: list[NightOut]  # nightly and daily items (hourly: empty)
    cleaning_fee_cents: int
    subtotal_cents: int
    tax_cents: int
    total_cents: int


@router.get("/shop/rentals/{item_id}/quote", response_model=Quote)
def quote(item_id: uuid.UUID, session: SessionDep, host: HostQuery, start_date: date | None = None,
          length: Annotated[int, Query(ge=1, le=365)] = 1, quantity: Annotated[int, Query(ge=1, le=100)] = 1) -> Quote:
    """What a stay costs, night by night (seasons and weekends), with the cleaning fee and tax."""
    business = _store(session, host)
    it = _public(session, business, item_id)
    start = start_date if it.rate_unit != "hour" else None
    nights, fee = rentals.breakdown(it, length, quantity, start)
    subtotal = rentals.price(it, length, quantity, start)
    t = _tax(business, subtotal, it)
    return Quote(nights=[NightOut(date=d, price_cents=p, label=why) for d, p, why in nights], cleaning_fee_cents=fee,
                 subtotal_cents=subtotal, tax_cents=t, total_cents=subtotal + t)
