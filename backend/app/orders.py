"""Turning a cart into an order, and showing orders."""

import uuid

from fastapi import HTTPException, status
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app import giftcards, payments, shipping
from app.models import Business, Order, OrderItem, Product, ProductVariant
from app.pricing import quote
from app.schemas import CartIn, CheckoutIn, OrderItemOut, OrderOut, Quote
from app.tracking import carrier_name, tracking_url

FIRST_ORDER_NUMBER = 1001


def order_out(session: Session, orders: list[Order]) -> list[OrderOut]:
    items: dict[uuid.UUID, list[OrderItem]] = {o.id: [] for o in orders}
    if orders:
        for item in session.scalars(select(OrderItem).where(OrderItem.order_id.in_(items)).order_by(OrderItem.name)):
            items[item.order_id].append(item)
    computed = {"items", "carrier_name", "tracking_url", "signed"}
    return [
        OrderOut.model_validate(
            {
                **{c: getattr(o, c) for c in OrderOut.model_fields if c not in computed},
                "items": [OrderItemOut.model_validate(i) for i in items[o.id]],
                "carrier_name": carrier_name(o.carrier),
                "tracking_url": tracking_url(o.carrier, o.tracking_number, o.tracking_link),
                "signed": bool(o.signature_png),
            }
        )
        for o in orders
    ]


SHOP = "shop"


def shop_match(data: CartIn) -> str:
    """What a card payment for a store order must match: the same items, discount code and delivery."""
    return payments.match_key({"items": [i.model_dump(mode="json") for i in data.items], "code": data.code, "delivery": data.delivery})


def shop_quote(session: Session, business: Business, data: CartIn, strict: bool = True) -> Quote:
    """The online store's price for a cart: items, discounts and tax, plus shipping (or free pickup).
    Not `strict` (previews like the cart page): a choice the store doesn't offer falls back to one it does."""
    q = quote(session, business.id, data.items, data.code)
    merchandise = q.subtotal_cents - q.discount_cents
    offered = shipping.options(business, merchandise)
    q.delivery_options = [vars(o) for o in offered]
    q.pickup_note = shipping.settings(business).pickup_note
    delivery = data.delivery if strict or any(o.kind == data.delivery for o in offered) else (offered[0].kind if offered else data.delivery)
    q.shipping_cents = shipping.cost(business, delivery, merchandise)
    q.total_cents += q.shipping_cents
    return q


def place_order(
    session: Session, business_id: uuid.UUID, data: CheckoutIn, customer_id: uuid.UUID | None, card: payments.Card | None = None
) -> Order:
    """Checks prices and stock, takes payment, and saves the order, all in one transaction."""
    # Lock what's being bought, so two shoppers can't buy the last one at the same time.
    ids = [line.product_id for line in data.items]
    locked = {
        p.id: p
        for p in session.scalars(
            select(Product).where(Product.business_id == business_id, Product.id.in_(ids)).with_for_update()
        )
    }
    variant_ids = [line.variant_id for line in data.items if line.variant_id]
    locked_variants = {
        v.id: v
        for v in session.scalars(
            select(ProductVariant)
            .where(ProductVariant.business_id == business_id, ProductVariant.id.in_(variant_ids))
            .with_for_update()
        )
    }
    business = session.get(Business, business_id)
    assert business is not None
    priced = shop_quote(session, business, data)
    if priced.problems:
        raise HTTPException(status.HTTP_409_CONFLICT, priced.problems[0])
    if data.code and priced.code_error:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, priced.code_error)

    for line in priced.lines:
        holder = locked_variants[line.variant_id] if line.variant_id else locked[line.product_id]
        if holder.stock is not None:
            holder.stock -= line.quantity

    gift_card, gift, gift_entry = giftcards.redeem(session, business_id, data.gift_code, priced.total_cents)
    due = priced.total_cents - gift
    payment_ref = card.intent_id if card else (payments.charge(business_id=business_id, amount_cents=due, email=str(data.email)) if due else None)
    number = (session.scalar(select(func.max(Order.number)).where(Order.business_id == business_id)) or FIRST_ORDER_NUMBER - 1) + 1
    if gift_entry is not None:
        gift_entry.ref = f"Order #{number}"
    order = Order(
        business_id=business_id,
        number=number,
        customer_id=customer_id,
        email=str(data.email).lower(),
        name=data.name.strip(),
        shipping_address=data.shipping_address.model_dump() if data.delivery == "ship" and data.shipping_address else {},
        delivery=data.delivery,
        shipping_cents=priced.shipping_cents,
        status="paid",
        subtotal_cents=priced.subtotal_cents,
        discount_cents=priced.discount_cents,
        tax_cents=priced.tax_cents,
        total_cents=priced.total_cents,
        discount_code=priced.discount_code,
        payment_ref=payment_ref,
        gift_card_id=gift_card.id if gift_card else None,
        gift_cents=gift,
        utm_source=data.attribution.source if data.attribution else None,
        utm_campaign=data.attribution.campaign if data.attribution else None,
    )
    session.add(order)
    session.flush()
    session.add_all(
        OrderItem(
            business_id=business_id,
            order_id=order.id,
            product_id=line.product_id,
            variant_id=line.variant_id,
            name=line.name,
            variant_label=line.variant_label,
            unit_price_cents=line.unit_price_cents,
            quantity=line.quantity,
        )
        for line in priced.lines
    )
    order.card_label = payments.capture(session, card, due)  # charged only now, with the stock and gift card secured
    session.commit()
    return order
