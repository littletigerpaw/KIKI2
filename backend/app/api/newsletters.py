"""Email newsletters. People only get them if they signed up (the store's footer form, a sign-up block on the
Studio site, or a tick box
when making an account); every one has an unsubscribe link. The team writes a newsletter, sends
itself a test, then sends it to everyone subscribed or to one customer tag (VIP...)."""

import secrets
import uuid
from datetime import UTC, datetime
from typing import Annotated, Literal

from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException, Query, status
from pydantic import BaseModel, ConfigDict, EmailStr, Field
from sqlalchemy import any_, func, select
from sqlalchemy.orm import Session

from app import emails
from app.auth import CurrentUser, require_member
from app.db import get_session
from app.hosts import business_for_host
from app.models import Business, CustomerNote, EmailSubscriber, Newsletter

router = APIRouter(tags=["newsletters"])
SessionDep = Annotated[Session, Depends(get_session)]
HostQuery = Annotated[str, Query(max_length=253)]


def subscribe(session: Session, business: Business, email: str, name: str | None, source: str, background: BackgroundTasks | None) -> None:
    """Adds (or re-adds) someone who asked for emails, and welcomes them. Nothing happens if they're on the list already."""
    email = email.strip().lower()
    sub = session.get(EmailSubscriber, (business.id, email))
    if sub is not None and sub.status == "subscribed":
        return
    if sub is None:
        sub = EmailSubscriber(business_id=business.id, email=email, name=(name or "").strip()[:120] or None, source=source, token=secrets.token_urlsafe(24))
        session.add(sub)
    sub.status, sub.unsubscribed_at = "subscribed", None
    session.commit()
    if background is not None:
        url = emails.store_url(session, business)
        background.add_task(emails.deliver, emails.subscribed(business.name, url, email, f"{url}/unsubscribe/{sub.token}"))


# ---------- Store: sign up, unsubscribe ----------

class SignupIn(BaseModel):
    email: EmailStr
    name: str | None = Field(default=None, max_length=120)
    # Which form: the store footer, or a sign-up block on the business's KIKI Studio site
    source: Literal["footer", "site"] = "footer"


@router.post("/shop/newsletter", status_code=status.HTTP_202_ACCEPTED)
def sign_up(data: SignupIn, session: SessionDep, host: HostQuery, background: BackgroundTasks) -> dict:
    """The store's "Get our news" form. Same answer whether or not they were already on the list."""
    business, _ = business_for_host(session, host)
    subscribe(session, business, str(data.email), data.name, data.source, background)
    return {"ok": True}


class UnsubscribeInfo(BaseModel):
    store: str
    email: str  # partly hidden, e.g. k••@mail.com
    subscribed: bool


def _by_token(session: Session, host: str, token: str) -> tuple[Business, EmailSubscriber]:
    business, _ = business_for_host(session, host)
    sub = session.scalar(select(EmailSubscriber).where(EmailSubscriber.business_id == business.id, EmailSubscriber.token == token))
    if sub is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "This link isn't valid")
    return business, sub


def _mask(email: str) -> str:
    user, _, domain = email.partition("@")
    return f"{user[:1]}{'•' * max(len(user) - 1, 2)}@{domain}"


@router.get("/shop/unsubscribe/{token}", response_model=UnsubscribeInfo)
def unsubscribe_info(token: str, session: SessionDep, host: HostQuery) -> UnsubscribeInfo:
    business, sub = _by_token(session, host, token)
    return UnsubscribeInfo(store=business.name, email=_mask(sub.email), subscribed=sub.status == "subscribed")


@router.post("/shop/unsubscribe/{token}", response_model=UnsubscribeInfo)
def unsubscribe(token: str, session: SessionDep, host: HostQuery, resubscribe: bool = False) -> UnsubscribeInfo:
    """One click, no sign-in (the link is the proof). `resubscribe` undoes a mistake."""
    business, sub = _by_token(session, host, token)
    if resubscribe:
        sub.status, sub.unsubscribed_at = "subscribed", None
    elif sub.status == "subscribed":
        sub.status, sub.unsubscribed_at = "unsubscribed", datetime.now(UTC)
    session.commit()
    return UnsubscribeInfo(store=business.name, email=_mask(sub.email), subscribed=sub.status == "subscribed")


# ---------- Team: write, test, send ----------

class NewsletterIn(BaseModel):
    subject: str = Field(min_length=1, max_length=150)
    body: str = Field(min_length=1, max_length=20000)
    button_label: str | None = Field(default=None, max_length=40)
    button_path: str | None = Field(default=None, max_length=200, pattern=r"^/[^\s]*$", description="A page on the store, e.g. /events")
    tag: str | None = Field(default=None, max_length=30)


class NewsletterOut(NewsletterIn):
    model_config = ConfigDict(from_attributes=True)
    id: uuid.UUID
    status: str
    recipients: int
    sent_at: datetime | None
    sent_by: str | None
    created_at: datetime


class Subscriber(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    email: str
    name: str | None
    source: str
    created_at: datetime


class Overview(BaseModel):
    subscribers: int
    unsubscribed: int
    by_tag: dict[str, int]  # subscribers with each customer-book tag
    recent: list[Subscriber]
    newsletters: list[NewsletterOut]


def _audience(session: Session, business_id: uuid.UUID, tag: str | None) -> list[EmailSubscriber]:
    subs = list(session.scalars(select(EmailSubscriber).where(EmailSubscriber.business_id == business_id, EmailSubscriber.status == "subscribed")))
    if not tag:
        return subs
    tagged = {n.email for n in session.scalars(select(CustomerNote).where(CustomerNote.business_id == business_id, any_(CustomerNote.tags) == tag))}
    return [s for s in subs if s.email in tagged]


def _overview(session: Session, business_id: uuid.UUID) -> Overview:
    subs = _audience(session, business_id, None)
    emails_on = {s.email for s in subs}
    by_tag: dict[str, int] = {}
    for n in session.scalars(select(CustomerNote).where(CustomerNote.business_id == business_id)):
        for t in n.tags:
            by_tag[t] = by_tag.get(t, 0) + (1 if n.email in emails_on else 0)
    gone = session.scalar(select(func.count()).where(EmailSubscriber.business_id == business_id, EmailSubscriber.status == "unsubscribed")) or 0
    recent = sorted(subs, key=lambda s: s.created_at, reverse=True)[:20]
    letters = session.scalars(select(Newsletter).where(Newsletter.business_id == business_id).order_by(Newsletter.created_at.desc()).limit(50))
    return Overview(subscribers=len(subs), unsubscribed=gone, by_tag=dict(sorted(by_tag.items())), recent=[Subscriber.model_validate(s) for s in recent],
                    newsletters=[NewsletterOut.model_validate(n) for n in letters])


def _admin(session: Session, user, business_id: uuid.UUID) -> Business:  # noqa: ANN001
    require_member(session, user, business_id, minimum_role="admin")
    business = session.get(Business, business_id)
    assert business is not None
    return business


def _draft(session: Session, business_id: uuid.UUID, newsletter_id: uuid.UUID) -> Newsletter:
    n = session.scalar(select(Newsletter).where(Newsletter.id == newsletter_id, Newsletter.business_id == business_id))
    if n is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Newsletter not found")
    return n


@router.get("/businesses/{business_id}/newsletters", response_model=Overview)
def overview(business_id: uuid.UUID, user: CurrentUser, session: SessionDep) -> Overview:
    _admin(session, user, business_id)
    return _overview(session, business_id)


@router.post("/businesses/{business_id}/newsletters", response_model=NewsletterOut, status_code=status.HTTP_201_CREATED)
def create(business_id: uuid.UUID, data: NewsletterIn, user: CurrentUser, session: SessionDep) -> Newsletter:
    _admin(session, user, business_id)
    n = Newsletter(business_id=business_id, **data.model_dump())
    session.add(n)
    session.commit()
    return n


@router.put("/businesses/{business_id}/newsletters/{newsletter_id}", response_model=NewsletterOut)
def edit(business_id: uuid.UUID, newsletter_id: uuid.UUID, data: NewsletterIn, user: CurrentUser, session: SessionDep) -> Newsletter:
    _admin(session, user, business_id)
    n = _draft(session, business_id, newsletter_id)
    if n.status == "sent":
        raise HTTPException(status.HTTP_409_CONFLICT, "This newsletter was sent already")
    for k, v in data.model_dump().items():
        setattr(n, k, v)
    session.commit()
    return n


@router.delete("/businesses/{business_id}/newsletters/{newsletter_id}", status_code=status.HTTP_204_NO_CONTENT)
def remove(business_id: uuid.UUID, newsletter_id: uuid.UUID, user: CurrentUser, session: SessionDep) -> None:
    _admin(session, user, business_id)
    n = _draft(session, business_id, newsletter_id)
    if n.status == "sent":
        raise HTTPException(status.HTTP_409_CONFLICT, "Sent newsletters are kept")
    session.delete(n)
    session.commit()


def _email(session: Session, business: Business, n: Newsletter, to: str, token: str) -> emails.Email:
    url = emails.store_url(session, business)
    return emails.newsletter(business.name, to, n.subject, n.body, n.button_label if n.button_path else None,
                             f"{url}{n.button_path}" if n.button_path else None, f"{url}/unsubscribe/{token}")


@router.post("/businesses/{business_id}/newsletters/{newsletter_id}/test", status_code=status.HTTP_202_ACCEPTED)
def send_test(business_id: uuid.UUID, newsletter_id: uuid.UUID, user: CurrentUser, session: SessionDep, background: BackgroundTasks) -> dict:
    """Sends it to you, to check how it looks."""
    business = _admin(session, user, business_id)
    n = _draft(session, business_id, newsletter_id)
    mail = _email(session, business, n, user.email, "test-preview")
    mail.subject = f"[Test] {mail.subject}"
    background.add_task(emails.deliver, mail)
    return {"sent_to": user.email}


@router.post("/businesses/{business_id}/newsletters/{newsletter_id}/send", response_model=NewsletterOut)
def send(business_id: uuid.UUID, newsletter_id: uuid.UUID, user: CurrentUser, session: SessionDep, background: BackgroundTasks) -> Newsletter:
    """Sends it to everyone subscribed (or with its tag), once."""
    business = _admin(session, user, business_id)
    n = session.scalar(select(Newsletter).where(Newsletter.id == newsletter_id, Newsletter.business_id == business_id).with_for_update())
    if n is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Newsletter not found")
    if n.status == "sent":
        raise HTTPException(status.HTTP_409_CONFLICT, "This newsletter was sent already")
    audience = _audience(session, business_id, n.tag)
    if not audience:
        raise HTTPException(status.HTTP_409_CONFLICT, "Nobody to send to yet" + (f" with the tag {n.tag}" if n.tag else ""))
    mails = [_email(session, business, n, s.email, s.token) for s in audience]
    n.status, n.recipients, n.sent_at, n.sent_by = "sent", len(mails), datetime.now(UTC), user.email
    session.commit()
    for m in mails:
        background.add_task(emails.deliver, m)
    return n
