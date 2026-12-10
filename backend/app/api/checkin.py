"""Front-desk check-in for members: find them by the QR code on their member card (a scanner types
it), their member number, name or email; see if they're good to go; check them in."""

import re
import uuid
from datetime import datetime, time, timedelta
from typing import Annotated
from zoneinfo import ZoneInfo

from fastapi import APIRouter, Depends, HTTPException, Query, status
from pydantic import BaseModel
from sqlalchemy import func, or_, select
from sqlalchemy.orm import Session

from app.auth import CurrentUser, require_member
from app.db import get_session
from app.hosts import require_module
from app.models import Business, Member, MemberPlan, MemberVisit

router = APIRouter(prefix="/businesses/{business_id}/check-in", tags=["member check-in"])
SessionDep = Annotated[Session, Depends(get_session)]
LIVE = ("active", "trialing", "test")
PROBLEM = {
    "past_due": "Their last payment didn't go through",
    "canceled": "Their membership has ended",
    "pending": "Their membership isn't paid for yet",
    "incomplete_expired": "Their membership never started",
}


class MemberState(BaseModel):
    id: uuid.UUID
    number: int
    name: str
    email: str
    plan: str
    status: str
    ok: bool  # good to go in
    problem: str | None  # why not, in plain words
    visits_this_month: int
    last_visit: datetime | None
    checked_in_today: bool


def _business(session: Session, user, business_id: uuid.UUID) -> Business:  # noqa: ANN001
    require_member(session, user, business_id)
    business = session.get(Business, business_id)
    assert business is not None
    require_module(session, business, "memberships")
    return business


def _states(session: Session, business: Business, members: list[tuple[Member, str]]) -> list[MemberState]:
    if not members:
        return []
    tz = ZoneInfo(business.timezone)
    now = datetime.now(tz)
    month = datetime.combine(now.date().replace(day=1), time.min, tzinfo=tz)
    today = datetime.combine(now.date(), time.min, tzinfo=tz)
    ids = [m.id for m, _ in members]
    stats = {mid: (n, last) for mid, n, last in session.execute(
        select(MemberVisit.member_id, func.count().filter(MemberVisit.checked_in_at >= month), func.max(MemberVisit.checked_in_at))
        .where(MemberVisit.member_id.in_(ids)).group_by(MemberVisit.member_id))}
    out = []
    for m, plan in members:
        n, last = stats.get(m.id, (0, None))
        out.append(MemberState(id=m.id, number=m.number, name=m.name, email=m.email, plan=plan, status=m.status, ok=m.status in LIVE,
                               problem=None if m.status in LIVE else PROBLEM.get(m.status, "Their membership isn't active"),
                               visits_this_month=n, last_visit=last, checked_in_today=bool(last and last >= today)))
    return out


@router.get("/find", response_model=list[MemberState])
def find(business_id: uuid.UUID, user: CurrentUser, session: SessionDep, q: Annotated[str, Query(min_length=1, max_length=120)]) -> list[MemberState]:
    """By scanned card (e.g. "KIKI-M-1001"), member number, name or email."""
    business = _business(session, user, business_id)
    text = q.strip()
    number = re.fullmatch(r"(?:KIKI-M-|M|#)?(\d{1,9})", text, re.I)
    base = select(Member, MemberPlan.name).join(MemberPlan, MemberPlan.id == Member.plan_id).where(Member.business_id == business_id)
    if number:
        rows = list(session.execute(base.where(Member.number == int(number.group(1)))))
    else:
        like = f"%{text.lower()}%"
        rows = list(session.execute(base.where(or_(func.lower(Member.name).like(like), func.lower(Member.email).like(like)))
                                    .order_by(Member.status.in_(LIVE).desc(), Member.name).limit(8)))
    return _states(session, business, [(m, p) for m, p in rows])


class CheckIn(BaseModel):
    member_id: uuid.UUID
    override: bool = False  # let them in although their membership isn't active


@router.post("", response_model=MemberState, status_code=status.HTTP_201_CREATED)
def check_in(business_id: uuid.UUID, data: CheckIn, user: CurrentUser, session: SessionDep) -> MemberState:
    """Records a visit. Not active? 409 with the reason, unless the desk chooses to let them in."""
    business = _business(session, user, business_id)
    row = session.execute(select(Member, MemberPlan.name).join(MemberPlan, MemberPlan.id == Member.plan_id)
                          .where(Member.id == data.member_id, Member.business_id == business_id)).first()
    if row is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Member not found")
    member, plan = row
    if member.status not in LIVE and not data.override:
        raise HTTPException(status.HTTP_409_CONFLICT, PROBLEM.get(member.status, "Their membership isn't active"))
    session.add(MemberVisit(business_id=business_id, member_id=member.id, by_email=user.email, override=member.status not in LIVE))
    session.commit()
    return _states(session, business, [(member, plan)])[0]


class Visit(BaseModel):
    member: MemberState
    at: datetime
    override: bool


@router.get("/today", response_model=list[Visit])
def today(business_id: uuid.UUID, user: CurrentUser, session: SessionDep) -> list[Visit]:
    business = _business(session, user, business_id)
    tz = ZoneInfo(business.timezone)
    start = datetime.combine(datetime.now(tz).date(), time.min, tzinfo=tz)
    rows = list(session.execute(select(MemberVisit, Member, MemberPlan.name).join(Member, Member.id == MemberVisit.member_id)
                                .join(MemberPlan, MemberPlan.id == Member.plan_id)
                                .where(MemberVisit.business_id == business_id, MemberVisit.checked_in_at >= start, MemberVisit.checked_in_at < start + timedelta(days=1))
                                .order_by(MemberVisit.checked_in_at.desc()).limit(300)))
    states = {s.id: s for s in _states(session, business, list({m.id: (m, p) for _, m, p in rows}.values()))}
    return [Visit(member=states[m.id], at=v.checked_in_at, override=v.override) for v, m, _ in rows]
