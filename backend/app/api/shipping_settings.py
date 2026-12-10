"""Shipping and pickup settings for the online store (Products › Hours & rules)."""

import uuid
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from app import shipping
from app.auth import CurrentUser, require_member
from app.db import get_session
from app.models import Business

router = APIRouter(prefix="/businesses/{business_id}/shipping", tags=["shipping"])
SessionDep = Annotated[Session, Depends(get_session)]


class ShippingSettings(BaseModel):
    ship: bool
    flat_cents: int = Field(ge=0, le=100_000)
    free_over_cents: int | None = Field(default=None, ge=0, le=10_000_000)
    pickup: bool
    pickup_note: str = Field(default="", max_length=200)


def _business(session: Session, business_id: uuid.UUID) -> Business:
    business = session.get(Business, business_id)
    assert business is not None
    return business


@router.get("", response_model=ShippingSettings)
def get_shipping(business_id: uuid.UUID, user: CurrentUser, session: SessionDep) -> ShippingSettings:
    require_member(session, user, business_id)
    return ShippingSettings(**vars(shipping.settings(_business(session, business_id))))


@router.put("", response_model=ShippingSettings)
def save_shipping(business_id: uuid.UUID, data: ShippingSettings, user: CurrentUser, session: SessionDep) -> ShippingSettings:
    """How online orders get to customers. Owners and admins."""
    require_member(session, user, business_id, minimum_role="admin")
    if not data.ship and not data.pickup:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, "Offer shipping, pickup, or both")
    business = _business(session, business_id)
    shipping.save(business, shipping.Settings(**data.model_dump() | {"pickup_note": data.pickup_note.strip()}))
    session.commit()
    return ShippingSettings(**vars(shipping.settings(business)))
