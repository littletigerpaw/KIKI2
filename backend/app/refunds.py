"""Refunding store orders (online and in person), in full or in part.

Money goes back the way it came: first to the card (through Stripe), then onto the gift card that
paid. For cash or another card machine, the team gives it back at the counter (KIKI records it).
Each refund is kept as an OrderRefund; the order's refunded_cents adds them up, and an order refunded
in full becomes cancelled. Items chosen to restock go back into stock.
"""

import uuid

from fastapi import HTTPException, status
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app import giftcards, payments
from app.models import Business, Order, OrderItem, OrderRefund, Product, ProductVariant


def refund_order(session: Session, business: Business, order: Order, amount: int | None, restock: list[tuple[uuid.UUID, int]] | None,
                 reason: str | None, by: str | None, restock_all: bool = False, close: bool = True) -> OrderRefund:
    """`amount` None = everything not yet refunded. `restock`: (order item id, how many) to put back."""
    left = order.total_cents - order.refunded_cents
    amount = left if amount is None else amount
    if left <= 0:
        raise HTTPException(status.HTTP_409_CONFLICT, "This order has already been refunded in full")
    if amount <= 0 or amount > left:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, f"You can refund up to ${left / 100:.2f}")
    paid_other = order.total_cents - order.gift_cents  # by card, cash or another machine
    already_other = min(order.refunded_cents, paid_other)
    to_other = min(amount, paid_other - already_other)
    to_gift = amount - to_other
    count = (session.scalar(select(func.count()).select_from(OrderRefund).where(OrderRefund.order_id == order.id)) or 0) + 1
    on_card = (order.payment_ref or "").startswith("pi_")
    if to_other and on_card:
        payments.refund(business, order.payment_ref, None if to_other == paid_other and already_other == 0 else to_other, key=f"{order.id}-{count}")
    if to_gift:
        giftcards.restore(session, order.gift_card_id, to_gift, f"Order #{order.number} refund {count}")
    items = []
    lines = {i.id: i for i in session.scalars(select(OrderItem).where(OrderItem.order_id == order.id))}
    back: dict[str, int] = {}  # already put back by earlier refunds
    for earlier in session.scalars(select(OrderRefund).where(OrderRefund.order_id == order.id)):
        for x in earlier.items:
            back[x.get("item_id", "")] = back.get(x.get("item_id", ""), 0) + int(x.get("quantity", 0))
    wanted = [(i.id, i.quantity) for i in lines.values() if i.product_id] if restock_all else (restock or [])
    for item_id, qty in wanted:
        item = lines.get(item_id)
        if item is None or not item.product_id or qty <= 0:
            continue
        qty = min(qty, item.quantity - back.get(str(item.id), 0))
        if qty <= 0:
            continue
        holder = session.get(ProductVariant, item.variant_id) if item.variant_id else session.get(Product, item.product_id)
        if holder is not None and holder.stock is not None:
            holder.stock += qty
        items.append({"item_id": str(item.id), "name": item.name, "quantity": qty})
    record = OrderRefund(business_id=business.id, order_id=order.id, amount_cents=amount, to_card_cents=to_other if on_card else 0, to_gift_cents=to_gift,
                         by_hand_cents=0 if on_card else to_other, reason=(reason or "").strip()[:300] or None, items=items, by_email=by)
    session.add(record)
    order.refunded_cents += amount
    if close and order.refunded_cents >= order.total_cents:
        order.status = "cancelled"
    return record
