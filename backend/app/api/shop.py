"""What shoppers use: customer accounts, products, cart and checkout.

The store is always the address the shopper is on (`host`). A customer account exists
only at that store.
"""

import uuid
from typing import Annotated

from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException, Query, status
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.auth import CustomerEmail, MaybeCustomerEmail
from app import emails
from app.config import get_settings
from app.db import get_session
from app.hosts import business_for_host, require_module
from app.models import Customer, Order, Product
from app.orders import order_out, place_order
from app.pricing import public_product, quote, running_sales, variants_by_product
from app.schemas import CartIn, CheckoutIn, CustomerOut, CustomerSignup, OrderOut, PublicProduct, Quote

router = APIRouter(prefix="/shop", tags=["customers"])
SessionDep = Annotated[Session, Depends(get_session)]
HostQuery = Annotated[str, Query(max_length=253, description="The store's address the customer is on")]


@router.post("/account", status_code=status.HTTP_201_CREATED, response_model=CustomerOut)
def create_account(data: CustomerSignup, email: CustomerEmail, session: SessionDep, host: HostQuery) -> Customer:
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
            .where(Product.business_id == business.id, Product.status == "active")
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
        select(Product).where(Product.id == product_id, Product.business_id == business.id, Product.status == "active")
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
    return quote(session, business.id, data.items, data.code)


@router.post("/checkout", status_code=status.HTTP_201_CREATED, response_model=OrderOut)
def checkout(
    data: CheckoutIn, session: SessionDep, host: HostQuery, background: BackgroundTasks, email: MaybeCustomerEmail = None
) -> OrderOut:
    """Places the order. Guests can check out; signed-in customers see it in their account.
    The customer gets a confirmation email and the owners and admins a new-order alert."""
    business, _ = business_for_host(session, host)
    require_module(session, business, "products")
    customer = _customer(session, business.id, email)
    order = order_out(session, [place_order(session, business.id, data, customer.id if customer else None)])[0]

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
