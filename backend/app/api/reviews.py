"""Reviews: customers review what they bought (from the emailed link), stores show them, the team
replies. Hiding a review is only for spam, abuse, private details or off-topic posts: hiding honest
negative reviews isn't allowed (the FTC's rule on consumer reviews), so the reasons are fixed."""

import secrets
import uuid
from datetime import UTC, datetime
from typing import Annotated, Literal

from fastapi import APIRouter, BackgroundTasks, Depends, Header, HTTPException, Query, status
from pydantic import BaseModel, ConfigDict, Field
from sqlalchemy import select
from sqlalchemy.orm import Session

from app import emails, reviews
from app.auth import CurrentUser, require_member
from app.config import get_settings
from app.db import get_session, use_tenant
from app.hosts import business_for_host, require_module
from app.models import Business, BusinessModule, Review, ReviewRequest
from app.schemas import URL_PATTERN

router = APIRouter(tags=["reviews"])
SessionDep = Annotated[Session, Depends(get_session)]
HostQuery = Annotated[str, Query(max_length=253)]
SubjectKind = Literal["product", "tour", "event", "service", "business", "rental"]
HideReason = Literal["spam", "abuse", "private_info", "off_topic"]


class PublicReview(BaseModel):
    id: uuid.UUID
    subject_kind: str
    subject_name: str
    rating: int
    body: str
    display_name: str
    reply: str | None
    replied_at: datetime | None
    created_at: datetime


class ReviewList(BaseModel):
    average: float
    count: int
    stars: dict[int, int]
    reviews: list[PublicReview]


class TeamReview(PublicReview):
    model_config = ConfigDict(from_attributes=True)
    email: str
    subject_id: uuid.UUID | None
    status: str
    hidden_reason: str | None


class TeamPage(BaseModel):
    average: float
    count: int
    stars: dict[int, int]
    requests_sent: int
    google_review_url: str | None
    reviews: list[TeamReview]


class RequestPage(BaseModel):
    store: str
    name: str
    subjects: list[dict]
    done: bool


class Rating(BaseModel):
    index: int = Field(ge=0, le=100)
    rating: int = Field(ge=1, le=5)
    body: str = Field(default="", max_length=2000)


class ReviewIn(BaseModel):
    ratings: list[Rating] = Field(min_length=1, max_length=50)


class Submitted(BaseModel):
    google_review_url: str | None  # invite happy customers to share it on Google too


class ReplyIn(BaseModel):
    reply: str | None = Field(default=None, max_length=2000)


class HideIn(BaseModel):
    reason: HideReason


class SettingsIn(BaseModel):
    google_review_url: str | None = Field(default=None, max_length=500, pattern=URL_PATTERN)


def _public(r: Review) -> PublicReview:
    return PublicReview(id=r.id, subject_kind=r.subject_kind, subject_name=r.subject_name, rating=r.rating, body=r.body,
                        display_name=r.display_name, reply=r.reply, replied_at=r.replied_at, created_at=r.created_at)


# ---------- Store ----------

def _store(session: Session, host: str) -> Business:
    business, _ = business_for_host(session, host)
    require_module(session, business, "reviews")
    return business


def _request(session: Session, business: Business, token: str) -> ReviewRequest:
    req = session.scalar(select(ReviewRequest).where(ReviewRequest.business_id == business.id, ReviewRequest.token == token))
    if req is None or not secrets.compare_digest(req.token, token):
        raise HTTPException(status.HTTP_404_NOT_FOUND, "This review link isn't valid")
    return req


@router.get("/shop/review-requests/{token}", response_model=RequestPage)
def review_page(token: str, session: SessionDep, host: HostQuery) -> RequestPage:
    """What the customer is asked to review (from the link in their email)."""
    business = _store(session, host)
    req = _request(session, business, token)
    return RequestPage(store=business.name, name=req.name, subjects=req.subjects, done=req.used_at is not None)


@router.post("/shop/review-requests/{token}", response_model=Submitted)
def submit(token: str, data: ReviewIn, session: SessionDep, host: HostQuery, background: BackgroundTasks) -> Submitted:
    """Saves the customer's reviews (once per purchase). They're published straight away."""
    business = _store(session, host)
    req = session.scalar(select(ReviewRequest).where(ReviewRequest.business_id == business.id, ReviewRequest.token == token).with_for_update())
    if req is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "This review link isn't valid")
    if req.used_at is not None:
        raise HTTPException(status.HTTP_409_CONFLICT, "You've already reviewed this. Thank you!")
    picked = {r.index: r for r in data.ratings}
    if any(i >= len(req.subjects) for i in picked):
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, "Please review the items in your order")
    saved = []
    for i, r in sorted(picked.items()):
        s = req.subjects[i]
        saved.append(Review(business_id=business.id, request_id=req.id, subject_kind=s["kind"], subject_id=uuid.UUID(s["id"]) if s.get("id") else None,
                            subject_name=s["name"], rating=r.rating, body=r.body.strip(), display_name=reviews.display_name(req.name), email=req.email))
    session.add_all(saved)
    req.used_at = datetime.now(UTC)
    session.commit()
    if team := emails.team_emails(session, business.id):
        dashboard = f"{get_settings().dashboard_url}/dashboard/{business.id}/reviews"
        background.add_task(emails.deliver, emails.new_review_alert(business.name, dashboard, [(r.subject_name, r.rating, r.body) for r in saved],
                                                                    reviews.display_name(req.name), team))
    happy = sum(r.rating for r in saved) / len(saved) >= 4
    return Submitted(google_review_url=business.google_review_url if happy else None)


@router.get("/shop/reviews", response_model=ReviewList)
def store_reviews(
    session: SessionDep, host: HostQuery, kind: SubjectKind | None = None, id: uuid.UUID | None = None,  # noqa: A002
    limit: Annotated[int, Query(ge=1, le=100)] = 20, offset: Annotated[int, Query(ge=0)] = 0,
) -> ReviewList:
    """Published reviews, newest first: for one product/tour/event/service, or the whole store."""
    business = _store(session, host)
    q = select(Review).where(Review.business_id == business.id, Review.status == "published")
    if kind:
        q = q.where(Review.subject_kind == kind)
    if id:
        q = q.where(Review.subject_id == id)
    avg, count, stars = reviews.summary(session, business.id, kind, id)
    found = session.scalars(q.order_by(Review.created_at.desc()).offset(offset).limit(limit))
    return ReviewList(average=avg, count=count, stars=stars, reviews=[_public(r) for r in found])


# ---------- Dashboard ----------

def _review(session: Session, business_id: uuid.UUID, review_id: uuid.UUID) -> Review:
    r = session.scalar(select(Review).where(Review.id == review_id, Review.business_id == business_id))
    if r is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Review not found")
    return r


def _team(r: Review) -> TeamReview:
    return TeamReview(**_public(r).model_dump(), email=r.email, subject_id=r.subject_id, status=r.status, hidden_reason=r.hidden_reason)


@router.get("/businesses/{business_id}/reviews", response_model=TeamPage)
def team_reviews(
    business_id: uuid.UUID, user: CurrentUser, session: SessionDep,
    rating: Annotated[int | None, Query(ge=1, le=5)] = None, show: Literal["all", "published", "hidden", "unanswered"] = "all",
) -> TeamPage:
    """All reviews, newest first. Opening this also sends any review requests that are due."""
    require_member(session, user, business_id)
    business = session.get(Business, business_id)
    assert business is not None
    reviews.sweep(session, business)
    q = select(Review).where(Review.business_id == business_id)
    if rating:
        q = q.where(Review.rating == rating)
    if show in ("published", "hidden"):
        q = q.where(Review.status == show)
    elif show == "unanswered":
        q = q.where(Review.reply.is_(None), Review.status == "published")
    avg, count, stars = reviews.summary(session, business_id)
    sent = len(session.scalars(select(ReviewRequest.id).where(ReviewRequest.business_id == business_id)).all())
    found = session.scalars(q.order_by(Review.created_at.desc()).limit(500))
    return TeamPage(average=avg, count=count, stars=stars, requests_sent=sent, google_review_url=business.google_review_url, reviews=[_team(r) for r in found])


@router.post("/businesses/{business_id}/reviews/{review_id}/reply", response_model=TeamReview)
def reply(business_id: uuid.UUID, review_id: uuid.UUID, data: ReplyIn, user: CurrentUser, session: SessionDep) -> TeamReview:
    """A public reply under the review (empty removes it). Owners and admins."""
    require_member(session, user, business_id, minimum_role="admin")
    r = _review(session, business_id, review_id)
    text = (data.reply or "").strip()
    r.reply, r.replied_at = (text, datetime.now(UTC)) if text else (None, None)
    session.commit()
    return _team(r)


@router.post("/businesses/{business_id}/reviews/{review_id}/hide", response_model=TeamReview)
def hide(business_id: uuid.UUID, review_id: uuid.UUID, data: HideIn, user: CurrentUser, session: SessionDep) -> TeamReview:
    """Hides a review for one of the allowed reasons (spam, abuse, private details, off-topic)."""
    require_member(session, user, business_id, minimum_role="admin")
    r = _review(session, business_id, review_id)
    r.status, r.hidden_reason = "hidden", data.reason
    session.commit()
    return _team(r)


@router.post("/businesses/{business_id}/reviews/{review_id}/show", response_model=TeamReview)
def show_again(business_id: uuid.UUID, review_id: uuid.UUID, user: CurrentUser, session: SessionDep) -> TeamReview:
    require_member(session, user, business_id, minimum_role="admin")
    r = _review(session, business_id, review_id)
    r.status, r.hidden_reason = "published", None
    session.commit()
    return _team(r)


@router.put("/businesses/{business_id}/review-settings", response_model=SettingsIn)
def review_settings(business_id: uuid.UUID, data: SettingsIn, user: CurrentUser, session: SessionDep) -> SettingsIn:
    """Where happy reviewers are invited to post on Google too (the business's Google review link)."""
    require_member(session, user, business_id, minimum_role="admin")
    business = session.get(Business, business_id)
    assert business is not None
    business.google_review_url = (data.google_review_url or "").strip() or None
    session.commit()
    return SettingsIn(google_review_url=business.google_review_url)


# ---------- Scheduled job ----------

@router.post("/cron/review-requests", include_in_schema=False)
def send_due_requests(session: SessionDep, x_cron_secret: Annotated[str | None, Header()] = None) -> dict:
    """Run every 15 minutes or so by a scheduler (e.g. Vercel Cron) with the CRON_SECRET header:
    sends review requests for every business with Reviews on."""
    secret = get_settings().cron_secret
    if not secret or not x_cron_secret or not secrets.compare_digest(secret, x_cron_secret):
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Not found")
    ids = list(session.scalars(select(BusinessModule.business_id).where(BusinessModule.module == "reviews", BusinessModule.enabled)))
    sent = 0
    for business_id in ids:
        session.rollback()
        use_tenant(session, business_id=business_id)
        business = session.get(Business, business_id)
        if business is not None and business.status == "active":
            sent += reviews.sweep(session, business)
    return {"businesses": len(ids), "sent": sent}
