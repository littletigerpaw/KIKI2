"""Shipping and pickup for online orders. A store ships for a flat rate (free over an amount, if it
likes) and/or lets customers pick up in store for free. Until it's set up, shipping is free (as
before). Settings live in businesses.module_rules["shipping"]."""

from dataclasses import dataclass

from fastapi import HTTPException, status

from app.models import Business

DEFAULTS = {"ship": True, "flat_cents": 0, "free_over_cents": None, "pickup": False, "pickup_note": ""}


@dataclass
class Settings:
    ship: bool
    flat_cents: int
    free_over_cents: int | None
    pickup: bool
    pickup_note: str  # e.g. "Ready in 2 hours. Bring your order number."


def settings(business: Business) -> Settings:
    raw = {**DEFAULTS, **((business.module_rules or {}).get("shipping") or {})}
    return Settings(ship=bool(raw["ship"]), flat_cents=int(raw["flat_cents"]), free_over_cents=raw["free_over_cents"],
                    pickup=bool(raw["pickup"]), pickup_note=str(raw["pickup_note"] or ""))


def save(business: Business, s: Settings) -> None:
    business.module_rules = {**(business.module_rules or {}), "shipping": {
        "ship": s.ship, "flat_cents": s.flat_cents, "free_over_cents": s.free_over_cents, "pickup": s.pickup, "pickup_note": s.pickup_note}}


@dataclass
class Option:
    kind: str  # ship | pickup
    label: str
    cents: int


def options(business: Business, merchandise_cents: int) -> list[Option]:
    """What the customer can choose, priced for this cart (after discounts)."""
    s = settings(business)
    out = []
    if s.ship:
        free = s.flat_cents == 0 or (s.free_over_cents is not None and merchandise_cents >= s.free_over_cents)
        out.append(Option("ship", "Shipping" if not free else "Free shipping", 0 if free else s.flat_cents))
    if s.pickup:
        out.append(Option("pickup", "Pick up in store", 0))
    return out


def cost(business: Business, delivery: str, merchandise_cents: int) -> int:
    for o in options(business, merchandise_cents):
        if o.kind == delivery:
            return o.cents
    raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT,
                        "Pickup isn't available. Please choose shipping." if delivery == "pickup" else "This store doesn't ship. Please choose pickup.")
