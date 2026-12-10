"""What shoppers use: customer accounts, products, cart and checkout.

The store is always the address the shopper is on (`host`). A customer account exists
only at that store.
"""

import uuid
from typing import Annotated, Literal

from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException, Query, status
from pydantic import BaseModel, EmailStr, Field
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.auth import CustomerEmail, MaybeCustomerEmail
from app import carts, emails, giftcards, payments, pricing, privacy, stock_alerts
from app.api import newsletters
from app.config import get_settings
from app.db import get_session
from app.hosts import business_for_host, require_module
from app.models import CheckoutCart, Customer, Order, Product, ProductVariant, StockAlert
from app.orders import SHOP, order_out, place_order, shop_match, shop_quote
from app.pricing import public_product, quote, running_sales, variants_by_product
from app.schemas import CartIn, CartLine, CheckoutIn, CustomerOut, CustomerSignup, OrderOut, PublicProduct, Quote

router = APIRouter(prefix="/shop", tags=["customers"])
SessionDep = Annotated[Session, Depends(get_session)]
HostQuery = Annotated[str, Query(max_length=253, description="The store's address the customer is on")]


@router.post("/account", status_code=status.HTTP_201_CREATED, response_model=CustomerOut)
def create_account(data: CustomerSignup, email: CustomerEmail, session: SessionDep, host: HostQuery, background: BackgroundTasks) -> Customer:
    """Creates the signed-in customer's account at this store."""
    business, _ = business_for_host(session, host)
    customer = Customer(business_id=business.id, email=email, display_name=data.display_name.strip())
    session.add(customer)
    try:
        session.commit()
    except IntegrityError:
        session.rollback()
        raise HTTPException(status.HTTP_409_CONFLICT, "You already have an account at this store. Please sign in.") from None
    session.refresh(customer)
    if data.news_ok:
        newsletters.subscribe(session, business, email, customer.display_name, "account", background)
    return customer


@router.get("/account", response_model=CustomerOut)
def get_account(email: CustomerEmail, session: SessionDep, host: HostQuery) -> Customer:
    """The signed-in customer's account at this store (404 if they haven't created one here)."""
    business, _ = business_for_host(session, host)
    customer = session.scalar(select(Customer).where(Customer.business_id == business.id, Customer.email == email))
    if customer is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "There's no account for this email at this store yet")
    return customer


def _customer(session: Session, business_id: uuid.UUID, email: str | None) -> Customer | None:
    if email is None:
        return None
    return session.scalar(select(Customer).where(Customer.business_id == business_id, Customer.email == email))


@router.get("/products", response_model=list[PublicProduct])
def list_products(session: SessionDep, host: HostQuery) -> list[PublicProduct]:
    """Everything the store sells (not drafts), with sale prices."""
    business, _ = business_for_host(session, host)
    require_module(session, business, "products")
    sales = running_sales(session, business.id)
    products = list(
        session.scalars(
            select(Product)
            .where(Product.business_id == business.id, Product.status == "active", Product.sell_online)
            .order_by(Product.created_at.desc())
        )
    )
    variants = variants_by_product(session, [p.id for p in products])
    return [public_product(p, variants[p.id], sales) for p in products]


@router.get("/products/{product_id}", response_model=PublicProduct)
def get_product(product_id: uuid.UUID, session: SessionDep, host: HostQuery) -> PublicProduct:
    business, _ = business_for_host(session, host)
    require_module(session, business, "products")
    product = session.scalar(
        select(Product).where(Product.id == product_id, Product.business_id == business.id, Product.status == "active", Product.sell_online)
    )
    if product is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Product not found")
    variants = variants_by_product(session, [product.id])[product.id]
    return public_product(product, variants, running_sales(session, business.id))


@router.post("/quote", response_model=Quote)
def price_cart(data: CartIn, session: SessionDep, host: HostQuery) -> Quote:
    """Prices a cart (for the cart and checkout pages). Nothing is saved."""
    business, _ = business_for_host(session, host)
    require_module(session, business, "products")
    return shop_quote(session, business, data, strict=False)


@router.post("/checkout/pay", response_model=payments.PaymentStart)
def start_payment(data: CheckoutIn, session: SessionDep, host: HostQuery) -> payments.PaymentStart:
    """Step 1 of a card checkout: prices the cart and starts a card authorization on the store's
    own Stripe account. Nothing is charged until the order is placed with the items secured."""
    business, _ = business_for_host(session, host)
    require_module(session, business, "products")
    priced = shop_quote(session, business, data)
    if priced.problems:
        raise HTTPException(status.HTTP_409_CONFLICT, priced.problems[0])
    if data.code and priced.code_error:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, priced.code_error)
    _save_cart(session, business, data, str(data.email), data.name)
    count = sum(line.quantity for line in priced.lines)
    due = priced.total_cents - giftcards.preview(session, business.id, data.gift_code, priced.total_cents)
    return payments.start(session, business, due, str(data.email), f"{business.name} order · {count} {'item' if count == 1 else 'items'}", SHOP, shop_match(data))


@router.post("/checkout", status_code=status.HTTP_201_CREATED, response_model=OrderOut)
def checkout(
    data: CheckoutIn, session: SessionDep, host: HostQuery, background: BackgroundTasks, email: MaybeCustomerEmail = None
) -> OrderOut:
    """Places the order. Guests can check out; signed-in customers see it in their account.
    The customer gets a confirmation email and the owners and admins a new-order alert."""
    business, _ = business_for_host(session, host)
    require_module(session, business, "products")
    customer = _customer(session, business.id, email)
    try:
        total = shop_quote(session, business, data).total_cents
        card = payments.verify(business, data.payment_intent_id, total - giftcards.preview(session, business.id, data.gift_code, total), SHOP, shop_match(data))
        if card and session.scalar(select(Order.id).where(Order.business_id == business.id, Order.payment_ref == card.intent_id)) is not None:
            raise HTTPException(status.HTTP_409_CONFLICT, payments.ALREADY_USED)
        placed = place_order(session, business.id, data, customer.id if customer else None, card)
    except HTTPException as problem:
        if problem.detail != payments.ALREADY_USED:
            payments.release(business, data.payment_intent_id)  # no order, so no charge
        raise
    carts.ordered(session, business.id, placed)
    order = order_out(session, [placed])[0]

    url = emails.store_url(session, business)
    dashboard = f"{get_settings().dashboard_url}/dashboard/{business.id}/orders"
    background.add_task(emails.deliver, emails.order_confirmation(business.name, url, order))
    if team := emails.team_emails(session, business.id):
        background.add_task(emails.deliver, emails.new_order_alert(business.name, dashboard, order, team))
    return order


@router.get("/orders", response_model=list[OrderOut])
def my_orders(email: CustomerEmail, session: SessionDep, host: HostQuery) -> list[OrderOut]:
    """The signed-in customer's orders at this store, newest first."""
    business, _ = business_for_host(session, host)
    customer = _customer(session, business.id, email)
    if customer is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "There's no account for this email at this store yet")
    orders = list(
        session.scalars(
            select(Order).where(Order.business_id == business.id, Order.customer_id == customer.id).order_by(Order.number.desc())
        )
    )
    return order_out(session, orders)


class CodeCheck(BaseModel):
    code: str = Field(min_length=1, max_length=40)
    kind: Literal["products", "bookings", "tickets", "rentals"]


class CodeOut(BaseModel):
    code: str
    name: str
    percent_off: int


@router.post("/discount-codes/check", response_model=CodeOut)
def check_code(data: CodeCheck, session: SessionDep, host: HostQuery) -> CodeOut:
    """Is this discount code good for bookings / tickets / rentals here? (422 with the reason if not.)"""
    business, _ = business_for_host(session, host)
    sale = pricing.find_code(session, business.id, data.code, data.kind)
    assert sale is not None and sale.code
    return CodeOut(code=sale.code, name=sale.name, percent_off=sale.percent_off)



# ---------- Abandoned carts ----------

class CartStarted(CartIn):
    email: EmailStr
    name: str | None = Field(default=None, max_length=120)


def _save_cart(session: Session, business, data: CartIn, email: str, name: str | None) -> None:  # noqa: ANN001
    try:
        priced = shop_quote(session, business, data, strict=False)
    except HTTPException:
        return
    if not priced.lines:
        return
    items = [{"product_id": str(l.product_id), "variant_id": str(l.variant_id) if l.variant_id else None, "quantity": l.quantity, "name": l.name,
              "variant_label": l.variant_label, "line_total_cents": l.line_total_cents} for l in priced.lines]
    carts.save(session, business, email, name, items, data.code, priced.total_cents)


@router.post("/checkout/started", status_code=status.HTTP_204_NO_CONTENT)
def checkout_started(data: CartStarted, session: SessionDep, host: HostQuery) -> None:
    """The shopper typed their email at checkout: keep their cart (for one reminder if they leave)."""
    business, _ = business_for_host(session, host)
    require_module(session, business, "products")
    _save_cart(session, business, data, str(data.email), data.name)


class SavedCart(BaseModel):
    items: list[CartLine]
    code: str | None


@router.get("/carts/{token}", response_model=SavedCart)
def saved_cart(token: str, session: SessionDep, host: HostQuery) -> SavedCart:
    """The cart from a reminder's link, to put it back."""
    business, _ = business_for_host(session, host)
    cart = session.scalar(select(CheckoutCart).where(CheckoutCart.business_id == business.id, CheckoutCart.token == token))
    if cart is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "This cart link isn't valid anymore")
    return SavedCart(items=[CartLine(product_id=i["product_id"], variant_id=i.get("variant_id"), quantity=i["quantity"]) for i in cart.items], code=cart.code)


@router.post("/carts/{token}/stop", status_code=status.HTTP_204_NO_CONTENT)
def stop_cart_reminders(token: str, session: SessionDep, host: HostQuery) -> None:
    """'Stop cart reminders' from the email: no more, for this shopper at this store."""
    business, _ = business_for_host(session, host)
    cart = session.scalar(select(CheckoutCart).where(CheckoutCart.business_id == business.id, CheckoutCart.token == token))
    if cart is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "This link isn't valid anymore")
    for c in session.scalars(select(CheckoutCart).where(CheckoutCart.business_id == business.id, CheckoutCart.email == cart.email)):
        c.opted_out = True
    session.commit()



# ---------- Back in stock ----------

class NotifyIn(BaseModel):
    email: EmailStr
    variant_id: uuid.UUID | None = None


@router.post("/products/{product_id}/notify", status_code=status.HTTP_202_ACCEPTED)
def notify_me(product_id: uuid.UUID, data: NotifyIn, session: SessionDep, host: HostQuery) -> dict:
    """'Email me when it's back' on a sold-out product (or size/color)."""
    business, _ = business_for_host(session, host)
    require_module(session, business, "products")
    product = session.scalar(select(Product).where(Product.id == product_id, Product.business_id == business.id, Product.status == "active"))
    variant = session.scalar(select(ProductVariant).where(ProductVariant.id == data.variant_id, ProductVariant.product_id == product_id)) if data.variant_id else None
    if product is None or (data.variant_id and variant is None):
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Product not found")
    if stock_alerts.available(product, variant):
        raise HTTPException(status.HTTP_409_CONFLICT, "Good news: it's in stock now")
    email = str(data.email).lower()
    already = session.scalar(select(StockAlert.id).where(StockAlert.business_id == business.id, StockAlert.product_id == product_id,
                                                         StockAlert.variant_id == data.variant_id if data.variant_id else StockAlert.variant_id.is_(None),
                                                         StockAlert.email == email, StockAlert.notified_at.is_(None)))
    if already is None:
        session.add(StockAlert(business_id=business.id, product_id=product_id, variant_id=data.variant_id, email=email))
        session.commit()
    return {"ok": True}



@router.post("/account/delete", status_code=status.HTTP_204_NO_CONTENT)
def delete_my_account(email: CustomerEmail, session: SessionDep, host: HostQuery) -> None:
    """The customer deletes their account and personal data at this store."""
    business, _ = business_for_host(session, host)
    privacy.erase(session, business.id, email)
