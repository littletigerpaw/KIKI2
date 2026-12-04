"""Memberships from the dashboard: the plans a business sells and the people who are members."""

import uuid
from datetime import UTC, datetime
from typing import Annotated, Literal

from fastapi import APIRouter, Depends, HTTPException, Query, status
from pydantic import BaseModel, ConfigDict, Field, field_validator
from sqlalchemy import select
from sqlalchemy.orm import Session

from app import memberships, stripe_pay
from app.api.tours import _clean_list
from app.auth import CurrentUser, require_member
from app.db import get_session
from app.models import Business, Member, MemberPlan

router = APIRouter(prefix="/businesses/{business_id}", tags=["memberships"])
SessionDep = Annotated[Session, Depends(get_session)]


class PlanIn(BaseModel):
    name: str = Field(min_length=1, max_length=120)
    description: str = Field(default="", max_length=2000)
    perks: list[Annotated[str, Field(max_length=160)]] = Field(default=[], max_length=20)
    price_cents: int = Field(ge=50, le=10_000_000)
    interval: Literal["month", "year"] = "month"
    max_members: int | None = Field(default=None, ge=1, le=1_000_000)
    active: bool = True
    position: int = 0

    @field_validator("perks")
    @classmethod
    def _perks(cls, v: list[str]) -> list[str]:
        return _clean_list(v)


class PlanOut(PlanIn):
    model_config = ConfigDict(from_attributes=True)
    id: uuid.UUID
    members: int = 0


class MemberOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: uuid.UUID
    number: int
    plan_id: uuid.UUID
    plan_name: str = ""
    name: str
    email: str
    status: str
    price_cents: int
    interval: str
    renews_at: datetime | None
    cancel_at_period_end: bool
    started_at: datetime | None
    ended_at: datetime | None


class MembersPage(BaseModel):
    members: list[MemberOut]
    active: int
    monthly_revenue_cents: int  # yearly plans counted as a twelfth


class CancelIn(BaseModel):
    now: bool = Field(default=False, description="End it today instead of at the end of the paid period")


def _plan(session: Session, business_id: uuid.UUID, plan_id: uuid.UUID) -> MemberPlan:
    plan = session.scalar(select(MemberPlan).where(MemberPlan.id == plan_id, MemberPlan.business_id == business_id))
    if plan is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Plan not found")
    return plan


def _out(session: Session, plan: MemberPlan) -> PlanOut:
    out = PlanOut.model_validate(plan)
    out.members = memberships.count_live(session, plan.id)
    return out


@router.get("/member-plans", response_model=list[PlanOut])
def list_plans(business_id: uuid.UUID, user: CurrentUser, session: SessionDep) -> list[PlanOut]:
    require_member(session, user, business_id)
    plans = session.scalars(select(MemberPlan).where(MemberPlan.business_id == business_id).order_by(MemberPlan.position, MemberPlan.created_at))
    return [_out(session, p) for p in plans]


@router.post("/member-plans", status_code=status.HTTP_201_CREATED, response_model=PlanOut)
def add_plan(business_id: uuid.UUID, data: PlanIn, user: CurrentUser, session: SessionDep) -> PlanOut:
    require_member(session, user, business_id, minimum_role="admin")
    plan = MemberPlan(business_id=business_id, **data.model_dump())
    session.add(plan)
    session.commit()
    return _out(session, plan)


@router.put("/member-plans/{plan_id}", response_model=PlanOut)
def edit_plan(business_id: uuid.UUID, plan_id: uuid.UUID, data: PlanIn, user: CurrentUser, session: SessionDep) -> PlanOut:
    """A new price applies to new members; current members keep paying what they signed up for."""
    require_member(session, user, business_id, minimum_role="admin")
    plan = _plan(session, business_id, plan_id)
    if (data.price_cents, data.interval) != (plan.price_cents, plan.interval):
        plan.stripe_price_id = None  # a new Stripe price is made for the next member
    for key, value in data.model_dump().items():
        setattr(plan, key, value)
    session.commit()
    return _out(session, plan)


@router.delete("/member-plans/{plan_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_plan(business_id: uuid.UUID, plan_id: uuid.UUID, user: CurrentUser, session: SessionDep) -> None:
    """Only plans nobody ever joined; otherwise switch it off (members keep it)."""
    require_member(session, user, business_id, minimum_role="admin")
    plan = _plan(session, business_id, plan_id)
    if session.scalar(select(Member.id).where(Member.plan_id == plan.id).limit(1)):
        raise HTTPException(status.HTTP_409_CONFLICT, "People have joined this plan. Switch it off instead; current members keep it.")
    session.delete(plan)
    session.commit()


def members_out(session: Session, found: list[Member]) -> list[MemberOut]:
    names = {p.id: p.name for p in session.scalars(select(MemberPlan).where(MemberPlan.id.in_({m.plan_id for m in found})))} if found else {}
    out = []
    for m in found:
        item = MemberOut.model_validate(m)
        item.plan_name = names.get(m.plan_id, "")
        out.append(item)
    return out


@router.get("/memberships", response_model=MembersPage)
def list_members(
    business_id: uuid.UUID, user: CurrentUser, session: SessionDep,
    show: Annotated[Literal["current", "all"], Query()] = "current",
) -> MembersPage:
    """Members, newest first. `current` = paying (or in test mode); `all` also shows ended ones."""
    require_member(session, user, business_id)
    business = session.get(Business, business_id)
    assert business is not None
    pending = list(session.scalars(select(Member).where(Member.business_id == business_id, Member.status == "pending").limit(20)))
    for m in pending:  # finish checkouts that completed (in case no webhook arrived)
        try:
            memberships.sync(business, m)
        except stripe_pay.PaymentError:
            pass
    if pending:
        session.commit()
    q = select(Member).where(Member.business_id == business_id)
    if show == "current":
        q = q.where(Member.status.in_(memberships.LIVE))
    else:
        q = q.where(Member.status != "pending")
    found = list(session.scalars(q.order_by(Member.created_at.desc()).limit(1000)))
    live = [m for m in found if m.status in memberships.LIVE] if show == "all" else found
    mrr = sum(m.price_cents if m.interval == "month" else round(m.price_cents / 12) for m in live)
    return MembersPage(members=members_out(session, found), active=len(live), monthly_revenue_cents=mrr)


@router.post("/memberships/{member_id}/cancel", response_model=MemberOut)
def cancel_member(business_id: uuid.UUID, member_id: uuid.UUID, data: CancelIn, user: CurrentUser, session: SessionDep) -> MemberOut:
    """Ends a membership at the end of its paid period, or today. Owners and admins."""
    require_member(session, user, business_id, minimum_role="admin")
    business = session.get(Business, business_id)
    member = session.scalar(select(Member).where(Member.id == member_id, Member.business_id == business_id))
    if business is None or member is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Member not found")
    end(business, member, now=data.now)
    session.commit()
    return members_out(session, [member])[0]


def end(business: Business, member: Member, now: bool) -> None:
    """Cancels on Stripe (or locally for test memberships)."""
    if member.status not in memberships.LIVE:
        raise HTTPException(status.HTTP_409_CONFLICT, "This membership isn't active")
    if member.status == "test" or not member.stripe_subscription_id:
        if now:
            member.status, member.ended_at = "canceled", datetime.now(UTC)
        member.cancel_at_period_end = not now
        return
    try:
        sub = (stripe_pay.member_cancel_now if now else lambda a, s: stripe_pay.member_set_cancel(a, s, True))(business.stripe_account_id or "", member.stripe_subscription_id)
    except stripe_pay.PaymentError as e:
        raise HTTPException(status.HTTP_502_BAD_GATEWAY, str(e)) from None
    memberships.apply(member, sub)
