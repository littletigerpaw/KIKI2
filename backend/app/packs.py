"""Class packs: credits a customer buys ahead ("10 classes for $150") and spends one per person
or ticket on the classes, services, events or tours the pack covers.

A pack belongs to a customer account (unlike a gift card, it can't be passed around by code).
Every change to its credits is a PackEntry, so the whole history can be shown. Spending locks
the pack, so two bookings at once can't use the same credit. A cancelled booking puts its
credits back once (`give_back`), even if the pack has since expired, so the customer can see them;
an expired pack just can't be used.
"""

import uuid
from datetime import UTC, datetime, timedelta

from fastapi import HTTPException, status
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models import Pack, PackEntry, PackPlan

KINDS = ("service", "event", "tour")


def covers(rules: list[dict], kind: str, subject_id: uuid.UUID | None) -> bool:
    """Does a pack with these rules cover this class/service, event or tour?"""
    return any(r.get("kind") == kind and (r.get("id") is None or (subject_id and r.get("id") == str(subject_id))) for r in rules or [])


def usable(pack: Pack, now: datetime | None = None) -> bool:
    now = now or datetime.now(UTC)
    return pack.status == "active" and pack.credits_left > 0 and (pack.expires_at is None or pack.expires_at > now)


def customer_packs(session: Session, business_id: uuid.UUID, customer_id: uuid.UUID) -> list[Pack]:
    return list(session.scalars(select(Pack).where(Pack.business_id == business_id, Pack.customer_id == customer_id).order_by(Pack.created_at.desc())))


def for_use(session: Session, business_id: uuid.UUID, customer_id: uuid.UUID, kind: str, subject_id: uuid.UUID | None) -> list[Pack]:
    """The customer's packs that can pay for this right now, the one expiring soonest first."""
    found = [p for p in customer_packs(session, business_id, customer_id) if usable(p) and covers(p.applies_to, kind, subject_id)]
    return sorted(found, key=lambda p: p.expires_at or datetime.max.replace(tzinfo=UTC))


def _entry(session: Session, pack: Pack, credits: int, kind: str, ref: str | None, label: str | None = None, by: str | None = None) -> PackEntry:
    pack.credits_left += credits
    entry = PackEntry(business_id=pack.business_id, pack_id=pack.id, credits=credits, kind=kind, ref=ref, label=label,
                      credits_after=pack.credits_left, by_email=by)
    session.add(entry)
    return entry


def issue(session: Session, business_id: uuid.UUID, plan: PackPlan, *, customer_id: uuid.UUID | None, name: str, email: str,
          source: str, ref: str, by: str | None = None) -> Pack:
    """A new pack from this plan (bought on the store, or given by the team)."""
    expires = datetime.now(UTC) + timedelta(days=plan.expires_days) if plan.expires_days else None
    pack = Pack(business_id=business_id, plan_id=plan.id, name=plan.name, customer_id=customer_id, holder_name=name, holder_email=email.lower(),
                credits_total=plan.credits, credits_left=0, applies_to=plan.applies_to, expires_at=expires,
                price_cents=plan.price_cents if source == "sold" else 0, source=source, status="active")
    session.add(pack)
    session.flush()
    _entry(session, pack, plan.credits, "issue", ref, by=by)
    return pack


def use(session: Session, business_id: uuid.UUID, customer_id: uuid.UUID | None, pack_id: uuid.UUID, kind: str,
        subject_id: uuid.UUID | None, credits: int, label: str) -> tuple[Pack, PackEntry]:
    """Spends credits (inside the booking's transaction). The entry's `ref` is set once the booking exists."""
    pack = session.scalar(select(Pack).where(Pack.id == pack_id, Pack.business_id == business_id).with_for_update())
    if pack is None or customer_id is None or pack.customer_id != customer_id:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "We couldn't find that class pack on your account")
    if pack.status != "active":
        raise HTTPException(status.HTTP_409_CONFLICT, "This class pack can't be used. Please contact the studio.")
    if pack.expires_at is not None and pack.expires_at <= datetime.now(UTC):
        raise HTTPException(status.HTTP_409_CONFLICT, "This class pack has expired")
    if not covers(pack.applies_to, kind, subject_id):
        raise HTTPException(status.HTTP_409_CONFLICT, "This class pack can't be used for this")
    if pack.credits_left < credits:
        left = pack.credits_left
        raise HTTPException(status.HTTP_409_CONFLICT, f"Your class pack has {left} {'credit' if left == 1 else 'credits'} left and this needs {credits}")
    return pack, _entry(session, pack, -credits, "use", None, label)


def give_back(session: Session, pack_id: uuid.UUID | None, credits: int, ref: str, label: str | None = None) -> None:
    """Puts a cancelled booking's credits back (once per booking)."""
    if not pack_id or credits <= 0:
        return
    if session.scalar(select(PackEntry.id).where(PackEntry.pack_id == pack_id, PackEntry.kind == "return", PackEntry.ref == ref)):
        return
    pack = session.scalar(select(Pack).where(Pack.id == pack_id).with_for_update())
    if pack is not None:
        _entry(session, pack, credits, "return", ref, label)


def adjust(session: Session, pack: Pack, credits: int, kind: str, label: str | None, by: str) -> None:
    """Team changes: use credits at the counter (negative) or correct the count."""
    if pack.credits_left + credits < 0:
        raise HTTPException(status.HTTP_409_CONFLICT, f"The pack only has {pack.credits_left} left")
    _entry(session, pack, credits, kind, "In person" if kind == "use" else None, label, by)
