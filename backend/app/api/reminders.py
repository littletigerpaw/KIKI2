"""Reminders: each business's timing, what was sent, and the scheduled job that sends everything
that's due (reminders and review requests)."""

import secrets
import uuid
from datetime import datetime
from typing import Annotated, Callable

from fastapi import APIRouter, Depends, Header, HTTPException, status
from pydantic import BaseModel, ConfigDict, Field
from sqlalchemy import select
from sqlalchemy.orm import Session

from app import books, carts, loyalty, ops, platform_stats, payments, reminders, reviews, stock_alerts, waitlist
from app.api import documents
from app.auth import CurrentUser, require_member
from app.config import get_settings
from app.db import get_session, use_tenant
from app.models import Business, BusinessModule, ReminderLog, StripeAccount

router = APIRouter(tags=["reminders"])
SessionDep = Annotated[Session, Depends(get_session)]


class ReminderSettings(BaseModel):
    email_hours: list[Annotated[int, Field(ge=1, le=reminders.MAX_LEAD)]] = Field(default=[24], max_length=3)
    sms_hours: list[Annotated[int, Field(ge=1, le=reminders.MAX_LEAD)]] = Field(default=[2], max_length=2)


class SettingsOut(ReminderSettings):
    texting_live: bool  # texts really go out (Twilio is set up); otherwise they're saved in the outbox


class LogOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    source_kind: str
    channel: str
    lead_hours: int
    sent_to: str
    label: str
    sent_at: datetime


def _business(session: Session, business_id: uuid.UUID) -> Business:
    business = session.get(Business, business_id)
    if business is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Business not found")
    return business


def _out(business: Business) -> SettingsOut:
    email_hours, sms_hours = reminders.settings(business)
    return SettingsOut(email_hours=email_hours, sms_hours=sms_hours, texting_live=get_settings().sms_mode == "twilio")


@router.get("/businesses/{business_id}/reminder-settings", response_model=SettingsOut)
def get_settings_(business_id: uuid.UUID, user: CurrentUser, session: SessionDep) -> SettingsOut:
    require_member(session, user, business_id)
    return _out(_business(session, business_id))


@router.put("/businesses/{business_id}/reminder-settings", response_model=SettingsOut)
def put_settings(business_id: uuid.UUID, data: ReminderSettings, user: CurrentUser, session: SessionDep) -> SettingsOut:
    """How many hours before to remind by email and by text (empty = off). Owners and admins."""
    require_member(session, user, business_id, minimum_role="admin")
    business = _business(session, business_id)
    business.reminder_settings = {"email_hours": sorted(set(data.email_hours), reverse=True), "sms_hours": sorted(set(data.sms_hours), reverse=True)}
    session.commit()
    return _out(business)


@router.get("/businesses/{business_id}/reminders", response_model=list[LogOut])
def sent(business_id: uuid.UUID, user: CurrentUser, session: SessionDep) -> list[ReminderLog]:
    """Reminders sent recently (sending any that are due first)."""
    require_member(session, user, business_id)
    reminders.sweep(session, _business(session, business_id))
    return list(session.scalars(select(ReminderLog).where(ReminderLog.business_id == business_id, ReminderLog.sent_to != "(skipped)")
                                .order_by(ReminderLog.sent_at.desc()).limit(200)))


# ---------- The scheduled job ----------

def _check(secret: str | None) -> None:
    expected = get_settings().cron_secret
    if not expected or not secret or not secrets.compare_digest(expected, secret):
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Not found")


def _each(session: Session, module: str, fn: Callable[[Session, Business], int]) -> tuple[int, int]:
    """Runs fn for every active business with this module on (switching to each one in turn)."""
    ids = list(session.scalars(select(BusinessModule.business_id).where(BusinessModule.module == module, BusinessModule.enabled)))
    done = 0
    for business_id in ids:
        session.rollback()
        use_tenant(session, business_id=business_id)
        business = session.get(Business, business_id)
        if business is not None and business.status == "active":
            done += fn(session, business)
    return len(ids), done


@router.post("/cron/reminders", include_in_schema=False)
def cron_reminders(session: SessionDep, x_cron_secret: Annotated[str | None, Header()] = None) -> dict:
    _check(x_cron_secret)
    businesses, sent_count = _each(session, "reminders", reminders.sweep)
    return {"businesses": businesses, "sent": sent_count}


def _release_abandoned(session: Session) -> int:
    """Releases abandoned card holds at every business that takes card payments."""
    ids = list(session.scalars(select(StripeAccount.business_id)))
    released = 0
    for business_id in ids:
        session.rollback()
        use_tenant(session, business_id=business_id)
        business = session.get(Business, business_id)
        if business is not None:
            released += payments.cleanup(session, business)
    return released


def _monthly_records(session: Session) -> int:
    """Makes any missing monthly records archive (finished months only; nothing to do most of the time)."""
    made = 0
    for business_id in list(session.scalars(select(Business.id).where(Business.status == "active"))):
        session.rollback()
        use_tenant(session, business_id=business_id)
        business = session.get(Business, business_id)
        if business is not None:
            made += books.sweep(session, business)
    return made


@router.post("/cron/run", include_in_schema=False)
def cron_all(session: SessionDep, x_cron_secret: Annotated[str | None, Header()] = None) -> dict:
    """Everything that's due: reminders, review requests, releasing abandoned card holds and waitlist offers.
    Schedule this every 15 minutes."""
    _check(x_cron_secret)
    return ops.run_jobs(session, JOBS, "schedule").results


# Every scheduled job: name -> run it for every business that uses it (returns how many things it did).
JOBS: dict[str, Callable[[Session], int]] = {
    "reminders": lambda s: _each(s, "reminders", reminders.sweep)[1],
    "review_requests": lambda s: _each(s, "reviews", reviews.sweep)[1],
    "released_payments": _release_abandoned,
    "waitlist_offers": lambda s: _each(s, "waitlist", waitlist.sweep)[1],
    "loyalty_rewards": lambda s: _each(s, "loyalty", loyalty.sweep)[1],
    "cart_reminders": lambda s: _each(s, "products", carts.sweep)[1],
    "back_in_stock": lambda s: _each(s, "products", stock_alerts.sweep)[1],
    "repeat_invoices": lambda s: _each(s, "invoices", documents.send_repeats)[1],
    "monthly_records": _monthly_records,  # each finished month's books archive, for every active business
    "growth_snapshot": lambda s: platform_stats.snapshot(s),  # once a day: KIKI's totals for the admin's growth charts
}

