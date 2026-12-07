"""A store's orders, seen and handled from the dashboard by anyone on the team."""

import uuid
from datetime import UTC, datetime
from typing import Annotated, Literal

from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException, status
from sqlalchemy import select
from sqlalchemy.orm import Session

from app import emails, giftcards, payments
from app.auth import CurrentUser, require_member
from app.db import get_session
from app.models import Business, Order, OrderItem, Product, ProductVariant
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
        if business is not None:
            payments.refund(business, order.payment_ref)  # refunds the customer's card first
        giftcards.restore(session, order.gift_card_id, order.gift_cents, f"Order #{order.number} cancelled")
        for item in session.scalars(select(OrderItem).where(OrderItem.order_id == order.id)):
            if item.variant_id:
                holder: Product | ProductVariant | None = session.get(ProductVariant, item.variant_id)
            else:
                holder = session.get(Product, item.product_id) if item.product_id else None
            if holder is not None and holder.stock is not None:
                holder.stock += item.quantity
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
