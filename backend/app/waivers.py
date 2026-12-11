"""Waivers & forms: which forms a purchase needs, its signing link, and who has signed.

A template applies to tours, events, services or membership plans (all of a kind, or specific
ones). When something that needs forms is bought, `offer` makes the purchase's signing link and
emails it. The whole group signs the same link, one person at a time, until everyone has.
"""

import secrets
import uuid
from datetime import datetime

from fastapi import BackgroundTasks
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app import emails
from app.models import Business, BusinessModule, WaiverLink, WaiverSignature, WaiverTemplate


def module_on(session: Session, business_id: uuid.UUID) -> bool:
    return bool(session.scalar(select(BusinessModule.enabled).where(BusinessModule.business_id == business_id, BusinessModule.module == "waivers")))


def required(session: Session, business_id: uuid.UUID, subject_kind: str, subject_id: uuid.UUID | None) -> list[WaiverTemplate]:
    """Active forms for this tour/event/service/plan (ones for all of that kind, or for this one)."""
    out = []
    for t in session.scalars(select(WaiverTemplate).where(WaiverTemplate.business_id == business_id, WaiverTemplate.active).order_by(WaiverTemplate.created_at)):
        for rule in t.applies_to or []:
            if rule.get("kind") == subject_kind and (rule.get("id") is None or (subject_id and rule.get("id") == str(subject_id))):
                out.append(t)
                break
    return out


def signed_count(session: Session, link: WaiverLink) -> int:
    """How many people have signed this link."""
    return session.scalar(select(func.count(func.distinct(WaiverSignature.person_id))).where(WaiverSignature.link_id == link.id)) or 0


def link_for(session: Session, business_id: uuid.UUID, source_kind: str, source_id: uuid.UUID) -> WaiverLink | None:
    return session.scalar(select(WaiverLink).where(WaiverLink.business_id == business_id, WaiverLink.source_kind == source_kind, WaiverLink.source_id == source_id))


def url(session: Session, business: Business, link: WaiverLink) -> str:
    return f"{emails.store_url(session, business)}/waiver/{link.token}"


def offer(
    session: Session, business: Business, background: BackgroundTasks | None, *, source_kind: str, source_id: uuid.UUID,
    subject_kind: str, subject_id: uuid.UUID | None, label: str, starts_at: datetime | None, needed: int, name: str, email: str,
) -> WaiverLink | None:
    """After a purchase: if it needs forms, makes its signing link and emails it. None if it doesn't."""
    if not module_on(session, business.id) or not required(session, business.id, subject_kind, subject_id):
        return None
    link = link_for(session, business.id, source_kind, source_id)
    if link is None:
        link = WaiverLink(business_id=business.id, source_kind=source_kind, source_id=source_id, subject_kind=subject_kind, subject_id=subject_id,
                          label=label[:200], starts_at=starts_at, needed=max(needed, 1), name=name, email=email.lower(), token=secrets.token_urlsafe(24))
        session.add(link)
        session.commit()
        if background is not None:
            background.add_task(emails.deliver, emails.waiver_request(business.name, link.email, link.name, link.label, url(session, business, link), link.needed))
    return link


def booking_counts(session: Session, booking_ids: list[uuid.UUID]) -> dict[uuid.UUID, tuple[int, int]]:
    """booking id -> (people who must sign, people who have), for bookings that need forms."""
    if not booking_ids:
        return {}
    links = {link_id: (source_id, needed) for link_id, source_id, needed in session.execute(
        select(WaiverLink.id, WaiverLink.source_id, WaiverLink.needed).where(WaiverLink.source_kind == "booking", WaiverLink.source_id.in_(booking_ids)))}
    if not links:
        return {}
    signed = dict(session.execute(select(WaiverSignature.link_id, func.count(func.distinct(WaiverSignature.person_id)))
                                  .where(WaiverSignature.link_id.in_(links)).group_by(WaiverSignature.link_id)).all())
    return {source_id: (needed, signed.get(link_id, 0)) for link_id, (source_id, needed) in links.items()}
