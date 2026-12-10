"""Loyalty & rewards: customers with an account earn a stamp per visit/purchase, or a point per $1,
on what they buy and book from when the program starts. At the goal they get a reward: store
credit, issued as a gift card code that works at every checkout.

Earning is worked out by `sweep` (the regular job, and whenever a customer looks at their card), so
no checkout has to know about it. Each sale earns once; bookings paid at the Register earn through
that sale.
"""

import uuid
from dataclasses import dataclass
from datetime import UTC, datetime

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app import emails, giftcards
from app.models import Booking, Business, Customer, FoodOrder, LoyaltyEntry, Order, Rental, TicketOrder

DEFAULTS = {"earn": "visit", "reward_at": 10, "reward_cents": 1000}


@dataclass
class Settings:
    earn: str  # visit | dollar
    reward_at: int  # stamps/points needed
    reward_cents: int  # store credit given
    since: datetime | None  # earning counts from here (when the program was set up)


def settings(business: Business) -> Settings:
    raw = {**DEFAULTS, **((business.module_rules or {}).get("loyalty") or {})}
    since = datetime.fromisoformat(raw["since"]) if raw.get("since") else None
    return Settings(earn=raw["earn"], reward_at=int(raw["reward_at"]), reward_cents=int(raw["reward_cents"]), since=since)


def save(business: Business, earn: str, reward_at: int, reward_cents: int) -> Settings:
    current = (business.module_rules or {}).get("loyalty") or {}
    since = current.get("since") or datetime.now(UTC).isoformat()
    business.module_rules = {**(business.module_rules or {}), "loyalty": {"earn": earn, "reward_at": reward_at, "reward_cents": reward_cents, "since": since}}
    return settings(business)


def balance(session: Session, business_id: uuid.UUID, email: str) -> int:
    return session.scalar(select(func.coalesce(func.sum(LoyaltyEntry.points), 0)).where(LoyaltyEntry.business_id == business_id,
                                                                                       LoyaltyEntry.email == email)) or 0


def _earned(session: Session, business: Business, s: Settings) -> list[tuple[str, uuid.UUID, str, int, str]]:
    """(source kind, id, email, cents, label) of finished sales since the program started, by customers with an account."""
    since = s.since
    if since is None:
        return []
    accounts = select(Customer.email).where(Customer.business_id == business.id)
    bid = business.id
    now = datetime.now(UTC)
    out: list[tuple[str, uuid.UUID, str, int, str]] = []
    for o in session.scalars(select(Order).where(Order.business_id == bid, Order.created_at >= since, Order.email.in_(accounts),
                                                 Order.status.in_(["paid", "fulfilled", "delivered"]))):
        out.append(("order", o.id, o.email, o.total_cents - o.tip_cents, f"Order #{o.number}"))
    for b in session.scalars(select(Booking).where(Booking.business_id == bid, Booking.starts_at >= since, Booking.starts_at <= now,
                                                   Booking.status == "completed", Booking.settled_order_id.is_(None), Booking.email.in_(accounts))):
        cents = b.paid_cents - b.refunded_cents + b.visit_paid_cents if b.checked_out_at else (0 if b.pack_credits else b.price_cents)
        out.append(("booking", b.id, b.email, cents, b.service_name))
    for t in session.scalars(select(TicketOrder).where(TicketOrder.business_id == bid, TicketOrder.created_at >= since, TicketOrder.starts_at <= now,
                                                       TicketOrder.status == "confirmed", TicketOrder.email.in_(accounts))):
        out.append(("tickets", t.id, t.email, t.total_cents, t.parent_name))
    for f in session.scalars(select(FoodOrder).where(FoodOrder.business_id == bid, FoodOrder.created_at >= since, FoodOrder.status == "completed",
                                                     FoodOrder.email.in_(accounts))):
        out.append(("food", f.id, f.email, f.total_cents - f.tip_cents, f"Food order #{f.number}"))
    for r in session.scalars(select(Rental).where(Rental.business_id == bid, Rental.created_at >= since, Rental.status == "returned",
                                                  Rental.email.in_(accounts))):
        out.append(("rental", r.id, r.email, r.total_cents, r.item_name))
    return out


def sweep(session: Session, business: Business) -> int:
    """Credits new finished sales and issues any rewards now due. Returns rewards issued."""
    s = settings(business)
    found = _earned(session, business, s)
    if not found:
        return 0
    done = {(k, i) for k, i in session.execute(select(LoyaltyEntry.source_kind, LoyaltyEntry.source_id).where(
        LoyaltyEntry.business_id == business.id, LoyaltyEntry.kind == "earn"))}
    touched: set[str] = set()
    for kind, source_id, email, cents, label in found:
        if (kind, source_id) in done:
            continue
        points = 1 if s.earn == "visit" else max(cents, 0) // 100
        if points <= 0:
            continue
        email = email.lower()
        session.add(LoyaltyEntry(business_id=business.id, email=email, points=points, kind="earn", source_kind=kind, source_id=source_id, label=label[:200]))
        touched.add(email)
    session.flush()
    mails = [m for email in touched for m in _reward_due(session, business, s, email)]
    session.commit()
    for m in mails:  # only once the rewards are saved
        emails.deliver(m)
    return len(mails)


def _reward_due(session: Session, business: Business, s: Settings, email: str, by: str | None = None) -> list[emails.Email]:
    """Turns every full card into a reward (leftover stamps carry over). Returns the emails to send."""
    out: list[emails.Email] = []
    while s.reward_at > 0 and balance(session, business.id, email) >= s.reward_at:
        customer = session.scalar(select(Customer).where(Customer.business_id == business.id, Customer.email == email))
        card = giftcards.issue(session, business.id, s.reward_cents, "issued", ref="Loyalty reward", by=by,
                               recipient_name=customer.display_name if customer else None, recipient_email=email, note="Loyalty reward")
        session.add(LoyaltyEntry(business_id=business.id, email=email, points=-s.reward_at, kind="reward", label="Reward", gift_card_id=card.id, created_by=by))
        session.flush()
        url = emails.store_url(session, business)
        out.append(emails.loyalty_reward(business.name, url, email, customer.display_name if customer else "", card.code, s.reward_cents))
    return out


def adjust(session: Session, business: Business, email: str, points: int, reason: str, by: str) -> None:
    session.add(LoyaltyEntry(business_id=business.id, email=email.lower(), points=points, kind="adjust", label=reason[:200] or "Adjusted", created_by=by))
    session.flush()
    mails = _reward_due(session, business, settings(business), email.lower(), by)
    session.commit()
    for m in mails:
        emails.deliver(m)
