"""Abandoned cart reminders. Once a shopper enters their email at checkout, their cart is saved. If
they haven't ordered a while later (an hour by default), they get one reminder with a link that
puts the cart back; ordering after it counts as recovered. Anyone can stop these with one click.
Settings live in businesses.module_rules["cart_reminders"]; on unless the store turns it off."""

import secrets
import uuid
from datetime import UTC, datetime, timedelta

from sqlalchemy import exists, select
from sqlalchemy.orm import Session

from app import emails
from app.models import Business, CheckoutCart, Order

MAX_AGE = timedelta(days=7)  # older carts are never reminded


def settings(business: Business) -> dict:
    raw = (business.module_rules or {}).get("cart_reminders") or {}
    return {"on": bool(raw.get("on", True)), "hours": int(raw.get("hours", 1))}


def save_settings(business: Business, on: bool, hours: int) -> None:
    business.module_rules = {**(business.module_rules or {}), "cart_reminders": {"on": on, "hours": hours}}


def save(session: Session, business: Business, email: str, name: str | None, items: list[dict], code: str | None, total_cents: int) -> None:
    """Keeps the shopper's latest cart (one open cart per email)."""
    email = email.strip().lower()
    cart = session.scalar(select(CheckoutCart).where(CheckoutCart.business_id == business.id, CheckoutCart.email == email,
                                                     CheckoutCart.order_id.is_(None), CheckoutCart.reminded_at.is_(None))
                          .order_by(CheckoutCart.created_at.desc()).limit(1))
    if cart is None:
        cart = CheckoutCart(business_id=business.id, email=email, token=secrets.token_urlsafe(24), items=[])
        session.add(cart)
    cart.name, cart.items, cart.code, cart.total_cents, cart.updated_at = (name or "").strip()[:120] or None, items, code, total_cents, datetime.now(UTC)
    session.commit()


def ordered(session: Session, business_id: uuid.UUID, order: Order) -> None:
    """An order came in: their open carts are done (recovered, if they'd been reminded)."""
    for cart in session.scalars(select(CheckoutCart).where(CheckoutCart.business_id == business_id, CheckoutCart.email == order.email,
                                                           CheckoutCart.order_id.is_(None), CheckoutCart.created_at <= order.created_at)):
        cart.order_id, cart.recovered = order.id, cart.reminded_at is not None
    session.commit()


def sweep(session: Session, business: Business) -> int:
    """Sends the reminders that are due. Returns how many."""
    s = settings(business)
    if not s["on"]:
        return 0
    now = datetime.now(UTC)
    due = list(session.scalars(select(CheckoutCart).where(
        CheckoutCart.business_id == business.id, CheckoutCart.order_id.is_(None), CheckoutCart.reminded_at.is_(None),
        CheckoutCart.opted_out.is_(False), CheckoutCart.updated_at < now - timedelta(hours=s["hours"]), CheckoutCart.updated_at > now - MAX_AGE).limit(100)))
    mails = []
    url = emails.store_url(session, business) if due else ""
    for cart in due:
        stopped = session.scalar(select(exists().where(CheckoutCart.business_id == business.id, CheckoutCart.email == cart.email, CheckoutCart.opted_out)))
        later = session.scalar(select(Order).where(Order.business_id == business.id, Order.email == cart.email, Order.created_at >= cart.created_at)
                               .order_by(Order.created_at).limit(1))
        if later is not None:  # they ordered after all (maybe in store)
            cart.order_id = later.id
            continue
        if stopped:  # they asked for no cart reminders
            cart.opted_out = True
            continue
        cart.reminded_at = now
        mails.append(emails.cart_reminder(business.name, url, cart.email, cart.name or "", cart.items, cart.total_cents,
                                          f"{url}/cart?restore={cart.token}", f"{url}/cart?stop={cart.token}"))
    session.commit()
    for m in mails:
        emails.deliver(m)
    return len(mails)
