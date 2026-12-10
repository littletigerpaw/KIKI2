"""A business's KIKI plan: choosing it, paying for it, managing it (Stripe Billing)."""

import uuid
from datetime import UTC, datetime
from typing import Annotated, Literal

import stripe
from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException, Request, status
from pydantic import BaseModel
from sqlalchemy import select
from sqlalchemy.orm import Session

from app import billing, design_orders, emails, memberships, stripe_pay
from app.auth import CurrentUser, require_member
from app.config import get_settings
from app.db import get_session, use_tenant
from app.models import Business, Member, StripeAccount, User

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
    studio_access: bool  # can use KIKI Studio (paid once, with a KIKI design, or on Premium)
    studio_live: bool  # Studio has launched (until then its fee isn't charged)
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
        design_status=business.design_status, studio_access=billing.has_studio(business), studio_live=get_settings().studio_live, fee_percent=billing.fee_percent(business), can_manage=role == "owner",
    )


@router.get("/businesses/{business_id}/billing", response_model=BillingOut)
def get_billing(business_id: uuid.UUID, user: CurrentUser, session: SessionDep, checkout: str | None = None) -> BillingOut:
    """The business's plan. `checkout` = the Stripe Checkout session it just came back from."""
    business, role = _business(session, user, business_id, "admin")
    if stripe_pay.enabled():
        try:
            if checkout and checkout.startswith("cs_"):
                billing.finish_checkout(business, checkout)
                design_orders.ensure_order(session, business)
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
        if billing.design_cost(business.plan, data.design, business) == 0:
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
async def webhook(request: Request, session: SessionDep, background: BackgroundTasks) -> None:
    """Stripe's notifications. From KIKI's own account: KIKI plan subscriptions. From businesses'
    accounts (Connect): their members' subscriptions, and customers disputing a charge."""
    settings = get_settings()
    secrets_ = [x for x in (settings.stripe_webhook_secret, settings.stripe_connect_webhook_secret) if x]
    if not secrets_:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Not found")
    body, signature = await request.body(), request.headers.get("stripe-signature", "")
    event = None
    for secret in secrets_:
        try:
            event = stripe.Webhook.construct_event(body, signature, secret)
            break
        except (ValueError, stripe.SignatureVerificationError):
            continue
    if event is None:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "Bad signature")
    obj = event["data"]["object"]
    meta = obj.get("metadata") or {}
    if event.get("account"):
        _connected(session, event, obj, meta, background)
        return
    business_id = meta.get("kiki_business")
    if not business_id:
        return
    use_tenant(session, business_id=uuid.UUID(business_id))
    business = session.get(Business, uuid.UUID(business_id))
    if business is None:
        return
    if event["type"].startswith("customer.subscription."):
        billing.apply(business, obj)
    elif event["type"] == "checkout.session.completed":
        billing.finish_checkout(business, obj["id"])
        design_orders.ensure_order(session, business)
    session.commit()


def _connected(session: Session, event, obj: dict, meta: dict, background: BackgroundTasks) -> None:  # type: ignore[no-untyped-def]
    """An event from a business's own Stripe account."""
    business_id = session.scalar(select(StripeAccount.business_id).where(StripeAccount.account_id == event["account"]))
    if business_id is None:
        return
    use_tenant(session, business_id=business_id)
    business = session.get(Business, business_id)
    if business is None or business.stripe_account_id != event["account"]:
        return
    if event["type"].startswith("customer.subscription.") and (member_id := meta.get("kiki_member")):
        member = session.scalar(select(Member).where(Member.id == uuid.UUID(member_id), Member.business_id == business.id))
        if member is not None:
            memberships.apply(member, obj)
            session.commit()
    elif event["type"] == "charge.dispute.created" and (team := emails.team_emails(session, business.id)):
        due = (obj.get("evidence_details") or {}).get("due_by")
        background.add_task(emails.deliver, emails.dispute_alert(business.name, team, obj.get("amount", 0), str(obj.get("reason") or "general"),
                                                                 datetime.fromtimestamp(due, UTC) if due else None))
