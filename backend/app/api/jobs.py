"""Job tracking: a booking (a car in for repair, a suit at the tailor) moves through the business's steps,
and the customer follows along on a private tracking page, with an email (and a text, if they agreed)
at each step the team chooses to announce.

Settings live in businesses.module_rules["job_tracking"]: {"on": bool, "steps": [...]}. On by default
for auto businesses."""

import secrets
import uuid
from datetime import datetime
from typing import Annotated

from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException, Query, status
from pydantic import BaseModel, ConfigDict, Field, field_validator
from sqlalchemy import select
from sqlalchemy.orm import Session

from app import emails, profiles, sms
from app.auth import CurrentUser, require_member
from app.db import get_session
from app.hosts import business_for_host
from app.models import Booking, Business, JobUpdate, Profile

router = APIRouter(tags=["job tracking"])
SessionDep = Annotated[Session, Depends(get_session)]
HostQuery = Annotated[str, Query(max_length=253)]

DEFAULT_STEPS = {
    "auto": ["Checked in", "Inspecting", "Waiting for your approval", "Waiting on parts", "In progress", "Ready for pickup", "Picked up"],
}
GENERIC_STEPS = ["Received", "In progress", "Ready", "Collected"]


class Settings(BaseModel):
    on: bool = False
    steps: list[str] = Field(default_factory=lambda: list(GENERIC_STEPS), min_length=2, max_length=12)

    @field_validator("steps")
    @classmethod
    def _clean(cls, v: list[str]) -> list[str]:
        out = [s.strip()[:40] for s in v if s.strip()]
        if len({s.lower() for s in out}) != len(out):
            raise ValueError("Two steps have the same name")
        if len(out) < 2:
            raise ValueError("Add at least two steps")
        return out


def settings(business: Business) -> Settings:
    raw = (business.module_rules or {}).get("job_tracking")
    if raw is None:
        steps = DEFAULT_STEPS.get(business.industry)
        return Settings(on=steps is not None, steps=steps or list(GENERIC_STEPS))
    return Settings.model_validate(raw)


@router.get("/businesses/{business_id}/job-tracking", response_model=Settings)
def get_settings_(business_id: uuid.UUID, user: CurrentUser, session: SessionDep) -> Settings:
    require_member(session, user, business_id)
    return settings(session.get(Business, business_id))  # type: ignore[arg-type]


@router.put("/businesses/{business_id}/job-tracking", response_model=Settings)
def put_settings(business_id: uuid.UUID, data: Settings, user: CurrentUser, session: SessionDep) -> Settings:
    require_member(session, user, business_id, "admin")
    business = session.get(Business, business_id)
    business.module_rules = {**(business.module_rules or {}), "job_tracking": data.model_dump()}  # type: ignore[union-attr]
    session.commit()
    return data


class UpdateOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    status: str
    note: str | None
    created_at: datetime
    notified: bool = False


class Progress(BaseModel):
    steps: list[str]
    current: str | None
    updates: list[UpdateOut]
    track_url: str | None


def _track_url(session: Session, business: Business, b: Booking) -> str | None:
    return f"{emails.store_url(session, business)}/track/{b.track_token}" if b.track_token else None


def _progress(session: Session, business: Business, b: Booking) -> Progress:
    rows = session.scalars(select(JobUpdate).where(JobUpdate.booking_id == b.id).order_by(JobUpdate.created_at))
    return Progress(steps=settings(business).steps, current=b.job_status, updates=[UpdateOut.model_validate(u) for u in rows],
                    track_url=_track_url(session, business, b))


def _booking(session: Session, business_id: uuid.UUID, booking_id: uuid.UUID) -> Booking:
    b = session.scalar(select(Booking).where(Booking.id == booking_id, Booking.business_id == business_id))
    if b is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Booking not found")
    return b


@router.get("/businesses/{business_id}/bookings/{booking_id}/progress", response_model=Progress)
def progress(business_id: uuid.UUID, booking_id: uuid.UUID, user: CurrentUser, session: SessionDep) -> Progress:
    require_member(session, user, business_id)
    return _progress(session, session.get(Business, business_id), _booking(session, business_id, booking_id))  # type: ignore[arg-type]


class StepIn(BaseModel):
    status: str = Field(min_length=1, max_length=40)
    note: str | None = Field(default=None, max_length=1000)  # e.g. "Front brake pads worn: replacing them"
    notify: bool = True  # email (and text, if they agreed) the customer


@router.post("/businesses/{business_id}/bookings/{booking_id}/progress", response_model=Progress)
def move_on(business_id: uuid.UUID, booking_id: uuid.UUID, data: StepIn, user: CurrentUser, session: SessionDep,
            background: BackgroundTasks) -> Progress:
    """Moves the job to a step (any of the business's steps, forward or back) and tells the customer."""
    require_member(session, user, business_id)
    business = session.get(Business, business_id)
    s = settings(business)  # type: ignore[arg-type]
    if not s.on:
        raise HTTPException(status.HTTP_409_CONFLICT, "Turn on job tracking first")
    if data.status not in s.steps:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, "Pick one of your steps")
    b = _booking(session, business_id, booking_id)
    if b.status == "cancelled":
        raise HTTPException(status.HTTP_409_CONFLICT, "This booking was cancelled")
    if not b.track_token:
        b.track_token = secrets.token_urlsafe(18)
    b.job_status = data.status
    note = (data.note or "").strip() or None
    session.add(JobUpdate(business_id=business_id, booking_id=b.id, status=data.status, note=note, by_email=user.email, notified=data.notify))
    session.commit()
    if data.notify:
        link = _track_url(session, business, b)  # type: ignore[arg-type]
        what = _what(session, b)
        background.add_task(emails.deliver, emails.job_update(business.name, b.email, b.name, what, data.status, note, link))  # type: ignore[union-attr]
        phone = sms.normalize(b.phone) if b.sms_ok else None
        if phone:
            text = f"{business.name}: {what} is now “{data.status}”." + (f" {note}" if note else "") + f" Track it: {link}"  # type: ignore[union-attr]
            background.add_task(sms.send, phone, text[:600] + " Reply STOP to opt out.", business.name)  # type: ignore[union-attr]
    return _progress(session, business, b)  # type: ignore[arg-type]


def _what(session: Session, b: Booking) -> str:
    """What the customer calls it: their vehicle (or pet...), else the service."""
    if b.profile_id:
        p = session.get(Profile, b.profile_id)
        if p is not None:
            return f"Your {p.name}"
    return f"Your {b.service_name.lower()}"


class Tracking(BaseModel):
    business_name: str
    service_name: str
    what: str
    details: str | None  # the vehicle (or pet...) summary
    starts_at: datetime
    timezone: str
    steps: list[str]
    current: str | None
    updates: list[UpdateOut]
    photos: list[dict] = []  # the team's photos of the work


@router.get("/shop/track/{token}", response_model=Tracking)
def track(token: str, session: SessionDep, host: HostQuery) -> Tracking:
    """The customer's tracking page (whoever has the private link)."""
    business, _ = business_for_host(session, host)
    b = session.scalar(select(Booking).where(Booking.business_id == business.id, Booking.track_token == token)) if token else None
    if b is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "This link isn't valid")
    p = session.get(Profile, b.profile_id) if b.profile_id else None
    rows = session.scalars(select(JobUpdate).where(JobUpdate.booking_id == b.id).order_by(JobUpdate.created_at))
    return Tracking(business_name=business.name, service_name=b.service_name, what=_what(session, b),
                    details=profiles.summary(p.kind, p.name, p.details) if p else None, starts_at=b.starts_at, timezone=business.timezone,
                    steps=settings(business).steps, current=b.job_status, updates=[UpdateOut.model_validate(u) for u in rows],
                    photos=[{"url": p["url"], "caption": p.get("caption", ""), "at": p.get("at")} for p in b.photos or []])
