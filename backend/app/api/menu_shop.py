"""Restaurant ordering from the store: the menu, pricing the bag, ordering, following an order."""

import secrets
import uuid
from datetime import datetime
from typing import Annotated

from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException, Query, status
from pydantic import BaseModel
from sqlalchemy import select
from sqlalchemy.orm import Session

from app import emails, giftcards, payments
from app.api.menu import FoodOrderOut, SectionOut, food_orders_out, menu_out, send_status_emails, sync_courier
from app.auth import CustomerEmail, MaybeCustomerEmail
from app.db import get_session
from app.hosts import business_for_host, require_module
from app.models import Business, Customer, FoodOrder
from app.restaurant import FOOD, BagIn, BagQuote, FoodCheckout, check_open, food_match, later_times, open_now, place, price_bag, table_settings

router = APIRouter(prefix="/shop", tags=["restaurant (store)"])
SessionDep = Annotated[Session, Depends(get_session)]
HostQuery = Annotated[str, Query(max_length=253, description="The store's address the customer is on")]


class OrderingInfo(BaseModel):
    open_now: bool
    paused: bool
    pickup: bool
    delivery: bool
    delivery_fee_cents: int
    delivery_min_cents: int
    delivery_area: str | None
    prep_minutes: int
    timezone: str
    later_times: list[datetime]
    tables: list[str] = []  # ordering at the table is on, for these tables


class PublicMenu(BaseModel):
    sections: list[SectionOut]
    ordering: OrderingInfo


class PlacedOrder(BaseModel):
    order: FoodOrderOut
    access_key: str  # for the order's status page (guests have no account)


def _restaurant(session: Session, host: str) -> Business:
    business, _ = business_for_host(session, host)
    require_module(session, business, "menu")
    return business


def _customer(session: Session, business: Business, email: str | None) -> Customer | None:
    if email is None:
        return None
    return session.scalar(select(Customer).where(Customer.business_id == business.id, Customer.email == email))


@router.get("/menu", response_model=PublicMenu)
def menu(session: SessionDep, host: HostQuery) -> PublicMenu:
    business = _restaurant(session, host)
    return PublicMenu(
        sections=[s for s in menu_out(session, business.id) if s.items],
        ordering=OrderingInfo(
            open_now=open_now(session, business),
            paused=business.ordering_paused,
            pickup=business.pickup_enabled,
            delivery=business.delivery_enabled,
            delivery_fee_cents=business.delivery_fee_cents,
            delivery_min_cents=business.delivery_min_cents,
            delivery_area=business.delivery_area,
            prep_minutes=business.prep_minutes,
            timezone=business.timezone,
            later_times=later_times(session, business),
            tables=table_settings(business)["tables"] if table_settings(business)["on"] else [],
        ),
    )


@router.post("/menu/quote", response_model=BagQuote)
def quote(data: BagIn, session: SessionDep, host: HostQuery) -> BagQuote:
    return price_bag(session, _restaurant(session, host), data)


@router.post("/food-orders/pay", response_model=payments.PaymentStart)
def start_payment(data: FoodCheckout, session: SessionDep, host: HostQuery) -> payments.PaymentStart:
    """Step 1 of paying for a food order: checks it can be made, prices it, starts a card authorization."""
    business = _restaurant(session, host)
    check_open(session, business, data)
    priced = price_bag(session, business, data)
    if priced.problems:
        raise HTTPException(status.HTTP_409_CONFLICT, priced.problems[0])
    due = priced.total_cents - giftcards.preview(session, business.id, data.gift_code, priced.total_cents)
    return payments.start(session, business, due, str(data.email), f"{business.name} {data.kind} order", FOOD, food_match(data))


@router.post("/food-orders", status_code=status.HTTP_201_CREATED, response_model=PlacedOrder)
def order(data: FoodCheckout, session: SessionDep, host: HostQuery, background: BackgroundTasks, email: MaybeCustomerEmail = None) -> PlacedOrder:
    business = _restaurant(session, host)
    customer = _customer(session, business, email)
    try:
        total = price_bag(session, business, data).total_cents
        card = payments.verify(business, data.payment_intent_id, total - giftcards.preview(session, business.id, data.gift_code, total), FOOD, food_match(data))
        if card and session.scalar(select(FoodOrder.id).where(FoodOrder.business_id == business.id, FoodOrder.payment_ref == card.intent_id)) is not None:
            raise HTTPException(status.HTTP_409_CONFLICT, payments.ALREADY_USED)
        placed = place(session, business, data, customer.id if customer else None, card)
    except HTTPException as problem:
        if problem.detail != payments.ALREADY_USED:
            payments.release(business, data.payment_intent_id)  # no order, so no charge
        raise
    out = _for_customer(food_orders_out(session, [placed], business.timezone)[0])
    url = emails.store_url(session, business)
    background.add_task(emails.deliver, emails.food_received(business.name, url, out, placed.access_key))
    if team := emails.team_emails(session, business.id):
        background.add_task(emails.deliver, emails.new_food_order_alert(business.name, out, team))
    return PlacedOrder(order=out, access_key=placed.access_key)


@router.get("/food-orders/{order_id}", response_model=FoodOrderOut)
def follow(
    order_id: uuid.UUID, session: SessionDep, host: HostQuery, background: BackgroundTasks, key: Annotated[str, Query(max_length=60)]
) -> FoodOrderOut:
    """The order's live status (and its courier's), for whoever has its private link."""
    business = _restaurant(session, host)
    found = session.scalar(select(FoodOrder).where(FoodOrder.id == order_id, FoodOrder.business_id == business.id))
    if found is None or not secrets.compare_digest(found.access_key, key):
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Order not found")
    if sync_courier(session, business, found):
        send_status_emails(session, business, found, background)
    return _for_customer(food_orders_out(session, [found], business.timezone)[0])


def _for_customer(order: FoodOrderOut) -> FoodOrderOut:
    return order.model_copy(update={"courier_fee_cents": None})


class MyFoodOrder(BaseModel):
    order: FoodOrderOut
    access_key: str


@router.get("/food-orders", response_model=list[MyFoodOrder])
def my_orders(email: CustomerEmail, session: SessionDep, host: HostQuery) -> list[MyFoodOrder]:
    business = _restaurant(session, host)
    customer = _customer(session, business, email)
    if customer is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "There's no account for this email at this store yet")
    found = list(
        session.scalars(
            select(FoodOrder).where(FoodOrder.business_id == business.id, FoodOrder.customer_id == customer.id).order_by(FoodOrder.created_at.desc()).limit(30)
        )
    )
    return [
        MyFoodOrder(order=_for_customer(o), access_key=f.access_key)
        for o, f in zip(food_orders_out(session, found, business.timezone), found, strict=True)
    ]
