"""The KIKI platform admin, for KIKI's own team (settings.kiki_admins): every business on the
platform, its plan and sales, and pausing (suspending) one that breaks the rules or doesn't pay.

Each business's rows are protected by row-level security, so this switches to each business in turn
(like the scheduled jobs do) rather than reading across businesses in one query."""

import uuid
from datetime import UTC, datetime, timedelta
from typing import Annotated

from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException, status
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.orm import Session

from app import billing, emails
from app.api.reports import _sales
from app.auth import CurrentUser
from app.config import get_settings
from app.db import get_session, use_tenant
from app.models import Business, BusinessModule, Domain, Membership, User

router = APIRouter(prefix="/admin", tags=["platform admin"])
SessionDep = Annotated[Session, Depends(get_session)]


def require_admin(user: CurrentUser) -> User:
    if user.email.lower() not in get_settings().admin_emails():
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Not found")  # nobody else learns this exists
    return user


AdminUser = Annotated[User, Depends(require_admin)]


class AdminBusiness(BaseModel):
    id: uuid.UUID
    name: str
    slug: str
    address: str  # its main web address
    industry: str
    plan: str
    subscription_status: str  # none | trialing | active | past_due | canceled ...
    billing_interval: str | None
    monthly_cents: int  # what its KIKI plan brings in a month (yearly / 12); 0 unless paying
    design_choice: str
    design_status: str
    studio_access: bool
    status: str  # active | suspended
    suspended_reason: str | None
    suspended_at: datetime | None
    owner_email: str | None
    team: int
    modules: list[str]
    sales_30d_cents: int  # what its customers spent in the last 30 days
    sales_30d_count: int
    created_at: datetime


class Totals(BaseModel):
    businesses: int
    active: int
    suspended: int
    paying: int  # active or past due subscriptions
    trialing: int
    no_plan: int
    mrr_cents: int  # monthly recurring revenue from plans
    by_plan: dict[str, int]
    by_industry: dict[str, int]
    new_30d: int
    sales_30d_cents: int  # what customers spent across every store in the last 30 days


class AdminOverview(BaseModel):
    totals: Totals
    businesses: list[AdminBusiness]


class SuspendIn(BaseModel):
    reason: str = Field(min_length=3, max_length=500)
    notify: bool = True  # email the owners


def _monthly(b: Business) -> int:
    plan = billing.PLANS.get(b.plan)
    if plan is None or b.subscription_status not in ("active", "past_due"):
        return 0
    return round(plan.yearly_cents / 12) if b.billing_interval == "year" else plan.monthly_cents


def _row(session: Session, business_id: uuid.UUID, since: datetime, now: datetime) -> AdminBusiness | None:
    session.rollback()
    use_tenant(session, business_id=business_id)
    b = session.get(Business, business_id)
    if b is None:
        return None
    session.refresh(b)
    roles = session.execute(select(User.email, Membership.role).join(User, User.id == Membership.user_id)
                            .where(Membership.business_id == business_id).order_by(User.email)).all()
    domains = session.scalars(select(Domain).where(Domain.business_id == business_id)).all()
    primary = next((d.hostname for d in domains if d.is_primary), None) or next((d.hostname for d in domains if d.kind == "subdomain"), "")
    sales = _sales(session, business_id, since, now)
    return AdminBusiness(
        id=b.id, name=b.name, slug=b.slug, address=primary, industry=b.industry, plan=b.plan,
        subscription_status=b.subscription_status, billing_interval=b.billing_interval, monthly_cents=_monthly(b),
        design_choice=b.design_choice, design_status=b.design_status, studio_access=b.studio_access,
        status=b.status, suspended_reason=b.suspended_reason, suspended_at=b.suspended_at,
        owner_email=next((e for e, r in roles if r == "owner"), None), team=len(roles),
        modules=sorted(session.scalars(select(BusinessModule.module).where(BusinessModule.business_id == business_id, BusinessModule.enabled))),
        sales_30d_cents=sum(c for _, _, c, _ in sales), sales_30d_count=len(sales), created_at=b.created_at,
    )


@router.get("/businesses", response_model=AdminOverview)
def businesses(_: AdminUser, session: SessionDep) -> AdminOverview:
    """Every business on KIKI, newest first, with platform totals."""
    now = datetime.now(UTC)
    since = now - timedelta(days=30)
    # Every business has its free address, and addresses are public, so this lists them all.
    ids = list(session.scalars(select(Domain.business_id).where(Domain.kind == "subdomain").distinct()))
    rows = [r for r in (_row(session, i, since, now) for i in ids) if r is not None]
    rows.sort(key=lambda r: r.created_at, reverse=True)
    by_plan: dict[str, int] = {}
    by_industry: dict[str, int] = {}
    for r in rows:
        if r.subscription_status in billing.ACTIVE:
            by_plan[r.plan] = by_plan.get(r.plan, 0) + 1
        by_industry[r.industry] = by_industry.get(r.industry, 0) + 1
    totals = Totals(
        businesses=len(rows),
        active=sum(r.status == "active" for r in rows),
        suspended=sum(r.status == "suspended" for r in rows),
        paying=sum(r.subscription_status in ("active", "past_due") for r in rows),
        trialing=sum(r.subscription_status == "trialing" for r in rows),
        no_plan=sum(r.subscription_status not in billing.ACTIVE for r in rows),
        mrr_cents=sum(r.monthly_cents for r in rows),
        by_plan=by_plan, by_industry=by_industry,
        new_30d=sum(r.created_at >= since for r in rows),
        sales_30d_cents=sum(r.sales_30d_cents for r in rows),
    )
    return AdminOverview(totals=totals, businesses=rows)


def _owners(session: Session, business_id: uuid.UUID) -> list[str]:
    return list(session.scalars(select(User.email).join(Membership, Membership.user_id == User.id)
                                .where(Membership.business_id == business_id, Membership.role == "owner")))


def _business(session: Session, business_id: uuid.UUID) -> Business:
    use_tenant(session, business_id=business_id)
    b = session.get(Business, business_id)
    if b is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Business not found")
    return b


@router.post("/businesses/{business_id}/suspend", response_model=AdminBusiness)
def suspend(business_id: uuid.UUID, data: SuspendIn, _: AdminUser, session: SessionDep, background: BackgroundTasks) -> AdminBusiness:
    """Takes the store offline (its pages, checkout and scheduled emails stop). The owners can still
    sign in to their dashboard, and nothing is deleted."""
    b = _business(session, business_id)
    if b.status == "suspended":
        raise HTTPException(status.HTTP_409_CONFLICT, "It's already suspended")
    b.status, b.suspended_reason, b.suspended_at = "suspended", data.reason.strip(), datetime.now(UTC)
    name, owners = b.name, _owners(session, business_id)
    session.commit()
    if data.notify:
        background.add_task(emails.deliver, emails.business_suspended(name, owners, data.reason.strip()))
    now = datetime.now(UTC)
    return _row(session, business_id, now - timedelta(days=30), now)  # type: ignore[return-value]


@router.post("/businesses/{business_id}/restore", response_model=AdminBusiness)
def restore(business_id: uuid.UUID, _: AdminUser, session: SessionDep, background: BackgroundTasks) -> AdminBusiness:
    """Puts a suspended store back online."""
    b = _business(session, business_id)
    if b.status == "active":
        raise HTTPException(status.HTTP_409_CONFLICT, "It isn't suspended")
    b.status, b.suspended_reason, b.suspended_at = "active", None, None
    name, owners = b.name, _owners(session, business_id)
    session.commit()
    background.add_task(emails.deliver, emails.business_restored(name, owners))
    now = datetime.now(UTC)
    return _row(session, business_id, now - timedelta(days=30), now)  # type: ignore[return-value]
