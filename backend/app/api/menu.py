"""Restaurants, from the dashboard: the menu, ordering settings, and the kitchen's orders.

Owners and admins edit the menu and settings. Everyone on the team can mark items sold out,
pause ordering when it's busy, and move orders along in the kitchen.
"""

import csv
import io
import uuid
from datetime import UTC, date, datetime, time, timedelta
from typing import Annotated, Literal
from zoneinfo import ZoneInfo

from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException, Query, Response, status
from pydantic import BaseModel, ConfigDict, Field, field_validator
from sqlalchemy import or_, select
from sqlalchemy.orm import Session

from app import couriers, emails, giftcards, payments
from app.auth import CurrentUser, require_member
from app.db import get_session
from app.models import Business, FoodOrder, FoodOrderItem, MenuItem, MenuSection
from app.restaurant import NEXT_STATUS, ChoiceGroup, save_table_settings, table_settings
from app.schemas import URL_PATTERN

router = APIRouter(prefix="/businesses/{business_id}", tags=["restaurant"])
SessionDep = Annotated[Session, Depends(get_session)]
TAGS = Literal["vegan", "vegetarian", "gluten_free", "dairy_free", "spicy", "nuts", "halal", "kosher", "popular", "new"]


# ---------- Shapes ----------

class SectionIn(BaseModel):
    name: str = Field(min_length=1, max_length=80)
    description: str | None = Field(default=None, max_length=300)
    position: int = Field(default=0, ge=0, le=1000)


class ItemIn(BaseModel):
    section_id: uuid.UUID
    name: str = Field(min_length=1, max_length=120)
    description: str = Field(default="", max_length=1000)
    price_cents: int = Field(ge=0, le=10_000_000)
    image_url: str | None = Field(default=None, max_length=2000, pattern=URL_PATTERN)
    tags: list[TAGS] = Field(default=[], max_length=10)
    choices: list[ChoiceGroup] = Field(default=[], max_length=10)
    sold_out: bool = False
    position: int = Field(default=0, ge=0, le=1000)

    @field_validator("choices")
    @classmethod
    def _unique(cls, v: list[ChoiceGroup]) -> list[ChoiceGroup]:
        if len({g.name.lower() for g in v}) != len(v):
            raise ValueError("Two choice groups have the same name")
        return v


class ItemOut(ItemIn):
    model_config = ConfigDict(from_attributes=True)
    id: uuid.UUID


class SectionOut(SectionIn):
    id: uuid.UUID
    items: list[ItemOut]


class OrderingSettings(BaseModel):
    ordering_paused: bool
    pickup_enabled: bool
    delivery_enabled: bool
    delivery_fee_cents: int = Field(ge=0, le=100_000)
    delivery_min_cents: int = Field(ge=0, le=1_000_000)
    delivery_area: str | None = Field(default=None, max_length=200)
    prep_minutes: int = Field(ge=0, le=480)
    delivery_by: Literal["own", "courier"] = "own"
    courier_provider: Literal["test", "doordash", "uber"] | None = None
    courier_auto: bool = True


class FoodOrderOut(BaseModel):
    id: uuid.UUID
    number: int
    kind: str
    table_label: str | None = None  # ordered at this table
    name: str
    email: str
    phone: str
    address: dict | None
    notes: str | None
    scheduled_for: datetime | None
    status: str
    subtotal_cents: int
    delivery_fee_cents: int
    tip_cents: int
    total_cents: int
    gift_cents: int = 0  # paid with a gift card
    tax_cents: int = 0
    created_at: datetime
    updated_at: datetime
    items: list[dict]  # name, choices, notes, unit_price_cents, quantity
    source: str = "online"  # online | uber_eats | doordash
    courier_provider: str | None = None
    courier_status: str | None = None
    courier_name: str | None = None
    courier_eta: datetime | None = None
    courier_tracking_url: str | None = None
    courier_fee_cents: int | None = None  # what the restaurant pays; never shown to customers
    notice: str | None = None  # e.g. why a courier couldn't be booked automatically


class FoodStatusUpdate(BaseModel):
    status: Literal["new", "preparing", "ready", "out_for_delivery", "completed", "cancelled"]


# ---------- Helpers ----------

def food_orders_out(session: Session, orders: list[FoodOrder], tz: str) -> list[FoodOrderOut]:
    items: dict[uuid.UUID, list[dict]] = {o.id: [] for o in orders}
    if orders:
        for i in session.scalars(select(FoodOrderItem).where(FoodOrderItem.order_id.in_(items))):
            items[i.order_id].append(
                {"name": i.name, "choices": i.choices, "notes": i.notes, "unit_price_cents": i.unit_price_cents, "quantity": i.quantity}
            )
    zone = ZoneInfo(tz)
    out = []
    for o in orders:
        fields = {f: getattr(o, f) for f in FoodOrderOut.model_fields if f not in ("items", "notice")}
        fields["created_at"] = o.created_at.astimezone(zone)
        fields["scheduled_for"] = o.scheduled_for.astimezone(zone) if o.scheduled_for else None
        fields["courier_eta"] = o.courier_eta.astimezone(zone) if o.courier_eta else None
        out.append(FoodOrderOut(**fields, items=items[o.id]))
    return out


def _business(session: Session, business_id: uuid.UUID) -> Business:
    business = session.get(Business, business_id)
    if business is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Business not found")
    return business


def _section(session: Session, business_id: uuid.UUID, section_id: uuid.UUID) -> MenuSection:
    section = session.scalar(select(MenuSection).where(MenuSection.id == section_id, MenuSection.business_id == business_id))
    if section is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Menu section not found")
    return section


def _item(session: Session, business_id: uuid.UUID, item_id: uuid.UUID) -> MenuItem:
    item = session.scalar(select(MenuItem).where(MenuItem.id == item_id, MenuItem.business_id == business_id))
    if item is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Menu item not found")
    return item


def menu_out(session: Session, business_id: uuid.UUID, include_sold_out: bool = True) -> list[SectionOut]:
    sections = list(session.scalars(select(MenuSection).where(MenuSection.business_id == business_id).order_by(MenuSection.position, MenuSection.name)))
    items = list(session.scalars(select(MenuItem).where(MenuItem.business_id == business_id).order_by(MenuItem.position, MenuItem.name)))
    return [
        SectionOut(
            id=s.id, name=s.name, description=s.description, position=s.position,
            items=[ItemOut.model_validate(i) for i in items if i.section_id == s.id and (include_sold_out or not i.sold_out)],
        )
        for s in sections
    ]


# ---------- Menu ----------

@router.get("/menu", response_model=list[SectionOut])
def get_menu(business_id: uuid.UUID, user: CurrentUser, session: SessionDep) -> list[SectionOut]:
    require_member(session, user, business_id)
    return menu_out(session, business_id)


@router.post("/menu/sections", status_code=status.HTTP_201_CREATED, response_model=SectionOut)
def add_section(business_id: uuid.UUID, data: SectionIn, user: CurrentUser, session: SessionDep) -> SectionOut:
    require_member(session, user, business_id, minimum_role="admin")
    section = MenuSection(business_id=business_id, **data.model_dump())
    session.add(section)
    session.commit()
    return SectionOut(id=section.id, items=[], **data.model_dump())


@router.put("/menu/sections/{section_id}", response_model=SectionOut)
def edit_section(business_id: uuid.UUID, section_id: uuid.UUID, data: SectionIn, user: CurrentUser, session: SessionDep) -> SectionOut:
    require_member(session, user, business_id, minimum_role="admin")
    section = _section(session, business_id, section_id)
    for key, value in data.model_dump().items():
        setattr(section, key, value)
    session.commit()
    return next(s for s in menu_out(session, business_id) if s.id == section_id)


@router.delete("/menu/sections/{section_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_section(business_id: uuid.UUID, section_id: uuid.UUID, user: CurrentUser, session: SessionDep) -> None:
    """Deletes the section and its items (past orders keep their details)."""
    require_member(session, user, business_id, minimum_role="admin")
    session.delete(_section(session, business_id, section_id))
    session.commit()


@router.post("/menu/items", status_code=status.HTTP_201_CREATED, response_model=ItemOut)
def add_item(business_id: uuid.UUID, data: ItemIn, user: CurrentUser, session: SessionDep) -> MenuItem:
    require_member(session, user, business_id, minimum_role="admin")
    _section(session, business_id, data.section_id)
    item = MenuItem(business_id=business_id, **{**data.model_dump(), "choices": [g.model_dump() for g in data.choices]})
    session.add(item)
    session.commit()
    return item


@router.put("/menu/items/{item_id}", response_model=ItemOut)
def edit_item(business_id: uuid.UUID, item_id: uuid.UUID, data: ItemIn, user: CurrentUser, session: SessionDep) -> MenuItem:
    require_member(session, user, business_id, minimum_role="admin")
    _section(session, business_id, data.section_id)
    item = _item(session, business_id, item_id)
    for key, value in {**data.model_dump(), "choices": [g.model_dump() for g in data.choices]}.items():
        setattr(item, key, value)
    session.commit()
    return item


@router.get("/menu/export.csv")
def export_menu(business_id: uuid.UUID, user: CurrentUser, session: SessionDep) -> Response:
    """The menu as a spreadsheet, e.g. to send Uber Eats or DoorDash when signing up with them."""
    require_member(session, user, business_id, minimum_role="admin")
    out = io.StringIO()
    writer = csv.writer(out)
    writer.writerow(["Section", "Item", "Description", "Price", "Choice", "Required", "Up to", "Option", "Extra price", "Labels", "Photo"])
    safe = lambda v: ("'" + v) if isinstance(v, str) and v[:1] in "=+-@" else v  # noqa: E731 - no spreadsheet formulas
    for section in menu_out(session, business_id):
        for item in section.items:
            base = [section.name, item.name, item.description, f"{item.price_cents / 100:.2f}"]
            tail = [", ".join(item.tags), item.image_url or ""]
            if not item.choices:
                writer.writerow([safe(v) for v in [*base, "", "", "", "", "", *tail]])
            for group in item.choices:
                for option in group.options:
                    row = [*base, group.name, "yes" if group.min else "no", group.max, option.name, f"{option.price_cents / 100:.2f}", *tail]
                    writer.writerow([safe(v) for v in row])
    return Response(out.getvalue(), media_type="text/csv", headers={"Content-Disposition": 'attachment; filename="menu.csv"'})


class SoldOut(BaseModel):
    sold_out: bool


@router.patch("/menu/items/{item_id}/sold-out", response_model=ItemOut)
def set_sold_out(business_id: uuid.UUID, item_id: uuid.UUID, data: SoldOut, user: CurrentUser, session: SessionDep) -> MenuItem:
    """Anyone on the team can mark an item sold out (or back on) during service."""
    require_member(session, user, business_id)
    item = _item(session, business_id, item_id)
    item.sold_out = data.sold_out
    session.commit()
    return item


@router.delete("/menu/items/{item_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_item(business_id: uuid.UUID, item_id: uuid.UUID, user: CurrentUser, session: SessionDep) -> None:
    require_member(session, user, business_id, minimum_role="admin")
    session.delete(_item(session, business_id, item_id))
    session.commit()


# ---------- Ordering settings ----------

def _settings(business: Business) -> OrderingSettings:
    return OrderingSettings(**{f: getattr(business, f) for f in OrderingSettings.model_fields})


@router.get("/ordering-settings", response_model=OrderingSettings)
def get_ordering(business_id: uuid.UUID, user: CurrentUser, session: SessionDep) -> OrderingSettings:
    require_member(session, user, business_id)
    return _settings(_business(session, business_id))


@router.put("/ordering-settings", response_model=OrderingSettings)
def save_ordering(business_id: uuid.UUID, data: OrderingSettings, user: CurrentUser, session: SessionDep) -> OrderingSettings:
    require_member(session, user, business_id, minimum_role="admin")
    business = _business(session, business_id)
    if data.delivery_by == "courier":
        if data.courier_provider is None:
            raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, "Choose a courier service")
        if not couriers.available()[data.courier_provider][0]:
            raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, f"{couriers.PROVIDERS[data.courier_provider]} isn't connected to KIKI yet")
    for key, value in data.model_dump().items():
        setattr(business, key, value)
    session.commit()
    return _settings(business)


class Pause(BaseModel):
    paused: bool


@router.put("/ordering-settings/pause", response_model=OrderingSettings)
def pause_ordering(business_id: uuid.UUID, data: Pause, user: CurrentUser, session: SessionDep) -> OrderingSettings:
    """Anyone on the team can pause online orders when the kitchen is slammed."""
    require_member(session, user, business_id)
    business = _business(session, business_id)
    business.ordering_paused = data.paused
    session.commit()
    return _settings(business)


# ---------- Couriers ----------

class CourierOption(BaseModel):
    id: str
    name: str
    available: bool
    note: str


@router.get("/couriers", response_model=list[CourierOption])
def courier_options(business_id: uuid.UUID, user: CurrentUser, session: SessionDep) -> list[CourierOption]:
    require_member(session, user, business_id)
    return [CourierOption(id=k, name=couriers.PROVIDERS[k], available=ok, note=note) for k, (ok, note) in couriers.available().items()]


def book_courier(business: Business, order: FoodOrder) -> None:
    """Books the business's courier service for a delivery order (raises if it can't)."""
    if order.kind != "delivery":
        raise HTTPException(status.HTTP_409_CONFLICT, "Only delivery orders need a courier")
    if order.courier_status in ("requested", "assigned", "picked_up"):
        raise HTTPException(status.HTTP_409_CONFLICT, "A courier is already on this order")
    if not business.courier_provider:
        raise HTTPException(status.HTTP_409_CONFLICT, "Choose a courier service in Menu → Online ordering first")
    now = datetime.now(UTC)
    remaining = 0 if order.status == "ready" else business.prep_minutes
    ready_at = max(now + timedelta(minutes=remaining), order.scheduled_for or now)
    booked = couriers.book(business.courier_provider, business, order, ready_at)
    order.courier_provider, order.courier_ref, order.courier_status = business.courier_provider, booked.ref, "requested"
    order.courier_fee_cents, order.courier_eta, order.courier_tracking_url = booked.fee_cents, booked.eta, booked.tracking_url
    order.courier_name, order.courier_requested_at = None, now


def sync_courier(session: Session, business: Business, order: FoodOrder) -> list[str]:
    """Brings the order up to date with its courier. Returns the order's new statuses (for emails)."""
    if not order.courier_provider or order.courier_status in (None, "delivered", "cancelled", "failed"):
        return []
    try:
        snap = couriers.check(order)
    except HTTPException:
        return []
    changes: list[str] = []
    order.courier_status, order.courier_name = snap.status, snap.courier_name or order.courier_name
    if snap.status == "picked_up" and order.status == "ready":
        order.status = "out_for_delivery"
        changes.append(order.status)
    elif snap.status == "delivered" and order.status in ("ready", "out_for_delivery"):
        order.status = "completed"
        changes.append(order.status)
    session.commit()
    return changes


def send_status_emails(session: Session, business: Business, order: FoodOrder, background: BackgroundTasks) -> None:
    out = food_orders_out(session, [order], business.timezone)[0]
    if message := emails.food_status_email(business.name, emails.store_url(session, business), out, order.access_key):
        background.add_task(emails.deliver, message)


def _order(session: Session, business_id: uuid.UUID, order_id: uuid.UUID) -> FoodOrder:
    order = session.scalar(select(FoodOrder).where(FoodOrder.id == order_id, FoodOrder.business_id == business_id).with_for_update())
    if order is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Order not found")
    return order


@router.post("/food-orders/{order_id}/courier", response_model=FoodOrderOut)
def request_courier(business_id: uuid.UUID, order_id: uuid.UUID, user: CurrentUser, session: SessionDep) -> FoodOrderOut:
    """Books a courier for this delivery order now."""
    require_member(session, user, business_id)
    business = _business(session, business_id)
    order = _order(session, business_id, order_id)
    if order.status in ("completed", "cancelled"):
        raise HTTPException(status.HTTP_409_CONFLICT, "This order is already finished")
    book_courier(business, order)
    session.commit()
    return food_orders_out(session, [order], business.timezone)[0]


@router.delete("/food-orders/{order_id}/courier", response_model=FoodOrderOut)
def cancel_courier(business_id: uuid.UUID, order_id: uuid.UUID, user: CurrentUser, session: SessionDep) -> FoodOrderOut:
    """Cancels the courier (e.g. to deliver it yourself). Not possible once the food is picked up."""
    require_member(session, user, business_id)
    business = _business(session, business_id)
    order = _order(session, business_id, order_id)
    if order.courier_status not in ("requested", "assigned"):
        raise HTTPException(status.HTTP_409_CONFLICT, "There's no courier to cancel" if not order.courier_status else "The courier already has the food")
    couriers.cancel(order)
    order.courier_status = "cancelled"
    session.commit()
    return food_orders_out(session, [order], business.timezone)[0]


# ---------- Kitchen ----------

@router.get("/food-orders", response_model=list[FoodOrderOut])
def kitchen(
    business_id: uuid.UUID,
    user: CurrentUser,
    session: SessionDep,
    background: BackgroundTasks,
    view: Annotated[Literal["active", "day"], Query()] = "active",
    day: Annotated[date | None, Query(description="For view=day, in the business's time zone")] = None,
) -> list[FoodOrderOut]:
    """`active` = everything still being handled; `day` = all orders placed that day."""
    require_member(session, user, business_id)
    business = _business(session, business_id)
    query = select(FoodOrder).where(FoodOrder.business_id == business_id)
    if view == "active":
        query = query.where(FoodOrder.status.in_(["new", "preparing", "ready", "out_for_delivery"]))
    else:
        tz = ZoneInfo(business.timezone)
        start = datetime.combine(day or datetime.now(tz).date(), time.min, tzinfo=tz)
        query = query.where(
            or_(
                (FoodOrder.created_at >= start) & (FoodOrder.created_at < start + timedelta(days=1)),
                (FoodOrder.scheduled_for >= start) & (FoodOrder.scheduled_for < start + timedelta(days=1)),
            )
        )
    orders = list(session.scalars(query.order_by(FoodOrder.created_at)))
    for o in orders:
        if sync_courier(session, business, o):
            send_status_emails(session, business, o, background)
    if view == "active":
        orders = [o for o in orders if o.status not in ("completed", "cancelled")]
    return food_orders_out(session, orders, business.timezone)


@router.patch("/food-orders/{order_id}", response_model=FoodOrderOut)
def move_order(
    business_id: uuid.UUID, order_id: uuid.UUID, data: FoodStatusUpdate, user: CurrentUser, session: SessionDep, background: BackgroundTasks
) -> FoodOrderOut:
    require_member(session, user, business_id)
    business = _business(session, business_id)
    order = session.scalar(select(FoodOrder).where(FoodOrder.id == order_id, FoodOrder.business_id == business_id).with_for_update())
    if order is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Order not found")
    if data.status == order.status:
        return food_orders_out(session, [order], business.timezone)[0]
    if data.status not in NEXT_STATUS[order.status]:
        raise HTTPException(status.HTTP_409_CONFLICT, f"An order that's {order.status.replace('_', ' ')} can't become {data.status.replace('_', ' ')}")
    if data.status == "out_for_delivery" and order.kind != "delivery":
        raise HTTPException(status.HTTP_409_CONFLICT, "Only delivery orders go out for delivery")
    if data.status == "out_for_delivery" and order.courier_status in ("requested", "assigned"):
        raise HTTPException(status.HTTP_409_CONFLICT, "A courier is picking this up. Cancel the courier to deliver it yourself.")
    if data.status == "cancelled":
        payments.refund(business, order.payment_ref)  # refunds the customer's card first
        giftcards.restore(session, order.gift_card_id, order.gift_cents, f"Food order #{order.number} cancelled")
    order.status = data.status
    courier_note = None
    if data.status == "cancelled" and order.courier_status in ("requested", "assigned"):
        couriers.cancel(order)
        order.courier_status = "cancelled"
    elif (
        data.status == "preparing" and order.kind == "delivery" and business.delivery_by == "courier"
        and business.courier_auto and order.courier_status in (None, "cancelled", "failed")
    ):
        try:
            book_courier(business, order)
        except HTTPException as problem:  # the order still moves on; the team can book by hand
            courier_note = problem.detail
    session.commit()
    send_status_emails(session, business, order, background)
    out = food_orders_out(session, [order], business.timezone)[0]
    if courier_note:
        out.notice = f"No courier was booked: {courier_note}. Try Request courier, or deliver it yourself."
    return out


# ---------- Ordering at the table (QR codes) ----------

class TableOrdering(BaseModel):
    on: bool
    tables: list[str] = Field(default=[], max_length=200)  # table names: "1", "12", "Patio 2", "Bar"

    @field_validator("tables")
    @classmethod
    def _clean(cls, v: list[str]) -> list[str]:
        out: list[str] = []
        for t in v:
            t = " ".join(t.split())
            if not t:
                continue
            if len(t) > 20:
                raise ValueError("Keep table names to 20 characters")
            if t.lower() not in (x.lower() for x in out):
                out.append(t)
        return out


@router.get("/table-ordering", response_model=TableOrdering)
def get_table_ordering(business_id: uuid.UUID, user: CurrentUser, session: SessionDep) -> TableOrdering:
    require_member(session, user, business_id)
    return TableOrdering(**table_settings(_business(session, business_id)))


@router.put("/table-ordering", response_model=TableOrdering)
def save_table_ordering(business_id: uuid.UUID, data: TableOrdering, user: CurrentUser, session: SessionDep) -> TableOrdering:
    """Guests scan the code on their table to order and pay from their phone. Owners and admins."""
    require_member(session, user, business_id, minimum_role="admin")
    if data.on and not data.tables:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, "Add your tables first")
    business = _business(session, business_id)
    save_table_settings(business, data.on, data.tables)
    session.commit()
    return TableOrdering(**table_settings(business))
