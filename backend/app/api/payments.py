"""A business's payment setup: its own Stripe account, where customers' money goes directly."""

import uuid
from datetime import UTC, date, datetime
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel
from sqlalchemy.orm import Session

from app import payments, stripe_pay
from app.auth import CurrentUser, require_member
from app.config import get_settings
from app.db import get_session
from app.models import Business, StripeAccount, User

router = APIRouter(prefix="/businesses", tags=["payments"])
SessionDep = Annotated[Session, Depends(get_session)]


class Payout(BaseModel):
    amount_cents: int
    arrival_date: date
    status: str  # paid | pending | in_transit | canceled | failed


class PaymentSetup(BaseModel):
    available: bool  # false = Stripe isn't configured on this KIKI server
    connected: bool  # a Stripe account was created for this business
    ready: bool  # it can take card payments
    needs_info: int = 0  # details Stripe still needs from the owner
    balance_available_cents: int = 0
    balance_pending_cents: int = 0
    fee_percent: float = 0
    payouts: list[Payout] = []  # newest first


class SetupLink(BaseModel):
    url: str


def _business(session: Session, user: User, business_id: uuid.UUID, role: str) -> Business:
    require_member(session, user, business_id, minimum_role=role)
    business = session.get(Business, business_id)
    if business is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Business not found")
    return business


@router.get("/{business_id}/payments", response_model=PaymentSetup)
def payment_setup(business_id: uuid.UUID, user: CurrentUser, session: SessionDep) -> PaymentSetup:
    """Whether the business can take card payments, and what Stripe still needs. Owners and admins."""
    business = _business(session, user, business_id, "admin")
    fee = get_settings().platform_fee_percent
    if not stripe_pay.enabled():
        return PaymentSetup(available=False, connected=False, ready=False, fee_percent=fee)
    if not business.stripe_account_id:
        return PaymentSetup(available=True, connected=False, ready=False, fee_percent=fee)
    try:
        st = stripe_pay.account_status(business.stripe_account_id)
        available, pending = stripe_pay.balance(business.stripe_account_id) if st.ready else (0, 0)
        recent = [Payout(amount_cents=p["amount_cents"], arrival_date=datetime.fromtimestamp(p["arrival_date"], UTC).date(), status=p["status"])
                  for p in stripe_pay.payouts(business.stripe_account_id)] if st.ready else []
        if st.ready:
            payments.register_wallets(session, business)
    except stripe_pay.PaymentError as e:
        raise HTTPException(status.HTTP_502_BAD_GATEWAY, str(e)) from None
    return PaymentSetup(available=True, connected=True, ready=st.ready, needs_info=st.needs_info,
                        balance_available_cents=available, balance_pending_cents=pending, fee_percent=fee, payouts=recent)


@router.post("/{business_id}/payments/setup", response_model=SetupLink)
def start_setup(business_id: uuid.UUID, user: CurrentUser, session: SessionDep) -> SetupLink:
    """Creates the business's Stripe account (once) and returns Stripe's secure sign-up page,
    where the owner enters their business details and bank account. Owners only."""
    business = _business(session, user, business_id, "owner")
    if not stripe_pay.enabled():
        raise HTTPException(status.HTTP_409_CONFLICT, "Payments aren't configured on this server yet")
    try:
        if not business.stripe_account_id:
            business.stripe_account_id = stripe_pay.create_account(user.email, business.name)
            session.add(StripeAccount(account_id=business.stripe_account_id, business_id=business.id))
            session.commit()
        back = f"{get_settings().dashboard_url}/dashboard/{business.id}/settings"
        url = stripe_pay.onboarding_link(business.stripe_account_id, f"{back}?stripe=refresh", f"{back}?stripe=done")
    except stripe_pay.PaymentError as e:
        raise HTTPException(status.HTTP_502_BAD_GATEWAY, str(e)) from None
    return SetupLink(url=url)
