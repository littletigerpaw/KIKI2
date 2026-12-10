"""Abandoned cart reminders: the store's switch and how they're doing (Marketing)."""

import uuid
from datetime import datetime
from typing import Annotated

from fastapi import APIRouter, Depends
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.orm import Session

from app import carts
from app.auth import CurrentUser, require_member
from app.db import get_session
from app.models import Business, CheckoutCart, Order

router = APIRouter(prefix="/businesses/{business_id}/cart-reminders", tags=["cart reminders"])
SessionDep = Annotated[Session, Depends(get_session)]


class Recent(BaseModel):
    email: str
    total_cents: int
    updated_at: datetime
    status: str  # open | reminded | recovered | ordered


class Overview(BaseModel):
    on: bool
    hours: int
    carts: int  # saved at checkout (last 30 days)
    reminded: int
    recovered: int
    recovered_cents: int
    recent: list[Recent]


def _overview(session: Session, business: Business) -> Overview:
    s = carts.settings(business)
    rows = list(session.scalars(select(CheckoutCart).where(CheckoutCart.business_id == business.id).order_by(CheckoutCart.updated_at.desc()).limit(500)))
    order_ids = [c.order_id for c in rows if c.recovered and c.order_id]
    totals = dict(session.execute(select(Order.id, Order.total_cents).where(Order.id.in_(order_ids))).all()) if order_ids else {}

    def state(c: CheckoutCart) -> str:
        return "recovered" if c.recovered else "ordered" if c.order_id else "reminded" if c.reminded_at else "open"

    return Overview(on=s["on"], hours=s["hours"], carts=len(rows), reminded=sum(1 for c in rows if c.reminded_at),
                    recovered=sum(1 for c in rows if c.recovered), recovered_cents=sum(totals.values()),
                    recent=[Recent(email=c.email, total_cents=c.total_cents, updated_at=c.updated_at, status=state(c)) for c in rows[:20]])


@router.get("", response_model=Overview)
def overview(business_id: uuid.UUID, user: CurrentUser, session: SessionDep) -> Overview:
    require_member(session, user, business_id, minimum_role="admin")
    business = session.get(Business, business_id)
    assert business is not None
    return _overview(session, business)


class SettingsIn(BaseModel):
    on: bool
    hours: int = Field(ge=1, le=48)


@router.put("", response_model=Overview)
def save(business_id: uuid.UUID, data: SettingsIn, user: CurrentUser, session: SessionDep) -> Overview:
    require_member(session, user, business_id, minimum_role="admin")
    business = session.get(Business, business_id)
    assert business is not None
    carts.save_settings(business, data.on, data.hours)
    session.commit()
    return _overview(session, business)
