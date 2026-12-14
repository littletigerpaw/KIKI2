"""Sales tax settings and the tax report (what was collected, for filing)."""

import uuid
from datetime import date, datetime, time, timedelta
from decimal import Decimal
from typing import Annotated, Literal
from zoneinfo import ZoneInfo

from fastapi import APIRouter, Depends, HTTPException, Query, status
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.auth import CurrentUser, require_books, require_member
from app.db import get_session
from app.models import Business, FoodOrder, Order, Rental, TicketOrder

router = APIRouter(prefix="/businesses/{business_id}", tags=["sales tax"])
SessionDep = Annotated[Session, Depends(get_session)]
Area = Literal["products", "food", "rentals", "tickets"]


class TaxSettings(BaseModel):
    rate: Decimal = Field(ge=0, le=20, decimal_places=4, description="Percent, e.g. 8.25 (0 = no sales tax)")
    label: str = Field(default="Sales tax", min_length=1, max_length=40)
    areas: list[Area] = Field(default=["products", "food"], max_length=4)


class AreaTotal(BaseModel):
    area: str  # online | in_store | food | rentals | tickets
    sales_cents: int  # what customers paid (tax included), after refunds
    tax_cents: int  # sales tax collected, after refunds


class TaxReport(BaseModel):
    start: date
    end: date
    label: str
    rate: Decimal
    areas: list[AreaTotal]
    total_tax_cents: int


def _business(session: Session, business_id: uuid.UUID) -> Business:
    business = session.get(Business, business_id)
    if business is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Business not found")
    return business


@router.get("/tax-settings", response_model=TaxSettings)
def get_tax(business_id: uuid.UUID, user: CurrentUser, session: SessionDep) -> TaxSettings:
    require_member(session, user, business_id)
    b = _business(session, business_id)
    return TaxSettings(rate=b.tax_rate, label=b.tax_label, areas=b.tax_on)


@router.put("/tax-settings", response_model=TaxSettings)
def put_tax(business_id: uuid.UUID, data: TaxSettings, user: CurrentUser, session: SessionDep) -> TaxSettings:
    """The rate and what it applies to. New sales use it; past ones keep the tax they charged."""
    require_member(session, user, business_id, minimum_role="admin")
    b = _business(session, business_id)
    b.tax_rate, b.tax_label, b.tax_on = data.rate, data.label.strip(), sorted(set(data.areas))
    session.commit()
    return TaxSettings(rate=b.tax_rate, label=b.tax_label, areas=b.tax_on)


@router.get("/tax-report", response_model=TaxReport)
def tax_report(business_id: uuid.UUID, user: CurrentUser, session: SessionDep,
               start: Annotated[date | None, Query()] = None, end: Annotated[date | None, Query()] = None) -> TaxReport:
    """Sales tax collected between two dates (inclusive, in the business's time zone), by where it
    was sold, with refunds taken off. Defaults to this month so far. Owners, admins and bookkeepers."""
    require_books(session, user, business_id)
    b = _business(session, business_id)
    zone = ZoneInfo(b.timezone)
    today = datetime.now(zone).date()
    start = start or today.replace(day=1)
    end = end or today
    if end < start or (end - start).days > 400:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, "Choose up to about a year, ending after it starts")
    since, until = datetime.combine(start, time(0), tzinfo=zone), datetime.combine(end + timedelta(days=1), time(0), tzinfo=zone)
    totals: dict[str, list[int]] = {a: [0, 0] for a in ("online", "in_store", "food", "rentals", "tickets")}

    for o in session.scalars(select(Order).where(Order.business_id == business_id, Order.status != "pending", Order.created_at >= since, Order.created_at < until)):
        kept = (o.total_cents - o.refunded_cents) / o.total_cents if o.total_cents else 0  # refunds give back their share of the tax
        t = totals["in_store" if o.source == "pos" else "online"]
        t[0] += o.total_cents - o.refunded_cents
        t[1] += round(o.tax_cents * kept)
    for f in session.scalars(select(FoodOrder).where(FoodOrder.business_id == business_id, FoodOrder.status != "cancelled", FoodOrder.created_at >= since, FoodOrder.created_at < until)):
        totals["food"][0] += f.total_cents
        totals["food"][1] += f.tax_cents
    for r in session.scalars(select(Rental).where(Rental.business_id == business_id, Rental.status != "cancelled", Rental.created_at >= since, Rental.created_at < until)):
        totals["rentals"][0] += r.total_cents
        totals["rentals"][1] += r.tax_cents
    for t_ in session.scalars(select(TicketOrder).where(TicketOrder.business_id == business_id, TicketOrder.status == "confirmed", TicketOrder.created_at >= since, TicketOrder.created_at < until)):
        totals["tickets"][0] += t_.total_cents
        totals["tickets"][1] += t_.tax_cents
    areas = [AreaTotal(area=a, sales_cents=v[0], tax_cents=v[1]) for a, v in totals.items() if v[0] or v[1]]
    return TaxReport(start=start, end=end, label=b.tax_label, rate=b.tax_rate, areas=areas, total_tax_cents=sum(a.tax_cents for a in areas))
