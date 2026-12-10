"""KIKI's numbers across every business (KIKI admin, and the daily growth snapshot).

Each business's rows are protected by row-level security, so this switches to each business in turn
(like the scheduled jobs do) rather than reading across businesses in one query."""

import uuid
from datetime import UTC, date, datetime, timedelta

from pydantic import BaseModel
from sqlalchemy import select
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.orm import Session

from app import billing
from app.api.reports import _sales
from app.db import use_tenant
from app.models import Business, BusinessModule, Domain, Membership, PlatformSnapshot, User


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


def overview(session: Session) -> AdminOverview:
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




def snapshot(session: Session, force: bool = False) -> int:
    """Saves today's totals (once a day, or again with force), so KIKI admin can chart growth over time.
    Returns 1 if it saved."""
    today = date.today()
    if not force and session.scalar(select(PlatformSnapshot.day).where(PlatformSnapshot.day == today)) is not None:
        return 0
    t = overview(session).totals
    session.rollback()
    values = {"businesses": t.businesses, "paying": t.paying, "trialing": t.trialing, "suspended": t.suspended,
              "mrr_cents": t.mrr_cents, "sales_30d_cents": t.sales_30d_cents, "by_plan": t.by_plan}
    session.execute(insert(PlatformSnapshot).values(day=today, **values).on_conflict_do_update(index_elements=["day"], set_=values))
    session.commit()
    return 1
