"""Card payments for ticket orders (tours now; events later), on top of the shared `payments` steps.

What's special about tickets: requests to a partner operator keep the card on hold (not charged)
until the team confirms, then it's charged; declined or expired requests release the hold.
"""

from datetime import UTC, datetime, timedelta

from typing import TYPE_CHECKING

from sqlalchemy.orm import object_session

from app import billing, giftcards, packs, payments, stripe_pay
from app.models import Business, TicketOrder

if TYPE_CHECKING:
    from sqlalchemy.orm import Session

HOLD_LIMIT = timedelta(days=6)  # card authorizations expire after about a week
KIND = "tickets"


def match(session_id: str, lines: list[dict]) -> str:
    return payments.match_key({"session": session_id, "lines": sorted((line["type"], int(line["quantity"])) for line in lines if int(line["quantity"]) > 0)})


def gift_back(session: "Session", order: TicketOrder, why: str) -> None:
    """A booking that didn't happen or was cancelled: its gift card part goes back on the card,
    and class pack credits back on the pack."""
    giftcards.restore(session, order.gift_card_id, order.gift_cents, f"Booking #{order.number} {why}")
    packs.give_back(session, order.pack_id, order.pack_credits, f"tickets:{order.id}", f"{order.parent_name}: {why}")


def settle(business: Business, order: TicketOrder, card: payments.Card | None) -> None:
    """Right after booking: record the payment; charge it now unless it's a request awaiting confirmation."""
    if card is None:
        return
    order.payment_intent_id = card.intent_id
    order.platform_fee_cents = stripe_pay.platform_fee(order.total_cents - order.gift_cents, billing.fee_percent(business))
    if (db := object_session(order)) is not None:
        payments.used(db, card.intent_id)  # a request's hold is kept on purpose until the team decides
    if order.status == "requested":
        order.payment_status = "authorized"
        if order.confirm_by:
            order.confirm_by = min(order.confirm_by, datetime.now(UTC) + HOLD_LIMIT)
    elif order.status == "confirmed":
        order.card_label = stripe_pay.capture(card.account_id, card.intent_id)
        order.payment_status = "captured"
    else:  # declined straight away (e.g. sold out at a live operator)
        payments.release(business, card.intent_id)
        order.payment_status = "canceled"


def decided(business: Business, order: TicketOrder) -> None:
    """A request was confirmed (charge the hold) or declined/expired (release it)."""
    if order.payment_status != "authorized" or not order.payment_intent_id:
        return
    if order.status == "confirmed":
        order.card_label = stripe_pay.capture(business.stripe_account_id or "", order.payment_intent_id)
        order.payment_status = "captured"
    else:
        payments.release(business, order.payment_intent_id)
        order.payment_status = "canceled"


def cancelled(business: Business, order: TicketOrder) -> None:
    """A booking was cancelled: refund what was charged, release what was only held."""
    if not order.payment_intent_id or not business.stripe_account_id:
        return
    if order.payment_status == "captured":
        stripe_pay.refund(business.stripe_account_id, order.payment_intent_id)
        order.payment_status = "refunded"
    elif order.payment_status == "authorized":
        payments.release(business, order.payment_intent_id)
        order.payment_status = "canceled"

