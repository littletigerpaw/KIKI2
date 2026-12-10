"""Restaurant ordering: menu prices with choices, when orders can be placed, and placing them.

Prices are always worked out here from the menu, never taken from the shopper's browser.
"""

import secrets
import uuid
from datetime import UTC, date, datetime, timedelta
from typing import Literal

from fastapi import HTTPException, status
from pydantic import BaseModel, EmailStr, Field, model_validator
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app import giftcards, payments, tax
from app import hours as module_hours
from app.models import Business, FoodOrder, FoodOrderItem, MenuItem
from app.scheduling import zone
from app.schemas import Address

FIRST_NUMBER = 101
TIME_STEP = timedelta(minutes=15)


# ---------- Menu choices (e.g. Size, Add-ons) ----------

class ChoiceOption(BaseModel):
    name: str = Field(min_length=1, max_length=60)
    price_cents: int = Field(default=0, ge=0, le=100_000)


class ChoiceGroup(BaseModel):
    name: str = Field(min_length=1, max_length=40)
    min: int = Field(default=0, ge=0, le=20, description="0 = optional")
    max: int = Field(default=1, ge=1, le=20)
    options: list[ChoiceOption] = Field(min_length=1, max_length=30)

    @model_validator(mode="after")
    def _check(self) -> "ChoiceGroup":
        if self.max < self.min:
            raise ValueError(f"{self.name}: the most choices can't be less than the fewest")
        if self.min > len(self.options):
            raise ValueError(f"{self.name}: asks for more choices than there are options")
        self.max = min(self.max, len(self.options))
        if len({o.name.lower() for o in self.options}) != len(self.options):
            raise ValueError(f"{self.name} has the same option twice")
        return self


# ---------- The bag ----------

class PickedChoice(BaseModel):
    group: str = Field(max_length=40)
    options: list[str] = Field(max_length=20)


class BagLine(BaseModel):
    item_id: uuid.UUID
    quantity: int = Field(ge=1, le=50)
    choices: list[PickedChoice] = Field(default=[], max_length=10)
    notes: str | None = Field(default=None, max_length=200)


class BagIn(BaseModel):
    lines: list[BagLine] = Field(min_length=1, max_length=60)
    kind: Literal["pickup", "delivery", "table"]
    table: str | None = Field(default=None, max_length=20)  # ordering at the table (from its QR code)
    tip_cents: int = Field(default=0, ge=0, le=100_000)


class PricedLine(BaseModel):
    item_id: uuid.UUID
    name: str
    choices: list[dict]  # [{"group": "Size", "option": "Large", "price_cents": 300}]
    notes: str | None
    unit_price_cents: int
    quantity: int
    line_total_cents: int


class BagQuote(BaseModel):
    lines: list[PricedLine]
    subtotal_cents: int
    delivery_fee_cents: int
    tip_cents: int
    tax_cents: int = 0  # on the food (not the delivery fee or tip)
    tax_label: str = "Sales tax"
    total_cents: int
    problems: list[str]


def price_bag(session: Session, business: Business, bag: BagIn) -> BagQuote:
    items = {
        i.id: i
        for i in session.scalars(
            select(MenuItem).where(MenuItem.business_id == business.id, MenuItem.id.in_([line.item_id for line in bag.lines]))
        )
    }
    lines: list[PricedLine] = []
    problems: list[str] = []
    for line in bag.lines:
        item = items.get(line.item_id)
        if item is None:
            problems.append("An item in your bag is no longer on the menu")
            continue
        if item.sold_out:
            problems.append(f"{item.name} is sold out right now")
            continue
        picked = {c.group: c.options for c in line.choices}
        groups = [ChoiceGroup.model_validate(g) for g in item.choices]
        unknown = set(picked) - {g.name for g in groups}
        chosen: list[dict] = []
        problem = None
        if unknown:
            problem = f"Please choose the options for {item.name} again"
        for group in groups:
            names = list(dict.fromkeys(picked.get(group.name, [])))
            if len(names) < group.min or len(names) > group.max:
                need = f"exactly {group.min}" if group.min == group.max else f"{group.min} to {group.max}"
                problem = f"{item.name}: choose {need} for {group.name}"
                break
            prices = {o.name: o.price_cents for o in group.options}
            if any(n not in prices for n in names):
                problem = f"Please choose the options for {item.name} again"
                break
            chosen += [{"group": group.name, "option": n, "price_cents": prices[n]} for n in names]
        if problem:
            problems.append(problem)
            continue
        unit = item.price_cents + sum(c["price_cents"] for c in chosen)
        lines.append(
            PricedLine(
                item_id=item.id, name=item.name, choices=chosen, notes=(line.notes or "").strip() or None,
                unit_price_cents=unit, quantity=line.quantity, line_total_cents=unit * line.quantity,
            )
        )

    subtotal = sum(line.line_total_cents for line in lines)
    fee = business.delivery_fee_cents if bag.kind == "delivery" else 0
    if bag.kind == "delivery" and not business.delivery_enabled:
        problems.append("Delivery isn't available right now")
    if bag.kind == "pickup" and not business.pickup_enabled:
        problems.append("Pickup isn't available right now")
    if bag.kind == "table":
        t = table_settings(business)
        if not t["on"]:
            problems.append("Ordering at the table isn't available right now")
        elif (bag.table or "").strip() not in t["tables"]:
            problems.append("We don't recognize that table. Please scan the code on your table again.")
    if bag.kind == "delivery" and lines and subtotal < business.delivery_min_cents:
        problems.append(f"Delivery orders need at least ${business.delivery_min_cents / 100:,.2f} of food")
    tax_cents = tax.of(subtotal, tax.rate(business, "food"))
    return BagQuote(
        lines=lines, subtotal_cents=subtotal, delivery_fee_cents=fee, tip_cents=bag.tip_cents, tax_cents=tax_cents, tax_label=business.tax_label,
        total_cents=subtotal + tax_cents + fee + bag.tip_cents, problems=problems,
    )


# ---------- Ordering at the table ----------

def table_settings(business: Business) -> dict:
    """QR-code ordering at the table: on or off, and the restaurant's table names."""
    raw = (business.module_rules or {}).get("table_ordering") or {}
    return {"on": bool(raw.get("on", False)), "tables": [str(t) for t in raw.get("tables", [])]}


def save_table_settings(business: Business, on: bool, tables: list[str]) -> None:
    business.module_rules = {**(business.module_rules or {}), "table_ordering": {"on": on, "tables": tables}}


# ---------- When orders can be placed ----------

def _periods(session: Session, business: Business, day: date) -> list[tuple[datetime, datetime]]:
    """When online ordering is open that day: the business's hours, or the menu's own (Hours & rules)."""
    return module_hours.open_periods(session, business, "menu", day, zone(business))


def has_hours(session: Session, business: Business) -> bool:
    return module_hours.has_hours(session, business, "menu")


def open_now(session: Session, business: Business, now: datetime | None = None) -> bool:
    """Taking orders for as soon as possible right now? Without opening hours set, always (except
    closed days). Orders stop the "last orders" time before closing."""
    now = (now or datetime.now(UTC)).astimezone(zone(business))
    if not has_hours(session, business):
        return not module_hours.closed(session, business.id, now.date())
    last = timedelta(minutes=module_hours.rule(business, "menu", "last_order_minutes"))
    around = module_hours.periods_around(session, business, "menu", now.date(), zone(business))  # last night's may still be open
    return any(start <= now < end - last for start, end in around)


def later_times(session: Session, business: Business, now: datetime | None = None) -> list[datetime]:
    """Times an order can be scheduled for, every 15 minutes, today and up to "order ahead" days."""
    tz = zone(business)
    now = (now or datetime.now(UTC)).astimezone(tz)
    earliest = now + timedelta(minutes=business.prep_minutes + 15)
    times: list[datetime] = []
    for i in range(module_hours.rule(business, "menu", "schedule_days") + 1):
        day = now.date() + timedelta(days=i)
        # Today also counts last night's hours if they run past midnight.
        found = module_hours.periods_around(session, business, "menu", day, tz) if i == 0 else _periods(session, business, day)
        for start, end in found:
            t = start + timedelta(minutes=business.prep_minutes)
            # line up on the quarter hour
            t = t + timedelta(minutes=(-t.minute) % 15, seconds=-t.second, microseconds=-t.microsecond)
            while t <= end:
                if t >= earliest:
                    times.append(t)
                t += TIME_STEP
    return times


# ---------- Placing an order ----------

class FoodCheckout(BagIn):
    name: str = Field(min_length=1, max_length=120)
    email: EmailStr
    phone: str | None = Field(default=None, pattern=r"^[0-9+()\-. ]{5,40}$")  # not needed at the table
    address: Address | None = None
    notes: str | None = Field(default=None, max_length=500)
    scheduled_for: datetime | None = Field(default=None, description="Empty = as soon as possible")
    payment_intent_id: str | None = Field(default=None, max_length=64)  # from /shop/food-orders/pay
    gift_code: str | None = Field(default=None, max_length=30)  # a gift card paying all or part of it

    @model_validator(mode="after")
    def _address(self) -> "FoodCheckout":
        if self.kind == "delivery" and self.address is None:
            raise ValueError("Delivery orders need an address")
        if self.kind != "table" and not self.phone:
            raise ValueError("Please add a phone number")
        if self.kind == "table" and self.scheduled_for is not None:
            raise ValueError("Orders at the table go to the kitchen right away")
        if self.scheduled_for and self.scheduled_for.tzinfo is None:
            raise ValueError("The time needs a time zone")
        return self


FOOD = "food"


def food_match(data: FoodCheckout) -> str:
    """What a card payment for a food order must match: the same bag, kind and tip."""
    return payments.match_key(data.model_dump(mode="json", include={"lines", "kind", "table", "tip_cents"}))


def check_open(session: Session, business: Business, data: FoodCheckout) -> None:
    if business.ordering_paused:
        raise HTTPException(status.HTTP_409_CONFLICT, f"{business.name} isn't taking online orders right now")
    if data.scheduled_for is None:
        if not open_now(session, business):
            raise HTTPException(status.HTTP_409_CONFLICT, "We're closed right now. Please choose a later time.")
    elif data.scheduled_for.astimezone(zone(business)) not in later_times(session, business):
        raise HTTPException(status.HTTP_409_CONFLICT, "That time isn't available. Please choose another.")


def place(session: Session, business: Business, data: FoodCheckout, customer_id: uuid.UUID | None, card: payments.Card | None = None) -> FoodOrder:
    check_open(session, business, data)
    priced = price_bag(session, business, data)
    if priced.problems:
        raise HTTPException(status.HTTP_409_CONFLICT, priced.problems[0])
    if not priced.lines:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, "Your bag is empty")

    gift_card, gift, gift_entry = giftcards.redeem(session, business.id, data.gift_code, priced.total_cents)
    due = priced.total_cents - gift
    payment_ref = card.intent_id if card else (payments.charge(business_id=business.id, amount_cents=due, email=str(data.email)) if due else None)
    number = (session.scalar(select(func.max(FoodOrder.number)).where(FoodOrder.business_id == business.id)) or FIRST_NUMBER - 1) + 1
    if gift_entry is not None:
        gift_entry.ref = f"Food order #{number}"
    order = FoodOrder(
        business_id=business.id,
        number=number,
        access_key=secrets.token_urlsafe(18),
        customer_id=customer_id,
        kind=data.kind,
        name=data.name.strip(),
        email=str(data.email).lower(),
        phone=data.phone or "",
        table_label=(data.table or "").strip() or None if data.kind == "table" else None,
        address=data.address.model_dump() if data.address and data.kind == "delivery" else None,
        notes=data.notes,
        scheduled_for=data.scheduled_for,
        status="new",
        subtotal_cents=priced.subtotal_cents,
        delivery_fee_cents=priced.delivery_fee_cents,
        tip_cents=priced.tip_cents,
        tax_cents=priced.tax_cents,
        total_cents=priced.total_cents,
        payment_ref=payment_ref,
        gift_card_id=gift_card.id if gift_card else None,
        gift_cents=gift,
    )
    session.add(order)
    session.flush()
    session.add_all(
        FoodOrderItem(
            business_id=business.id, order_id=order.id, item_id=line.item_id, name=line.name, choices=line.choices,
            notes=line.notes, unit_price_cents=line.unit_price_cents, quantity=line.quantity,
        )
        for line in priced.lines
    )
    order.card_label = payments.capture(session, card, due)
    session.commit()
    return order


# What can follow what in the kitchen.
NEXT_STATUS: dict[str, set[str]] = {
    "new": {"preparing", "ready", "cancelled"},
    "preparing": {"ready", "cancelled", "new"},
    "ready": {"completed", "out_for_delivery", "preparing", "cancelled"},
    "out_for_delivery": {"completed", "ready", "cancelled"},
    "completed": {"ready"},
    "cancelled": set(),
}

