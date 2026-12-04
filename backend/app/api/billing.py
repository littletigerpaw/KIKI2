"""A business's KIKI plan: choosing it, paying for it, managing it (Stripe Billing)."""

import uuid
from datetime import datetime
from typing import Annotated, Literal

import stripe
from fastapi import APIRouter, Depends, HTTPException, Request, status
from pydantic import BaseModel
from sqlalchemy import select
from sqlalchemy.orm import Session

from app import billing, memberships, stripe_pay
from app.auth import CurrentUser, require_member
from app.config import get_settings
from app.db import get_session, use_tenant
from app.models import Business, Member, User

router = APIRouter(tags=["billing"])
SessionDep = Annotated[Session, Depends(get_session)]


class PlanOut(BaseModel):
    key: str
    name: str
    tagline: str
    monthly_cents: int
    yearly_cents: int
    fee_percent: float
    features: list[str]


class DesignOut(BaseModel):
    key: str
    name: str
    price_cents: int
    description: str


class Catalog(BaseModel):
    plans: list[PlanOut]
    designs: list[DesignOut]
    trial_days: int


class BillingOut(BaseModel):
    available: bool  # Stripe is configured on this server
    plan: str
    status: str  # none | trialing | active | past_due | canceled ...
    interval: str | None
    renews_at: datetime | None
    trial_ends_at: datetime | None
    cancel_at_period_end: bool
    trial_available: bool
    design_choice: str
    design_status: str
    fee_percent: float
    can_manage: bool  # owners only


class CheckoutIn(BaseModel):
    plan: Literal["starter", "growth", "pro", "premium"]
    interval: Literal["month", "year"] = "month"
    design: Literal["studio", "quick", "custom"] = "studio"


class Link(BaseModel):
    url: str


@router.get("/billing/plans", response_model=Catalog)
def catalog() -> Catalog:
    """KIKI's plans and design packages (public: also used on the pricing page)."""
    return Catalog(
        plans=[PlanOut(**{k: getattr(p, k) for k in PlanOut.model_fields}) for p in billing.PLANS.values()],
        designs=[DesignOut(**{k: getattr(d, k) for k in DesignOut.model_fields}) for d in billing.DESIGNS.values()],
        trial_days=get_settings().trial_days,
    )


def _business(session: Session, user: User, business_id: uuid.UUID, role: str) -> tuple[Business, str]:
    membership = require_member(session, user, business_id, minimum_role=role)
    business = session.get(Business, business_id)
    if business is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Business not found")
    return business, membership.role


def _back(business: Business) -> str:
    return f"{get_settings().dashboard_url}/dashboard/{business.id}/billing"


def _out(business: Business, role: str) -> BillingOut:
    return BillingOut(
        available=stripe_pay.enabled(), plan=business.plan, status=business.subscription_status, interval=business.billing_interval,
        renews_at=business.renews_at, trial_ends_at=business.trial_ends_at, cancel_at_period_end=business.cancel_at_period_end,
        trial_available=not business.had_trial and get_settings().trial_days > 0, design_choice=business.design_choice,
        design_status=business.design_status, fee_percent=billing.fee_percent(business), can_manage=role == "owner",
    )


@router.get("/businesses/{business_id}/billing", response_model=BillingOut)
def get_billing(business_id: uuid.UUID, user: CurrentUser, session: SessionDep, checkout: str | None = None) -> BillingOut:
    """The business's plan. `checkout` = the Stripe Checkout session it just came back from."""
    business, role = _business(session, user, business_id, "admin")
    if stripe_pay.enabled():
        try:
            if checkout and checkout.startswith("cs_"):
                billing.finish_checkout(business, checkout)
            else:
                billing.sync(business)
        except stripe_pay.PaymentError as e:
            raise HTTPException(status.HTTP_502_BAD_GATEWAY, str(e)) from None
        session.commit()
    return _out(business, role)


@router.post("/businesses/{business_id}/billing/checkout", response_model=Link)
def start_checkout(business_id: uuid.UUID, data: CheckoutIn, user: CurrentUser, session: SessionDep) -> Link:
    """Opens Stripe Checkout to start a plan (and pay for a design package). Owners only.
    A business that already has a plan can only buy a design package here; plan changes are in the portal."""
    business, _ = _business(session, user, business_id, "owner")
    if not stripe_pay.enabled():
        raise HTTPException(status.HTTP_409_CONFLICT, "Billing isn't configured on this server yet")
    if business.subscription_status in billing.ACTIVE:
        if billing.design_cost(business.plan, data.design) == 0:
            raise HTTPException(status.HTTP_409_CONFLICT, "You already have a plan. Use Manage billing to change it.")
        if business.design_status != "none":
            raise HTTPException(status.HTTP_409_CONFLICT, "Your design package is already paid for")
        data = CheckoutIn(plan=business.plan, interval=business.billing_interval or "month", design=data.design)  # type: ignore[arg-type]
    try:
        url = billing.checkout_url(business, user.email, data.plan, data.interval, data.design, _back(business))
    except stripe_pay.PaymentError as e:
        raise HTTPException(status.HTTP_502_BAD_GATEWAY, str(e)) from None
    session.commit()  # keeps the new Stripe customer id
    return Link(url=url)


@router.post("/businesses/{business_id}/billing/portal", response_model=Link)
def open_portal(business_id: uuid.UUID, user: CurrentUser, session: SessionDep) -> Link:
    """Stripe's billing portal: switch plans, update the card, invoices, cancel. Owners only."""
    business, _ = _business(session, user, business_id, "owner")
    if not business.billing_customer_id:
        raise HTTPException(status.HTTP_409_CONFLICT, "Choose a plan first")
    try:
        return Link(url=billing.portal_url(business, _back(business)))
    except stripe_pay.PaymentError as e:
        raise HTTPException(status.HTTP_502_BAD_GATEWAY, str(e)) from None


@router.post("/stripe/webhook", status_code=status.HTTP_204_NO_CONTENT, include_in_schema=False)
async def webhook(request: Request, session: SessionDep) -> None:
    """Stripe tells KIKI when a subscription changes (renewed, failed payment, cancelled...)."""
    secret = get_settings().stripe_webhook_secret
    if not secret:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Not found")
    try:
        event = stripe.Webhook.construct_event(await request.body(), request.headers.get("stripe-signature", ""), secret)
    except (ValueError, stripe.SignatureVerificationError):
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "Bad signature") from None
    obj = event["data"]["object"]
    meta = obj.get("metadata") or {}
    business_id = meta.get("kiki_business")
    if not business_id:
        return
    use_tenant(session, business_id=uuid.UUID(business_id))
    business = session.get(Business, uuid.UUID(business_id))
    if business is None:
        return
    if event.get("account"):  # from a business's own account: its members' subscriptions
        member_id = meta.get("kiki_member")
        if member_id and event["account"] == business.stripe_account_id and event["type"].startswith("customer.subscription."):
            member = session.scalar(select(Member).where(Member.id == uuid.UUID(member_id), Member.business_id == business.id))
            if member is not None:
                memberships.apply(member, obj)
                session.commit()
        return
    if event["type"].startswith("customer.subscription."):
        billing.apply(business, obj)
    elif event["type"] == "checkout.session.completed":
        billing.finish_checkout(business, obj["id"])
    session.commit()
