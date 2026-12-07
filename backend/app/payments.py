"""Taking payment, the same way for every checkout (store orders, food orders, tours...).

Customers pay the business directly, on its own Stripe account (Stripe Connect direct charges;
KIKI's cut is an application fee). Every card checkout has the same two steps:

1. `start`: the server prices the order and creates an authorization-only payment. The browser
   confirms it with Stripe's payment form (card, Apple Pay, Google Pay...). Nothing is charged yet.
2. The order is placed with that payment's id. `verify` checks the authorization matches exactly
   what's being bought; the order secures its stock or seats; `capture` charges the card just
   before the order is saved. If anything fails, `release` drops the hold: the customer is
   never charged for an order that didn't happen.

Cancelling a paid order refunds it (`refund`), in full or in part.

Every started card payment is recorded (PaymentAttempt). If one is never used (the customer's phone
died after approving, or they gave up), `cleanup` releases it after 30 minutes so the customer's bank
drops the hold; it runs on the next checkout and from the scheduled job.

Businesses that haven't set up Stripe run in test mode locally (`charge` approves without a card);
on the live site they can't take online payments until they do.
"""

import hashlib
import json
import time
import uuid
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta

from fastapi import HTTPException, status
from pydantic import BaseModel
from sqlalchemy import select
from sqlalchemy.orm import Session

from app import billing, stripe_pay
from app.config import get_settings
from app.models import Business, Domain, PaymentAttempt


def charge(*, business_id: uuid.UUID, amount_cents: int, email: str) -> str:
    """Test mode: approves the payment without charging a card and returns a reference."""
    if get_settings().payments_mode == "test":
        return f"test_{uuid.uuid4().hex[:16]}"
    raise HTTPException(status.HTTP_503_SERVICE_UNAVAILABLE, "Card payments are not set up for this store yet")


# ---------- Is the business ready for cards? ----------

_ready: dict[str, float] = {}  # account id -> when it was last seen ready (saves a Stripe call per checkout)


def _is_ready(account_id: str) -> bool:
    if time.monotonic() - _ready.get(account_id, -1e9) < 300:
        return True
    try:
        ok = stripe_pay.account_status(account_id).ready
    except stripe_pay.PaymentError:
        return False
    if ok:
        _ready[account_id] = time.monotonic()
    return ok


def card_mode(business: Business) -> str:
    """'stripe' when the business can take card payments, else 'test' (local only)."""
    if stripe_pay.enabled() and business.stripe_account_id and _is_ready(business.stripe_account_id):
        return "stripe"
    if get_settings().app_env == "production":
        raise HTTPException(status.HTTP_409_CONFLICT, f"{business.name} isn't set up to take payments online yet")
    return "test"


def match_key(data: dict) -> str:
    """A short fingerprint of what's being bought (Stripe metadata values are limited to 500 characters)."""
    return hashlib.sha256(json.dumps(data, sort_keys=True, default=str).encode()).hexdigest()[:40]


# ---------- Step 1: start ----------

class PaymentStart(BaseModel):
    required: bool  # false = no card needed (free, or local test mode)
    client_secret: str | None = None
    payment_intent_id: str | None = None
    stripe_account: str | None = None  # the business's Stripe account (Stripe.js needs it)
    amount_cents: int = 0


def start(session: Session, business: Business, amount: int, email: str, description: str, kind: str, match: str, save_card: bool = False) -> PaymentStart:
    if amount == 0 or card_mode(business) == "test":
        return PaymentStart(required=False, amount_cents=amount)
    cleanup(session, business, limit=5)  # tidy a few old abandoned ones while we're here
    assert business.stripe_account_id
    try:
        intent = stripe_pay.create_intent(
            business.stripe_account_id, amount, stripe_pay.platform_fee(amount, billing.fee_percent(business)), email, description,
            {"kind": kind, "match": match, "kiki_business": str(business.id)}, save_card=save_card,
        )
    except stripe_pay.PaymentError as e:
        raise HTTPException(status.HTTP_502_BAD_GATEWAY, str(e)) from None
    session.add(PaymentAttempt(business_id=business.id, intent_id=intent.id, kind=kind[:12], amount_cents=amount))
    session.commit()
    return PaymentStart(required=True, client_secret=intent.client_secret, payment_intent_id=intent.id,
                        stripe_account=business.stripe_account_id, amount_cents=amount)


# ---------- Step 2: verify, then capture (or release) ----------

@dataclass
class Card:
    """An approved card authorization, ready to be charged for exactly this amount."""
    account_id: str
    intent_id: str
    amount: int
    customer: str | None = None  # the saved card, when it was kept for later charges
    payment_method: str | None = None


def verify(business: Business, intent_id: str | None, amount: int, kind: str, match: str) -> Card | None:
    """None when no card is needed. Otherwise the authorization must be for this business,
    this kind of order, these items and this amount, and not used before."""
    if amount == 0 or card_mode(business) == "test":
        return None
    if not intent_id:
        raise HTTPException(status.HTTP_402_PAYMENT_REQUIRED, "Please add your payment details")
    assert business.stripe_account_id
    try:
        intent = stripe_pay.get_intent(business.stripe_account_id, intent_id)
    except stripe_pay.PaymentError as e:
        raise HTTPException(status.HTTP_402_PAYMENT_REQUIRED, str(e)) from None
    if intent.status != "requires_capture":
        raise HTTPException(status.HTTP_402_PAYMENT_REQUIRED, "Your payment wasn't completed. Please try again.")
    meta = intent.metadata
    if intent.amount != amount or meta.get("kind") != kind or meta.get("match") != match:
        release(business, intent_id)
        raise HTTPException(status.HTTP_409_CONFLICT, "Your order changed. Please review it and pay again (you weren't charged).")
    return Card(business.stripe_account_id, intent_id, amount, intent.customer, intent.payment_method)


ALREADY_USED = "This payment was already used"


def release(business: Business, intent_id: str | None) -> None:
    """The order didn't happen: drop the hold (an unused hold also expires by itself)."""
    if not intent_id or not business.stripe_account_id:
        return
    try:
        stripe_pay.release(business.stripe_account_id, intent_id)
    except stripe_pay.PaymentError:
        pass


def capture(session: Session, card: Card | None, amount: int) -> str | None:
    """Charges the card, right before the order is saved. If it fails, nothing is saved
    (stock goes back) and the customer sees why. Returns which card paid ("Visa •••• 4242")."""
    if card is None:
        return None
    try:
        if amount != card.amount:
            raise HTTPException(status.HTTP_409_CONFLICT, "Prices changed while you were paying. Please review your order (you weren't charged).")
        label = stripe_pay.capture(card.account_id, card.intent_id)
        used(session, card.intent_id)
        return label
    except stripe_pay.PaymentError as e:
        session.rollback()
        _drop(card)
        raise HTTPException(status.HTTP_402_PAYMENT_REQUIRED, f"{e} You haven't been charged.") from None
    except HTTPException:
        session.rollback()
        _drop(card)
        raise


def _drop(card: Card) -> None:
    try:
        stripe_pay.release(card.account_id, card.intent_id)
    except stripe_pay.PaymentError:
        pass


def refund(business: Business, payment_ref: str | None, amount: int | None = None, key: str | None = None) -> None:
    """Refunds a card payment, in full or `amount` cents (test-mode, cash and other-machine
    references need nothing). `key` makes a retry of the same refund harmless."""
    if not payment_ref or not payment_ref.startswith("pi_") or not business.stripe_account_id:
        return
    try:
        stripe_pay.refund(business.stripe_account_id, payment_ref, amount, key)
    except stripe_pay.PaymentError as e:
        raise HTTPException(status.HTTP_502_BAD_GATEWAY, f"The refund didn't go through ({e}). Nothing was changed; please try again.") from None


# ---------- Apple Pay / Google Pay ----------

def register_wallets(session: Session, business: Business) -> None:
    """Makes sure each of the store's public addresses can show Apple Pay / Google Pay.
    Runs when payments are ready and whenever a new address (e.g. a custom domain) is added."""
    if not business.stripe_account_id:
        return
    pending = session.scalars(select(Domain).where(Domain.business_id == business.id, ~Domain.wallets_ready)).all()
    changed = False
    for domain in pending:
        if not stripe_pay.public_host(domain.hostname):
            continue
        try:
            domain.wallets_ready = stripe_pay.register_domain(business.stripe_account_id, domain.hostname)
            changed = True
        except stripe_pay.PaymentError:
            pass  # tried again next time
    if changed:
        session.commit()


# ---------- Abandoned payments ----------

ABANDONED_AFTER = timedelta(minutes=30)


def used(session: Session, intent_id: str) -> None:
    """Marks a started payment as used by an order (so cleanup leaves it alone)."""
    attempt = session.scalar(select(PaymentAttempt).where(PaymentAttempt.intent_id == intent_id))
    if attempt is not None and attempt.resolved_at is None:
        attempt.resolved_at, attempt.outcome = datetime.now(UTC), "used"


def cleanup(session: Session, business: Business, limit: int = 100) -> int:
    """Releases card payments started over 30 minutes ago and never used: the customer's bank
    drops the hold and they aren't charged. Returns how many were released."""
    if not business.stripe_account_id or not stripe_pay.enabled():
        return 0
    stale = list(session.scalars(select(PaymentAttempt).where(PaymentAttempt.business_id == business.id, PaymentAttempt.resolved_at.is_(None),
                                                              PaymentAttempt.created_at < datetime.now(UTC) - ABANDONED_AFTER).limit(limit)))
    released = 0
    for attempt in stale:
        try:
            intent = stripe_pay.get_intent(business.stripe_account_id, attempt.intent_id)
        except stripe_pay.PaymentError:
            continue  # try again next time
        if intent.status == "succeeded":
            attempt.outcome = "used"
        elif intent.status == "canceled":
            attempt.outcome = "released"
        else:  # still held (requires_capture) or never finished: let it go
            release(business, attempt.intent_id)
            attempt.outcome = "released"
            released += 1
        attempt.resolved_at = datetime.now(UTC)
    if stale:
        session.commit()
    return released
