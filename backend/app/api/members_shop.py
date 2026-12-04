"""Memberships on the business's site: see the plans, join (pay on Stripe), manage yours."""

import secrets
import uuid
from datetime import datetime
from typing import Annotated

from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException, Query, status
from pydantic import BaseModel, EmailStr, Field
from sqlalchemy import select
from sqlalchemy.orm import Session

from app import billing, emails, memberships, payments, stripe_pay, waivers
from app.api.members import end
from app.auth import CustomerEmail, MaybeCustomerEmail
from app.db import get_session
from app.hosts import business_for_host, require_module
from app.models import Business, Customer, Member, MemberPlan

router = APIRouter(prefix="/shop", tags=["memberships (store)"])
SessionDep = Annotated[Session, Depends(get_session)]
HostQuery = Annotated[str, Query(max_length=253)]
KeyQuery = Annotated[str, Query(max_length=60)]


class PublicPlan(BaseModel):
    id: uuid.UUID
    name: str
    description: str
    perks: list[str]
    price_cents: int
    interval: str
    full: bool  # no spots left


class JoinIn(BaseModel):
    name: str = Field(min_length=1, max_length=120)
    email: EmailStr


class Joined(BaseModel):
    checkout_url: str | None  # pay on Stripe; None = test mode, already a member
    member_id: uuid.UUID
    access_key: str


class MemberPage(BaseModel):
    id: uuid.UUID
    number: int
    plan_name: str
    perks: list[str]
    name: str
    email: str
    status: str
    price_cents: int
    interval: str
    renews_at: datetime | None
    cancel_at_period_end: bool
    started_at: datetime | None
    ended_at: datetime | None
    access_key: str
    waiver_url: str | None = None  # a form still to sign


def _store(session: Session, host: str) -> Business:
    business, _ = business_for_host(session, host)
    require_module(session, business, "memberships")
    return business


@router.get("/member-plans", response_model=list[PublicPlan])
def plans(session: SessionDep, host: HostQuery) -> list[PublicPlan]:
    business = _store(session, host)
    found = session.scalars(select(MemberPlan).where(MemberPlan.business_id == business.id, MemberPlan.active).order_by(MemberPlan.position, MemberPlan.created_at))
    return [
        PublicPlan(id=p.id, name=p.name, description=p.description, perks=p.perks, price_cents=p.price_cents, interval=p.interval,
                   full=p.max_members is not None and memberships.count_live(session, p.id) >= p.max_members)
        for p in found
    ]


@router.post("/member-plans/{plan_id}/join", response_model=Joined)
def join(plan_id: uuid.UUID, data: JoinIn, session: SessionDep, host: HostQuery, background: BackgroundTasks, email: MaybeCustomerEmail = None) -> Joined:
    """Starts a membership. With Stripe: returns Stripe Checkout, where the member pays; it becomes
    active once Stripe confirms. Test mode (local): active straight away."""
    business = _store(session, host)
    plan = session.scalar(select(MemberPlan).where(MemberPlan.id == plan_id, MemberPlan.business_id == business.id, MemberPlan.active).with_for_update())
    if plan is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "This plan isn't available")
    if plan.max_members is not None and memberships.count_live(session, plan.id) >= plan.max_members:
        raise HTTPException(status.HTTP_409_CONFLICT, "This plan is full right now")
    who = str(data.email).lower()
    if session.scalar(select(Member.id).where(Member.business_id == business.id, Member.plan_id == plan.id, Member.email == who,
                                              Member.status.in_(memberships.LIVE)).limit(1)):
        raise HTTPException(status.HTTP_409_CONFLICT, f"{who} is already a member on this plan")
    customer = session.scalar(select(Customer).where(Customer.business_id == business.id, Customer.email == email)) if email else None
    mode = payments.card_mode(business)
    member = memberships.new_member(session, business, plan, data.name, who, customer.id if customer else None, "test" if mode == "test" else "pending")
    if mode == "test":
        session.commit()
        _offer_waiver(session, business, plan, member, background)
        return Joined(checkout_url=None, member_id=member.id, access_key=member.access_key)
    assert business.stripe_account_id
    page = f"{emails.store_url(session, business)}/member/{member.id}?key={member.access_key}"
    try:
        member.checkout_id, url = stripe_pay.member_checkout(
            business.stripe_account_id, memberships.price_for(business, plan), who, billing.fee_percent(business),
            success_url=page, cancel_url=f"{emails.store_url(session, business)}/memberships",
            metadata={"kiki_business": str(business.id), "kiki_member": str(member.id)},
        )
    except stripe_pay.PaymentError as e:
        session.rollback()
        raise HTTPException(status.HTTP_502_BAD_GATEWAY, str(e)) from None
    session.commit()
    _offer_waiver(session, business, plan, member, background)
    return Joined(checkout_url=url, member_id=member.id, access_key=member.access_key)


def _offer_waiver(session: Session, business: Business, plan: MemberPlan, member: Member, background: BackgroundTasks) -> None:
    waivers.offer(session, business, background, source_kind="member", source_id=member.id, subject_kind="plan", subject_id=plan.id,
                  label=f"{plan.name} membership", starts_at=None, needed=1, name=member.name, email=member.email)


def _page(session: Session, member: Member) -> MemberPage:
    plan = session.get(MemberPlan, member.plan_id)
    link = waivers.link_for(session, member.business_id, "member", member.id)
    business = session.get(Business, member.business_id)
    signed = waivers.signed_count(session, link) if link else 0
    return MemberPage(
        **{f: getattr(member, f) for f in MemberPage.model_fields if f not in ("plan_name", "perks", "waiver_url")},
        plan_name=plan.name if plan else "", perks=plan.perks if plan else [],
        waiver_url=waivers.url(session, business, link) if link and business and signed < link.needed else None,
    )


def _by_key(session: Session, business: Business, member_id: uuid.UUID, key: str) -> Member:
    member = session.scalar(select(Member).where(Member.id == member_id, Member.business_id == business.id))
    if member is None or not secrets.compare_digest(member.access_key, key):
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Membership not found")
    return member


@router.get("/members/{member_id}", response_model=MemberPage)
def member_page(member_id: uuid.UUID, session: SessionDep, host: HostQuery, key: KeyQuery) -> MemberPage:
    """A membership, for whoever has its private link (also where Stripe sends new members back)."""
    business = _store(session, host)
    member = _by_key(session, business, member_id, key)
    try:
        memberships.sync(business, member)
    except stripe_pay.PaymentError:
        pass  # show what we know
    session.commit()
    return _page(session, member)


@router.post("/members/{member_id}/cancel", response_model=MemberPage)
def cancel(member_id: uuid.UUID, session: SessionDep, host: HostQuery, key: KeyQuery) -> MemberPage:
    """Members cancel themselves: it ends when the paid period does (no more charges)."""
    business = _store(session, host)
    member = _by_key(session, business, member_id, key)
    end(business, member, now=False)
    session.commit()
    return _page(session, member)


@router.post("/members/{member_id}/resume", response_model=MemberPage)
def resume(member_id: uuid.UUID, session: SessionDep, host: HostQuery, key: KeyQuery) -> MemberPage:
    """Changed your mind before it ended: keep the membership going."""
    business = _store(session, host)
    member = _by_key(session, business, member_id, key)
    if member.status not in memberships.LIVE or not member.cancel_at_period_end:
        raise HTTPException(status.HTTP_409_CONFLICT, "This membership isn't set to end")
    if member.stripe_subscription_id and business.stripe_account_id:
        try:
            memberships.apply(member, stripe_pay.member_set_cancel(business.stripe_account_id, member.stripe_subscription_id, False))
        except stripe_pay.PaymentError as e:
            raise HTTPException(status.HTTP_502_BAD_GATEWAY, str(e)) from None
    else:
        member.cancel_at_period_end = False
    session.commit()
    return _page(session, member)


@router.get("/members", response_model=list[MemberPage])
def my_memberships(email: CustomerEmail, session: SessionDep, host: HostQuery) -> list[MemberPage]:
    """The signed-in customer's memberships here (matched by email)."""
    business = _store(session, host)
    found = session.scalars(select(Member).where(Member.business_id == business.id, Member.email == email, Member.status != "pending").order_by(Member.created_at.desc()))
    return [_page(session, m) for m in found]
