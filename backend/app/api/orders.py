"""A store's orders, seen and handled from the dashboard by anyone on the team."""

import uuid
from datetime import UTC, datetime
from typing import Annotated, Literal

from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException, status
from pydantic import BaseModel, ConfigDict, Field
from sqlalchemy import select
from sqlalchemy.orm import Session

from app import emails, giftcards, payments, refunds
from app.auth import CurrentUser, require_member
from app.db import get_session
from app.models import Business, Order, OrderItem, Product, ProductVariant, OrderRefund
from app.orders import order_out
from app.schemas import OrderOut, OrderStatusUpdate

router = APIRouter(prefix="/businesses/{business_id}/orders", tags=["orders"])
SessionDep = Annotated[Session, Depends(get_session)]


@router.get("", response_model=list[OrderOut])
def list_orders(business_id: uuid.UUID, user: CurrentUser, session: SessionDep, source: Literal["online", "pos"] | None = None) -> list[OrderOut]:
    """Orders, newest first. `source`: online orders only, or in-person (pos) sales only."""
    require_member(session, user, business_id)
    q = select(Order).where(Order.business_id == business_id, Order.status != "pending")
    if source:
        q = q.where(Order.source == source)
    orders = list(session.scalars(q.order_by(Order.number.desc())))
    return order_out(session, orders)


@router.patch("/{order_id}", response_model=OrderOut)
def set_status(
    business_id: uuid.UUID,
    order_id: uuid.UUID,
    data: OrderStatusUpdate,
    user: CurrentUser,
    session: SessionDep,
    background: BackgroundTasks,
) -> OrderOut:
    """Ship an order (optionally with carrier and tracking number), mark it delivered, or cancel
    it. Cancelling puts the items back in stock. The customer is emailed at each step, and again
    if the tracking details change."""
    require_member(session, user, business_id)
    order = session.scalar(select(Order).where(Order.id == order_id, Order.business_id == business_id).with_for_update())
    if order is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Order not found")
    if order.status == "cancelled" and data.status != "cancelled":
        raise HTTPException(status.HTTP_409_CONFLICT, "A cancelled order can't be reopened")
    if order.status == "delivered" and data.status == "cancelled":
        raise HTTPException(status.HTTP_409_CONFLICT, "A delivered order can't be cancelled")

    if data.status == "cancelled" and order.status != "cancelled":
        business = session.get(Business, business_id)
        if business is not None and order.refunded_cents < order.total_cents:
            # Refunds what's left (card first, then gift card) and puts everything back in stock.
            refunds.refund_order(session, business, order, None, None, "Order cancelled", user.email, restock_all=True, close=False)
    changed = order.status != data.status
    tracking_before = (order.carrier, order.tracking_number, order.tracking_link)
    now = datetime.now(UTC)
    if data.status in ("fulfilled", "delivered"):
        order.shipped_at = order.shipped_at or now
        if data.carrier:
            order.carrier, order.tracking_number = data.carrier, data.tracking_number
            order.tracking_link = data.tracking_link if data.carrier == "other" else None
    if data.status == "delivered":
        order.delivered_at = order.delivered_at or now
    elif data.status in ("paid", "fulfilled"):
        order.delivered_at = None
    if data.status == "paid":
        order.shipped_at = None
    new_tracking = order.status == "fulfilled" and data.status == "fulfilled" and (
        (order.carrier, order.tracking_number, order.tracking_link) != tracking_before
    )
    order.status = data.status
    session.commit()
    result = order_out(session, [order])[0]

    business = session.get(Business, business_id)
    if (changed or new_tracking) and business is not None:
        if message := emails.order_status_email(business.name, emails.store_url(session, business), result):
            background.add_task(emails.deliver, message)
    return result


class RefundLine(BaseModel):
    item_id: uuid.UUID
    quantity: int = Field(ge=1, le=999)


class RefundIn(BaseModel):
    amount_cents: int | None = Field(default=None, gt=0, le=100_000_000, description="Empty = everything not refunded yet")
    restock: list[RefundLine] = Field(default=[], max_length=200, description="Items coming back into stock")
    reason: str | None = Field(default=None, max_length=300)


class RefundOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    amount_cents: int
    to_card_cents: int
    to_gift_cents: int
    by_hand_cents: int
    reason: str | None
    items: list[dict]
    by_email: str | None
    created_at: datetime


@router.post("/{order_id}/refund", response_model=OrderOut)
def refund(business_id: uuid.UUID, order_id: uuid.UUID, data: RefundIn, user: CurrentUser, session: SessionDep, background: BackgroundTasks) -> OrderOut:
    """Refunds part or all of an order (online or in person). Owners and admins."""
    require_member(session, user, business_id, minimum_role="admin")
    business = session.get(Business, business_id)
    order = session.scalar(select(Order).where(Order.id == order_id, Order.business_id == business_id).with_for_update())
    if business is None or order is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Order not found")
    if order.status == "pending":
        raise HTTPException(status.HTTP_409_CONFLICT, "This sale hasn't been paid yet")
    record = refunds.refund_order(session, business, order, data.amount_cents, [(r.item_id, r.quantity) for r in data.restock], data.reason, user.email)
    session.commit()
    if order.email:
        background.add_task(emails.deliver, emails.refund_email(business.name, order.email, order.number, record.amount_cents, record.to_card_cents,
                                                                record.to_gift_cents, record.by_hand_cents, order.card_label))
    return order_out(session, [order])[0]


@router.get("/{order_id}/refunds", response_model=list[RefundOut])
def refund_history(business_id: uuid.UUID, order_id: uuid.UUID, user: CurrentUser, session: SessionDep) -> list[OrderRefund]:
    require_member(session, user, business_id)
    return list(session.scalars(select(OrderRefund).where(OrderRefund.order_id == order_id, OrderRefund.business_id == business_id).order_by(OrderRefund.created_at)))
