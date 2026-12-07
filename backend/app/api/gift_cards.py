"""Gift cards from the dashboard (see every card, give them out, redeem in person) and on the store
(buy one for someone, check a balance). Spending them at checkout is in the checkouts themselves."""

import uuid
from datetime import datetime
from typing import Annotated, Literal

from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException, Query, status
from pydantic import BaseModel, ConfigDict, EmailStr, Field
from sqlalchemy import false, func, or_, select
from sqlalchemy.orm import Session

from app import emails, giftcards, payments
from app.auth import CurrentUser, require_member
from app.db import get_session
from app.hosts import business_for_host, require_module
from app.models import Business, GiftCard, GiftCardEntry

router = APIRouter(tags=["gift cards"])
SessionDep = Annotated[Session, Depends(get_session)]
HostQuery = Annotated[str, Query(max_length=253)]
KIND = "gift_card"
PRESETS = [2500, 5000, 10000, 20000]


class CardOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: uuid.UUID
    code: str
    initial_cents: int
    balance_cents: int
    status: str
    source: str
    purchaser_name: str | None
    purchaser_email: str | None
    recipient_name: str | None
    recipient_email: str | None
    message: str | None
    note: str | None
    created_at: datetime


class EntryOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    amount_cents: int
    kind: str
    ref: str | None
    balance_after: int
    by_email: str | None
    created_at: datetime


class CardDetail(CardOut):
    history: list[EntryOut]


class CardsPage(BaseModel):
    cards: list[CardOut]
    outstanding_cents: int  # unspent balances: what the business still owes in goods/services
    sold_cents: int  # all gift cards sold (not counting ones given out)
    active: int


class IssueIn(BaseModel):
    amount_cents: int = Field(ge=100, le=1_000_000)
    recipient_name: str | None = Field(default=None, max_length=120)
    recipient_email: EmailStr | None = None
    message: str | None = Field(default=None, max_length=500)
    note: str | None = Field(default=None, max_length=300, description="For the team, e.g. 'Raffle prize'")


class ChangeIn(BaseModel):
    amount_cents: int = Field(ge=-1_000_000, le=1_000_000)
    note: str | None = Field(default=None, max_length=80)


class StatusIn(BaseModel):
    status: Literal["active", "disabled"]


def _card(session: Session, business_id: uuid.UUID, card_id: uuid.UUID, lock: bool = False) -> GiftCard:
    q = select(GiftCard).where(GiftCard.id == card_id, GiftCard.business_id == business_id)
    card = session.scalar(q.with_for_update() if lock else q)
    if card is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Gift card not found")
    return card


def _detail(session: Session, card: GiftCard) -> CardDetail:
    history = session.scalars(select(GiftCardEntry).where(GiftCardEntry.card_id == card.id).order_by(GiftCardEntry.created_at.desc()))
    return CardDetail(**CardOut.model_validate(card).model_dump(), history=[EntryOut.model_validate(e) for e in history])


def _send(session: Session, business: Business, card: GiftCard, background: BackgroundTasks) -> None:
    to = card.recipient_email or card.purchaser_email
    if to:
        url = emails.store_url(session, business)
        background.add_task(emails.deliver, emails.gift_card_email(business.name, url, card.code, card.initial_cents, to,
                                                                   card.recipient_name if card.recipient_email else card.purchaser_name,
                                                                   card.purchaser_name if card.recipient_email else None, card.message))


# ---------- Dashboard ----------

@router.get("/businesses/{business_id}/gift-cards", response_model=CardsPage)
def list_cards(business_id: uuid.UUID, user: CurrentUser, session: SessionDep, q: Annotated[str | None, Query(max_length=120)] = None) -> CardsPage:
    """Gift cards, newest first; `q` finds a code, name or email."""
    require_member(session, user, business_id)
    query = select(GiftCard).where(GiftCard.business_id == business_id)
    if q and q.strip():
        like = f"%{q.strip().lower()}%"
        code = giftcards.normalize(q)
        query = query.where(or_(GiftCard.code.like(f"%{code}%") if code else false(), func.lower(GiftCard.recipient_email).like(like),
                                func.lower(GiftCard.purchaser_email).like(like), func.lower(GiftCard.recipient_name).like(like),
                                func.lower(GiftCard.purchaser_name).like(like)))
    cards = list(session.scalars(query.order_by(GiftCard.created_at.desc()).limit(500)))
    outstanding, sold, active = session.execute(
        select(func.coalesce(func.sum(GiftCard.balance_cents).filter(GiftCard.status == "active"), 0),
               func.coalesce(func.sum(GiftCard.initial_cents).filter(GiftCard.source == "sold"), 0),
               func.count().filter(GiftCard.status == "active", GiftCard.balance_cents > 0))
        .where(GiftCard.business_id == business_id)
    ).one()
    return CardsPage(cards=[CardOut.model_validate(c) for c in cards], outstanding_cents=outstanding, sold_cents=sold, active=active)


@router.get("/businesses/{business_id}/gift-cards/{card_id}", response_model=CardDetail)
def card_detail(business_id: uuid.UUID, card_id: uuid.UUID, user: CurrentUser, session: SessionDep) -> CardDetail:
    require_member(session, user, business_id)
    return _detail(session, _card(session, business_id, card_id))


@router.post("/businesses/{business_id}/gift-cards", status_code=status.HTTP_201_CREATED, response_model=CardDetail)
def give_card(business_id: uuid.UUID, data: IssueIn, user: CurrentUser, session: SessionDep, background: BackgroundTasks) -> CardDetail:
    """Gives out a gift card (a prize, an apology, a thank-you). Emailed if there's an email. Owners and admins."""
    require_member(session, user, business_id, minimum_role="admin")
    business = session.get(Business, business_id)
    assert business is not None
    card = giftcards.issue(session, business_id, data.amount_cents, "issued", ref="Given by the team", by=user.email,
                           recipient_name=data.recipient_name, recipient_email=str(data.recipient_email).lower() if data.recipient_email else None,
                           message=data.message, note=data.note, purchaser_name=business.name)
    session.commit()
    _send(session, business, card, background)
    return _detail(session, card)


@router.post("/businesses/{business_id}/gift-cards/{card_id}/redeem", response_model=CardDetail)
def redeem_in_person(business_id: uuid.UUID, card_id: uuid.UUID, data: ChangeIn, user: CurrentUser, session: SessionDep) -> CardDetail:
    """Spends part of a card at the counter (anyone on the team)."""
    require_member(session, user, business_id)
    if data.amount_cents <= 0:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, "Enter the amount to take off the card")
    card = _card(session, business_id, card_id, lock=True)
    if card.status != "active":
        raise HTTPException(status.HTTP_409_CONFLICT, "This gift card is switched off")
    giftcards.adjust(session, card, -data.amount_cents, "redeem", data.note or "In person", user.email)
    session.commit()
    return _detail(session, card)


@router.post("/businesses/{business_id}/gift-cards/{card_id}/adjust", response_model=CardDetail)
def adjust_balance(business_id: uuid.UUID, card_id: uuid.UUID, data: ChangeIn, user: CurrentUser, session: SessionDep) -> CardDetail:
    """Corrects a balance up or down, with a reason. Owners and admins."""
    require_member(session, user, business_id, minimum_role="admin")
    if data.amount_cents == 0 or not (data.note or "").strip():
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, "Enter an amount and a reason")
    card = _card(session, business_id, card_id, lock=True)
    giftcards.adjust(session, card, data.amount_cents, "adjust", data.note, user.email)
    session.commit()
    return _detail(session, card)


@router.post("/businesses/{business_id}/gift-cards/{card_id}/status", response_model=CardDetail)
def set_status(business_id: uuid.UUID, card_id: uuid.UUID, data: StatusIn, user: CurrentUser, session: SessionDep) -> CardDetail:
    """Switches a card off (e.g. reported stolen) or back on. Owners and admins."""
    require_member(session, user, business_id, minimum_role="admin")
    card = _card(session, business_id, card_id)
    card.status = data.status
    session.commit()
    return _detail(session, card)


# ---------- Store ----------

class ShopInfo(BaseModel):
    presets: list[int]
    min_cents: int
    max_cents: int


class BuyIn(BaseModel):
    amount_cents: int = Field(ge=giftcards.MIN_CENTS, le=giftcards.MAX_CENTS)
    purchaser_name: str = Field(min_length=1, max_length=120)
    purchaser_email: EmailStr
    recipient_name: str | None = Field(default=None, max_length=120)
    recipient_email: EmailStr | None = Field(default=None, description="Empty = send it to me")
    message: str | None = Field(default=None, max_length=500)
    payment_intent_id: str | None = Field(default=None, max_length=64)


class Bought(BaseModel):
    code: str
    amount_cents: int
    sent_to: str


class Balance(BaseModel):
    code: str
    balance_cents: int
    initial_cents: int
    usable: bool


def _store(session: Session, host: str) -> Business:
    business, _ = business_for_host(session, host)
    require_module(session, business, "gift_cards")
    return business


def _match(data: BuyIn) -> str:
    return payments.match_key({"amount": data.amount_cents, "from": str(data.purchaser_email).lower(), "to": str(data.recipient_email or "").lower()})


@router.get("/shop/gift-cards", response_model=ShopInfo)
def shop_info(session: SessionDep, host: HostQuery) -> ShopInfo:
    _store(session, host)
    return ShopInfo(presets=PRESETS, min_cents=giftcards.MIN_CENTS, max_cents=giftcards.MAX_CENTS)


@router.post("/shop/gift-cards/pay", response_model=payments.PaymentStart)
def start_payment(data: BuyIn, session: SessionDep, host: HostQuery) -> payments.PaymentStart:
    """Step 1 of buying a gift card: starts the card payment on the business's Stripe account."""
    business = _store(session, host)
    return payments.start(session, business, data.amount_cents, str(data.purchaser_email), f"{business.name} gift card", KIND, _match(data))


@router.post("/shop/gift-cards", status_code=status.HTTP_201_CREATED, response_model=Bought)
def buy(data: BuyIn, session: SessionDep, host: HostQuery, background: BackgroundTasks) -> Bought:
    """Step 2: once the payment is approved, the card is created, charged, and emailed."""
    business = _store(session, host)
    try:
        card_payment = payments.verify(business, data.payment_intent_id, data.amount_cents, KIND, _match(data))
        if card_payment and session.scalar(select(GiftCard.id).where(GiftCard.payment_ref == card_payment.intent_id)):
            raise HTTPException(status.HTTP_409_CONFLICT, payments.ALREADY_USED)
    except HTTPException as problem:
        if problem.detail != payments.ALREADY_USED:
            payments.release(business, data.payment_intent_id)
        raise
    ref = card_payment.intent_id if card_payment else payments.charge(business_id=business.id, amount_cents=data.amount_cents, email=str(data.purchaser_email))
    card = giftcards.issue(
        session, business.id, data.amount_cents, "sold", ref="Bought online",
        purchaser_name=data.purchaser_name.strip(), purchaser_email=str(data.purchaser_email).lower(),
        recipient_name=(data.recipient_name or "").strip() or None, recipient_email=str(data.recipient_email).lower() if data.recipient_email else None,
        message=(data.message or "").strip() or None,
    )
    card.payment_ref = ref
    card.card_label = payments.capture(session, card_payment, data.amount_cents)
    session.commit()
    _send(session, business, card, background)
    if card.recipient_email:
        background.add_task(emails.deliver, emails.gift_card_receipt(business.name, emails.store_url(session, business), card.initial_cents,
                                                                     card.purchaser_email or "", card.recipient_email))
    return Bought(code=card.code, amount_cents=card.initial_cents, sent_to=card.recipient_email or card.purchaser_email or "")


@router.get("/shop/gift-cards/balance", response_model=Balance)
def balance(session: SessionDep, host: HostQuery, code: Annotated[str, Query(min_length=4, max_length=30)]) -> Balance:
    """What's left on a card (anyone with the code)."""
    business, _ = business_for_host(session, host)
    card = giftcards.find(session, business.id, code)
    if card is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "We don't recognize that gift card code")
    return Balance(code=card.code, balance_cents=card.balance_cents, initial_cents=card.initial_cents, usable=card.status == "active" and card.balance_cents > 0)
