"""Taking payment for an order.

Test mode (local only) approves every payment without charging a card. Stripe Connect,
where the money goes straight to the store, plugs in here once a Stripe account is connected.
"""

import uuid

from fastapi import HTTPException, status

from app.config import get_settings


def charge(*, business_id: uuid.UUID, amount_cents: int, email: str) -> str:
    """Takes the payment and returns a reference to it."""
    if get_settings().payments_mode == "test":
        return f"test_{uuid.uuid4().hex[:16]}"
    raise HTTPException(status.HTTP_503_SERVICE_UNAVAILABLE, "Card payments are not connected yet")
