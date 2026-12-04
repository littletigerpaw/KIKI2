"""Gift cards: codes, balances and their history.

A card has a 16-character code (XXXX-XXXX-XXXX-XXXX, no look-alike characters such as 0/O or 1/I),
far too many combinations to guess. Every change to its balance is a GiftCardEntry, so the card's
whole history can be shown, and the balance is always the sum of its entries.

At checkout a card pays as much of the order as its balance allows (`redeem`, with the card
locked so two checkouts can't spend the same dollars); the rest is paid by card. Cancelled orders
put the gift card part back (`restore`).
"""

import re
import secrets
import uuid

from fastapi import HTTPException, status
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models import GiftCard, GiftCardEntry

ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789"  # no 0/O, 1/I/L
MIN_CENTS, MAX_CENTS = 500, 100_000  # sold on the store: $5 to $1,000


def normalize(code: str) -> str:
    raw = re.sub(r"[^A-Z0-9]", "", code.upper())
    return "-".join(raw[i:i + 4] for i in range(0, len(raw), 4))


def _new_code(session: Session, business_id: uuid.UUID) -> str:
    while True:
        code = normalize("".join(secrets.choice(ALPHABET) for _ in range(16)))
        if not session.scalar(select(GiftCard.id).where(GiftCard.business_id == business_id, GiftCard.code == code)):
            return code


def find(session: Session, business_id: uuid.UUID, code: str, lock: bool = False) -> GiftCard | None:
    q = select(GiftCard).where(GiftCard.business_id == business_id, GiftCard.code == normalize(code))
    return session.scalar(q.with_for_update() if lock else q)


def _entry(session: Session, card: GiftCard, amount: int, kind: str, ref: str | None, by: str | None = None) -> GiftCardEntry:
    card.balance_cents += amount
    entry = GiftCardEntry(business_id=card.business_id, card_id=card.id, amount_cents=amount, kind=kind, ref=ref,
                          balance_after=card.balance_cents, by_email=by)
    session.add(entry)
    return entry


def issue(session: Session, business_id: uuid.UUID, cents: int, source: str, ref: str | None = None, by: str | None = None, **details: str | None) -> GiftCard:
    """A new card with this balance (sold on the store, or given by the team)."""
    card = GiftCard(business_id=business_id, code=_new_code(session, business_id), initial_cents=cents, balance_cents=0,
                    status="active", source=source, **details)
    session.add(card)
    session.flush()
    _entry(session, card, cents, "issue", ref, by)
    return card


def _usable(card: GiftCard | None) -> GiftCard:
    if card is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "We don't recognize that gift card code")
    if card.status != "active":
        raise HTTPException(status.HTTP_409_CONFLICT, "This gift card can't be used. Please contact the store.")
    if card.balance_cents <= 0:
        raise HTTPException(status.HTTP_409_CONFLICT, "This gift card has no balance left")
    return card


def preview(session: Session, business_id: uuid.UUID, code: str | None, total: int) -> int:
    """How much a card would pay toward this total (nothing is spent). 0 without a code."""
    if not code:
        return 0
    return min(_usable(find(session, business_id, code)).balance_cents, total)


def redeem(session: Session, business_id: uuid.UUID, code: str | None, total: int) -> tuple[GiftCard | None, int, GiftCardEntry | None]:
    """Spends as much of the card as the order needs (inside the order's transaction).
    Returns (card, amount paid by it, its history entry, to label with the order)."""
    if not code or total <= 0:
        return None, 0, None
    card = _usable(find(session, business_id, code, lock=True))
    amount = min(card.balance_cents, total)
    return card, amount, _entry(session, card, -amount, "redeem", None)


def restore(session: Session, card_id: uuid.UUID | None, cents: int, ref: str) -> None:
    """Puts a cancelled order's gift card part back (once per order)."""
    if not card_id or cents <= 0:
        return
    if session.scalar(select(GiftCardEntry.id).where(GiftCardEntry.card_id == card_id, GiftCardEntry.kind == "refund", GiftCardEntry.ref == ref)):
        return
    card = session.scalar(select(GiftCard).where(GiftCard.id == card_id).with_for_update())
    if card is not None:
        _entry(session, card, cents, "refund", ref)


def adjust(session: Session, card: GiftCard, amount: int, kind: str, ref: str | None, by: str) -> None:
    """Team changes: redeem in person (negative) or correct the balance."""
    if card.balance_cents + amount < 0:
        raise HTTPException(status.HTTP_409_CONFLICT, f"The card only has ${card.balance_cents / 100:.2f} left")
    _entry(session, card, amount, kind, ref, by)
