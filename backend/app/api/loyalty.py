"""Loyalty & rewards: the team sets the program up and sees members; customers see their card."""

import uuid
from datetime import datetime
from typing import Annotated, Literal

from fastapi import APIRouter, Depends, HTTPException, Query, status
from pydantic import BaseModel, EmailStr, Field
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app import loyalty
from app.auth import CurrentUser, CustomerEmail, require_member
from app.db import get_session
from app.hosts import business_for_host, require_module
from app.models import Business, Customer, GiftCard, LoyaltyEntry

router = APIRouter(tags=["loyalty"])
SessionDep = Annotated[Session, Depends(get_session)]
HostQuery = Annotated[str, Query(max_length=253)]


class SettingsIn(BaseModel):
    earn: Literal["visit", "dollar"]  # a stamp per visit/purchase, or a point per $1
    reward_at: int = Field(ge=1, le=1000)
    reward_cents: int = Field(ge=100, le=100_000)


class SettingsOut(SettingsIn):
    since: datetime | None  # earning counts from here


class Member(BaseModel):
    email: str
    name: str
    balance: int
    rewards: int


class Program(BaseModel):
    settings: SettingsOut
    members: list[Member]
    rewards_issued: int
    rewards_cents: int


def _business(session: Session, business_id: uuid.UUID) -> Business:
    business = session.get(Business, business_id)
    assert business is not None
    return business


def _program(session: Session, business: Business) -> Program:
    s = loyalty.settings(business)
    names = dict(session.execute(select(Customer.email, Customer.display_name).where(Customer.business_id == business.id)).all())
    rows = session.execute(select(LoyaltyEntry.email, func.sum(LoyaltyEntry.points), func.count().filter(LoyaltyEntry.kind == "reward"))
                           .where(LoyaltyEntry.business_id == business.id).group_by(LoyaltyEntry.email))
    members = sorted((Member(email=e, name=names.get(e) or e.split("@")[0], balance=int(p), rewards=int(r)) for e, p, r in rows),
                     key=lambda m: (-m.balance, -m.rewards, m.name))
    issued = sum(m.rewards for m in members)
    return Program(settings=SettingsOut(earn=s.earn, reward_at=s.reward_at, reward_cents=s.reward_cents, since=s.since), members=members[:300],
                   rewards_issued=issued, rewards_cents=issued * s.reward_cents)


@router.get("/businesses/{business_id}/loyalty", response_model=Program)
def program(business_id: uuid.UUID, user: CurrentUser, session: SessionDep) -> Program:
    require_member(session, user, business_id)
    business = _business(session, business_id)
    loyalty.sweep(session, business)
    return _program(session, business)


@router.put("/businesses/{business_id}/loyalty", response_model=Program)
def save_settings(business_id: uuid.UUID, data: SettingsIn, user: CurrentUser, session: SessionDep) -> Program:
    """Sets the program up (earning starts now, the first time). Owners and admins."""
    require_member(session, user, business_id, minimum_role="admin")
    business = _business(session, business_id)
    loyalty.save(business, data.earn, data.reward_at, data.reward_cents)
    session.commit()
    return _program(session, business)


class AdjustIn(BaseModel):
    email: EmailStr
    points: int = Field(ge=-1000, le=1000)
    reason: str = Field(default="", max_length=200)


@router.post("/businesses/{business_id}/loyalty/adjust", response_model=Program)
def adjust(business_id: uuid.UUID, data: AdjustIn, user: CurrentUser, session: SessionDep) -> Program:
    """Adds or removes stamps by hand (a missed visit, a goodwill stamp). Anyone on the team."""
    require_member(session, user, business_id)
    if data.points == 0:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, "Add or remove at least one")
    business = _business(session, business_id)
    email = str(data.email).lower()
    if data.points < 0 and loyalty.balance(session, business_id, email) + data.points < 0:
        raise HTTPException(status.HTTP_409_CONFLICT, "They don't have that many")
    loyalty.adjust(session, business, email, data.points, data.reason.strip(), user.email)
    return _program(session, business)


class CardEntry(BaseModel):
    label: str
    points: int
    at: datetime


class Reward(BaseModel):
    code: str
    initial_cents: int
    balance_cents: int
    at: datetime


class MyCard(BaseModel):
    earn: str
    reward_at: int
    reward_cents: int
    balance: int
    history: list[CardEntry]
    rewards: list[Reward]


@router.get("/shop/loyalty", response_model=MyCard)
def my_card(email: CustomerEmail, session: SessionDep, host: HostQuery) -> MyCard:
    """The signed-in customer's loyalty card at this store (anything new is credited first)."""
    business, _ = business_for_host(session, host)
    require_module(session, business, "loyalty")
    loyalty.sweep(session, business)
    s = loyalty.settings(business)
    entries = list(session.scalars(select(LoyaltyEntry).where(LoyaltyEntry.business_id == business.id, LoyaltyEntry.email == email.lower())
                                   .order_by(LoyaltyEntry.created_at.desc()).limit(50)))
    card_ids = [e.gift_card_id for e in entries if e.gift_card_id]
    cards = {c.id: c for c in session.scalars(select(GiftCard).where(GiftCard.id.in_(card_ids)))} if card_ids else {}
    return MyCard(earn=s.earn, reward_at=s.reward_at, reward_cents=s.reward_cents, balance=loyalty.balance(session, business.id, email.lower()),
                  history=[CardEntry(label=e.label, points=e.points, at=e.created_at) for e in entries],
                  rewards=[Reward(code=cards[e.gift_card_id].code, initial_cents=cards[e.gift_card_id].initial_cents,
                                  balance_cents=cards[e.gift_card_id].balance_cents, at=e.created_at)
                           for e in entries if e.gift_card_id in cards])
