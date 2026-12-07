"""The numbers on a business's dashboard home."""

import uuid
from datetime import date, datetime, timedelta
from typing import Annotated
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

from fastapi import APIRouter, Depends, HTTPException, Query, status
from pydantic import BaseModel
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.auth import CurrentUser, require_member
from app.db import get_session
from app.models import Customer, Order, Product, ProductVariant

router = APIRouter(prefix="/businesses/{business_id}/stats", tags=["dashboard"])

LOW_STOCK = 5
DAYS = 7


class DaySales(BaseModel):
    date: date
    sales_cents: int
    orders: int


class LowStockItem(BaseModel):
    product_id: uuid.UUID
    name: str
    variant_label: str | None
    stock: int


class NewCustomer(BaseModel):
    name: str
    email: str
    joined_at: datetime


class Stats(BaseModel):
    today_sales_cents: int
    today_orders: int
    to_fulfil: int
    customers: int
    new_customers_week: int
    last_7_days: list[DaySales]
    low_stock: list[LowStockItem]
    newest_customers: list[NewCustomer]


@router.get("", response_model=Stats)
def stats(
    business_id: uuid.UUID,
    user: CurrentUser,
    session: Annotated[Session, Depends(get_session)],
    tz: Annotated[str, Query(max_length=64, description="The viewer's time zone, e.g. America/Chicago")] = "UTC",
) -> Stats:
    """Today's and this week's sales (in the viewer's time zone; cancelled orders don't count),
    orders waiting to ship, products running low, and newest customers."""
    require_member(session, user, business_id)
    try:
        zone = ZoneInfo(tz)
    except (ZoneInfoNotFoundError, ValueError):
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, "Unknown time zone") from None

    today = datetime.now(zone).date()
    first_day = today - timedelta(days=DAYS - 1)
    since = datetime.combine(first_day, datetime.min.time(), tzinfo=zone)
    local_day = func.date(func.timezone(tz, Order.created_at))
    per_day = {
        row.day: row
        for row in session.execute(
            select(local_day.label("day"), func.sum(Order.total_cents).label("cents"), func.count().label("orders"))
            .where(Order.business_id == business_id, Order.status.not_in(["cancelled", "pending"]), Order.created_at >= since)
            .group_by("day")
        )
    }
    days = [
        DaySales(
            date=d,
            sales_cents=int(per_day[d].cents) if d in per_day else 0,
            orders=per_day[d].orders if d in per_day else 0,
        )
        for d in (first_day + timedelta(days=i) for i in range(DAYS))
    ]

    to_fulfil = session.scalar(
        select(func.count()).where(Order.business_id == business_id, Order.status == "paid")
    ) or 0

    low: list[LowStockItem] = []
    active = (Product.business_id == business_id) & (Product.status == "active")
    for p in session.scalars(select(Product).where(active, Product.stock.is_not(None), Product.stock <= LOW_STOCK)):
        if not p.options:
            low.append(LowStockItem(product_id=p.id, name=p.name, variant_label=None, stock=p.stock or 0))
    for v, name in session.execute(
        select(ProductVariant, Product.name)
        .join(Product, Product.id == ProductVariant.product_id)
        .where(active, ProductVariant.stock.is_not(None), ProductVariant.stock <= LOW_STOCK)
    ):
        low.append(LowStockItem(product_id=v.product_id, name=name, variant_label=v.label, stock=v.stock or 0))
    low.sort(key=lambda item: (item.stock, item.name))

    customers = session.scalar(select(func.count()).where(Customer.business_id == business_id)) or 0
    new_week = session.scalar(
        select(func.count()).where(Customer.business_id == business_id, Customer.created_at >= since)
    ) or 0
    newest = session.scalars(
        select(Customer).where(Customer.business_id == business_id).order_by(Customer.created_at.desc()).limit(5)
    )

    return Stats(
        today_sales_cents=days[-1].sales_cents,
        today_orders=days[-1].orders,
        to_fulfil=to_fulfil,
        customers=customers,
        new_customers_week=new_week,
        last_7_days=days,
        low_stock=low[:10],
        newest_customers=[NewCustomer(name=c.display_name, email=c.email, joined_at=c.created_at) for c in newest],
    )
