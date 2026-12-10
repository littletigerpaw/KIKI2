"""KIKI admin -> Announcements: emailing the owners and admins of many businesses at once.

Two kinds: "service" notices (an outage, a policy change: everyone gets them) and "news" (new
features: has an unsubscribe link, and people who unsubscribed are skipped, as the law requires)."""

import secrets
import uuid
from datetime import datetime
from typing import Annotated, Literal

from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException, status
from pydantic import BaseModel, ConfigDict, Field
from sqlalchemy import select
from sqlalchemy.orm import Session

from app import billing, emails, platform_stats
from app.api.admin import AdminUser, PersonAdmin, log
from app.config import get_settings
from app.db import get_session, use_tenant
from app.models import Announcement, Membership, User

router = APIRouter(prefix="/admin/announcements", tags=["platform admin"])
public_router = APIRouter(tags=["platform"])
SessionDep = Annotated[Session, Depends(get_session)]


class Audience(BaseModel):
    billing: Literal["all", "paying", "trialing", "no_plan"] = "all"
    plans: list[str] = Field(default_factory=list)  # empty = every plan
    industries: list[str] = Field(default_factory=list)  # empty = every industry
    include_suspended: bool = False


class Draft(BaseModel):
    kind: Literal["service", "news"]
    subject: str = Field(min_length=3, max_length=200)
    body: str = Field(min_length=3, max_length=20000)
    audience: Audience = Field(default_factory=Audience)


class Reach(BaseModel):
    businesses: int
    people: int  # owners and admins who'll get it
    skipped: int  # unsubscribed from news


class AnnouncementOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    kind: str
    subject: str
    body: str
    audience: dict
    businesses: int
    recipients: int
    sent_by: str
    sent_at: datetime


def _recipients(session: Session, audience: Audience, kind: str) -> tuple[int, list[User], int]:
    """(businesses, people to email, people skipped because they unsubscribed from news)."""
    rows = platform_stats.overview(session).businesses
    picked = []
    for r in rows:
        if r.status == "suspended" and not audience.include_suspended:
            continue
        if audience.billing == "paying" and r.subscription_status not in ("active", "past_due"):
            continue
        if audience.billing == "trialing" and r.subscription_status != "trialing":
            continue
        if audience.billing == "no_plan" and r.subscription_status in billing.ACTIVE:
            continue
        if audience.plans and r.plan not in audience.plans:
            continue
        if audience.industries and r.industry not in audience.industries:
            continue
        picked.append(r.id)
    user_ids: set[uuid.UUID] = set()
    for business_id in picked:
        session.rollback()
        use_tenant(session, business_id=business_id)
        user_ids.update(session.scalars(select(Membership.user_id).where(Membership.business_id == business_id, Membership.role.in_(("owner", "admin")))))
    session.rollback()
    users = list(session.scalars(select(User).where(User.id.in_(user_ids)).order_by(User.email))) if user_ids else []
    if kind == "news":
        keep = [u for u in users if u.kiki_news]
        return len(picked), keep, len(users) - len(keep)
    return len(picked), users, 0


def _unsubscribe_url(user: User) -> str:
    return f"{get_settings().dashboard_url}/kiki-news/{user.news_token}"


def _email(user: User, draft: Draft) -> emails.Email:
    return emails.kiki_announcement(user.email, draft.subject.strip(), draft.body.strip(), _unsubscribe_url(user) if draft.kind == "news" else None)


@router.post("/preview", response_model=Reach)
def preview(audience: Audience, _: AdminUser, session: SessionDep, kind: Literal["service", "news"] = "news") -> Reach:
    """How many businesses and people an announcement would reach."""
    n, people, skipped = _recipients(session, audience, kind)
    return Reach(businesses=n, people=len(people), skipped=skipped)


@router.post("/test", status_code=status.HTTP_202_ACCEPTED)
def send_test(draft: Draft, admin: PersonAdmin, session: SessionDep, background: BackgroundTasks) -> dict:
    """Sends it to you only, to check how it looks."""
    me = session.scalar(select(User).where(User.email == admin.who))
    if me is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Not found")
    if not me.news_token:
        me.news_token = secrets.token_urlsafe(24)
        session.commit()
    email = _email(me, draft)
    email.subject = f"[Test] {email.subject}"
    background.add_task(emails.deliver, email)
    return {"sent_to": me.email}


@router.post("", response_model=AnnouncementOut, status_code=status.HTTP_201_CREATED)
def send(draft: Draft, admin: PersonAdmin, session: SessionDep, background: BackgroundTasks) -> Announcement:
    n, people, _ = _recipients(session, draft.audience, draft.kind)
    if not people:
        raise HTTPException(status.HTTP_409_CONFLICT, "Nobody matches that audience")
    for u in people:
        if draft.kind == "news" and not u.news_token:
            u.news_token = secrets.token_urlsafe(24)
    record = Announcement(kind=draft.kind, subject=draft.subject.strip(), body=draft.body.strip(), audience=draft.audience.model_dump(),
                          businesses=n, recipients=len(people), sent_by=admin.who)
    session.add(record)
    log(session, admin, "announcement.send", draft.subject.strip(), f"{draft.kind} to {len(people)} people at {n} businesses")
    session.commit()
    messages = [_email(u, draft) for u in people]  # built now, while the users are loaded

    def deliver_all() -> None:
        for m in messages:
            emails.deliver(m)

    background.add_task(deliver_all)
    return record


@router.get("", response_model=list[AnnouncementOut])
def history(_: AdminUser, session: SessionDep) -> list[Announcement]:
    return list(session.scalars(select(Announcement).order_by(Announcement.sent_at.desc()).limit(100)))


# ---------- Unsubscribing from KIKI's news (the link in every news email) ----------

class NewsPreference(BaseModel):
    email: str  # partly hidden
    subscribed: bool


def _by_token(session: Session, token: str) -> User:
    user = session.scalar(select(User).where(User.news_token == token)) if token else None
    if user is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "This link isn't valid")
    return user


def _hide(email: str) -> str:
    name, _, domain = email.partition("@")
    return f"{name[:2]}{'•' * max(1, len(name) - 2)}@{domain}"


@public_router.get("/kiki-news/{token}", response_model=NewsPreference)
def news_preference(token: str, session: SessionDep) -> NewsPreference:
    u = _by_token(session, token)
    return NewsPreference(email=_hide(u.email), subscribed=u.kiki_news)


@public_router.post("/kiki-news/{token}", response_model=NewsPreference)
def set_news_preference(token: str, session: SessionDep, subscribe: bool = False) -> NewsPreference:
    """Unsubscribe (or subscribe again). Service notices about your account still arrive."""
    u = _by_token(session, token)
    u.kiki_news = subscribe
    session.commit()
    return NewsPreference(email=_hide(u.email), subscribed=u.kiki_news)
