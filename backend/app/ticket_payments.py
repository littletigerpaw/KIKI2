"""Card payments for ticket orders (tours now; events later), on the business's own Stripe account.

1. `prepare` works out the price on the server and creates an authorization-only payment.
2. The customer's browser confirms it with Stripe (card, Apple Pay, Google Pay...).
3. `verify` checks that authorization matches exactly what's being booked.
4. After booking: instant bookings are charged (`settle`); requests keep the hold until the team
   confirms (`decided`). Anything that falls through releases the hold, never charging the customer.
5. Cancelling refunds (charged) or releases (held).

Businesses that haven't set up Stripe stay in test mode locally; on the live site they can't take
paid bookings until they do.
"""

import json
import time
from datetime import UTC, datetime, timedelta
from typing import TYPE_CHECKING

from fastapi import HTTPException, status

from app import stripe_pay
from app.config import get_settings
from app.models import Business, TicketOrder

if TYPE_CHECKING:
    from sqlalchemy.orm import Session

HOLD_LIMIT = timedelta(days=6)  # card authorizations expire after about a week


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


def mode(business: Business) -> str:
    """'stripe' when the business can take card payments, else 'test' (local only)."""
    if stripe_pay.enabled() and business.stripe_account_id and _is_ready(business.stripe_account_id):
        return "stripe"
    if get_settings().app_env == "production":
        raise HTTPException(status.HTTP_409_CONFLICT, f"{business.name} isn't set up to take payments online yet")
    return "test"


def lines_key(lines: list[dict]) -> str:
    return json.dumps(sorted((line["type"], int(line["quantity"])) for line in lines if int(line["quantity"]) > 0))


def verify(business: Business, intent_id: str | None, amount: int, session_id: str, lines: list[dict]) -> stripe_pay.Intent:
    """The authorization must be for this business, this departure, these tickets, this amount."""
    if not intent_id:
        raise HTTPException(status.HTTP_402_PAYMENT_REQUIRED, "Please add your payment details")
    assert business.stripe_account_id
    try:
        intent = stripe_pay.get_intent(business.stripe_account_id, intent_id)
    except stripe_pay.PaymentError as e:
        raise HTTPException(status.HTTP_402_PAYMENT_REQUIRED, str(e)) from None
    meta = intent.metadata
    if intent.status != "requires_capture":
        raise HTTPException(status.HTTP_402_PAYMENT_REQUIRED, "Your payment wasn't completed. Please try again.")
    if intent.amount != amount or meta.get("session_id") != session_id or meta.get("lines") != lines_key(lines):
        _release(business, intent_id)
        raise HTTPException(status.HTTP_409_CONFLICT, "Your booking changed. Please review it and pay again (you weren't charged).")
    return intent


def _release(business: Business, intent_id: str) -> None:
    try:
        stripe_pay.release(business.stripe_account_id or "", intent_id)
    except stripe_pay.PaymentError:
        pass  # an unconfirmed authorization also expires by itself


def failed(business: Business, intent_id: str | None) -> None:
    """The booking didn't happen: release the hold."""
    if intent_id and business.stripe_account_id:
        _release(business, intent_id)


def settle(business: Business, order: TicketOrder, intent_id: str | None) -> None:
    """Right after booking: record the payment; charge it now unless it's a request awaiting confirmation."""
    if not intent_id:
        return
    order.payment_intent_id, order.platform_fee_cents = intent_id, stripe_pay.platform_fee(order.total_cents)
    if order.status == "requested":
        order.payment_status = "authorized"
        if order.confirm_by:
            order.confirm_by = min(order.confirm_by, datetime.now(UTC) + HOLD_LIMIT)
    elif order.status == "confirmed":
        stripe_pay.capture(business.stripe_account_id or "", intent_id)
        order.payment_status = "captured"
    else:  # declined straight away (e.g. sold out at a live operator)
        failed(business, intent_id)
        order.payment_status = "canceled"


def decided(business: Business, order: TicketOrder) -> None:
    """A request was confirmed (charge the hold) or declined/expired (release it)."""
    if order.payment_status != "authorized" or not order.payment_intent_id:
        return
    if order.status == "confirmed":
        stripe_pay.capture(business.stripe_account_id or "", order.payment_intent_id)
        order.payment_status = "captured"
    else:
        failed(business, order.payment_intent_id)
        order.payment_status = "canceled"


def cancelled(business: Business, order: TicketOrder) -> None:
    """A booking was cancelled: refund what was charged, release what was only held."""
    if not order.payment_intent_id or not business.stripe_account_id:
        return
    if order.payment_status == "captured":
        stripe_pay.refund(business.stripe_account_id, order.payment_intent_id)
        order.payment_status = "refunded"
    elif order.payment_status == "authorized":
        failed(business, order.payment_intent_id)
        order.payment_status = "canceled"


def register_wallets(session: "Session", business: Business) -> None:
    """Makes sure each of the store's public addresses can show Apple Pay / Google Pay.
    Runs when payments are ready and whenever a new address (e.g. a custom domain) is added."""
    from sqlalchemy import select

    from app.models import Domain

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
