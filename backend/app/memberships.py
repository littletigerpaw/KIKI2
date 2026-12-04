"""Memberships a business sells to its customers, billed on the business's own Stripe account.

Joining: the member pays on Stripe Checkout (on the business's account; KIKI's plan fee is an
application fee on every renewal). The membership is created first as `pending` and becomes
`active` once Stripe confirms the subscription. Stripe is the source of truth afterwards: `sync`
copies the subscription's status and renewal date (on views and from webhooks).

Businesses without Stripe (local only) get `test` memberships that are active straight away.
"""

import secrets
from datetime import UTC, datetime, timedelta

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app import stripe_pay
from app.models import Business, Member, MemberPlan

FIRST_NUMBER = 1001
LIVE = ("active", "trialing", "past_due", "test")  # counts as a member (past_due: Stripe is retrying the card)


def next_number(session: Session, business_id) -> int:  # type: ignore[no-untyped-def]
    return (session.scalar(select(func.max(Member.number)).where(Member.business_id == business_id)) or FIRST_NUMBER - 1) + 1


def new_member(session: Session, business: Business, plan: MemberPlan, name: str, email: str, customer_id, status: str) -> Member:  # type: ignore[no-untyped-def]
    now = datetime.now(UTC)
    member = Member(
        business_id=business.id, plan_id=plan.id, customer_id=customer_id, number=next_number(session, business.id),
        access_key=secrets.token_urlsafe(18), name=name.strip(), email=email.lower(), status=status,
        price_cents=plan.price_cents, interval=plan.interval,
    )
    if status == "test":
        member.started_at = now
        member.renews_at = now + (timedelta(days=365) if plan.interval == "year" else timedelta(days=30))
    session.add(member)
    session.flush()
    return member


def count_live(session: Session, plan_id) -> int:  # type: ignore[no-untyped-def]
    return session.scalar(select(func.count()).select_from(Member).where(Member.plan_id == plan_id, Member.status.in_(LIVE))) or 0


def price_for(business: Business, plan: MemberPlan) -> str:
    """The plan's Stripe price on the business's account (made once; again after a price change)."""
    if not plan.stripe_price_id:
        assert business.stripe_account_id
        plan.stripe_price_id = stripe_pay.member_price(business.stripe_account_id, f"{plan.name} membership", plan.price_cents, plan.interval)
    return plan.stripe_price_id


def apply(member: Member, sub: dict) -> None:
    """Copies a Stripe subscription onto the membership."""
    member.stripe_subscription_id = sub["id"]
    member.status = sub["status"] if sub["status"] in ("active", "trialing", "past_due", "canceled", "unpaid", "incomplete", "incomplete_expired", "paused") else member.status
    if member.status == "incomplete_expired":
        member.status = "canceled"
    member.cancel_at_period_end = bool(sub.get("cancel_at_period_end")) or bool(sub.get("cancel_at"))
    items = (sub.get("items") or {}).get("data") or []
    end = (items[0].get("current_period_end") if items else None) or sub.get("current_period_end")
    member.renews_at = datetime.fromtimestamp(end, UTC) if end else member.renews_at
    if member.started_at is None and member.status in ("active", "trialing", "past_due"):
        member.started_at = datetime.fromtimestamp(sub.get("start_date") or sub.get("created") or datetime.now(UTC).timestamp(), UTC)
    if member.status == "canceled" and member.ended_at is None:
        member.ended_at = datetime.fromtimestamp(sub["ended_at"], UTC) if sub.get("ended_at") else datetime.now(UTC)


def sync(business: Business, member: Member) -> None:
    """Brings the membership up to date with Stripe (finishes a checkout that just completed)."""
    account = business.stripe_account_id
    if not account or member.status == "test":
        return
    if member.stripe_subscription_id is None and member.checkout_id:
        status, sub_id, cust = stripe_pay.member_checkout_result(account, member.checkout_id)
        if status != "complete" or not sub_id:
            return
        member.stripe_subscription_id, member.stripe_customer_id = sub_id, cust
    if member.stripe_subscription_id:
        apply(member, stripe_pay.member_subscription(account, member.stripe_subscription_id))
