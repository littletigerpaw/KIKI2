"""The customer book: everyone who has bought, booked or signed up at a business (by email, so
guests count too), with what they've spent, their history across every module, and the team's
private notes and tags."""

import uuid
from dataclasses import dataclass
from datetime import datetime
from typing import Annotated, Literal

from fastapi import APIRouter, Depends, HTTPException, Query, status
from pydantic import BaseModel, EmailStr, Field, field_validator
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app import privacy
from app.auth import CurrentUser, require_member
from app.db import get_session
from app.models import (
    Booking, Customer, CustomerNote, Document, EmailSubscriber, MemberVisit, FoodOrder, GiftCard, Member, MemberPlan, Order, Pack, Rental, TicketOrder,
)

router = APIRouter(prefix="/businesses/{business_id}/people", tags=["customers"])
SessionDep = Annotated[Session, Depends(get_session)]


@dataclass
class Act:
    source: str  # online | pos | food | tickets | rentals | bookings | packs | gift_cards | invoices | membership | account
    at: datetime
    title: str
    cents: int  # counted as spent (0 when cancelled, unpaid, or paid with pack credits)
    status: str
    email: str
    name: str
    phone: str | None
    page: str  # dashboard page it's managed on


def _acts(session: Session, business_id: uuid.UUID, email: str | None = None) -> list[Act]:
    """Everything people did, newest first. With `email`, just that person."""
    def mine(col):  # noqa: ANN001, ANN202
        return [func.lower(col) == email] if email else []

    out: list[Act] = []
    for o in session.scalars(select(Order).where(Order.business_id == business_id, Order.status != "pending", *mine(Order.email))):
        pos = o.source == "pos"
        out.append(Act("pos" if pos else "online", o.created_at, f"Order #{o.number}{' (in store)' if pos else ''}",
                       0 if o.status == "cancelled" else o.total_cents - o.gift_cents, o.status, o.email, o.name, None, "orders"))
    for f in session.scalars(select(FoodOrder).where(FoodOrder.business_id == business_id, *mine(FoodOrder.email))):
        out.append(Act("food", f.created_at, f"Food order #{f.number} ({f.kind})", 0 if f.status == "cancelled" else f.total_cents - f.gift_cents,
                       f.status, f.email, f.name, f.phone, "kitchen"))
    for t in session.scalars(select(TicketOrder).where(TicketOrder.business_id == business_id, *mine(TicketOrder.email))):
        out.append(Act("tickets", t.created_at, f"{t.parent_name} × {t.quantity}", t.total_cents - t.gift_cents if t.status == "confirmed" else 0,
                       t.status, t.email, t.name, t.phone, "events" if t.kind == "event" else "tours"))
    for r in session.scalars(select(Rental).where(Rental.business_id == business_id, *mine(Rental.email))):
        out.append(Act("rentals", r.created_at, f"{r.item_name} rental #{r.number}", 0 if r.status == "cancelled" else r.total_cents - r.gift_cents,
                       r.status, r.email, r.name, r.phone, "rentals"))
    for b in session.scalars(select(Booking).where(Booking.business_id == business_id, Booking.email != "", *mine(Booking.email))):
        paid = b.status in ("confirmed", "completed") and not b.pack_credits
        kept = b.paid_cents - b.refunded_cents  # a no-show's deposit, say
        if b.settled_order_id:  # paid at the Register: that sale is in their history already
            spent = max(kept, 0)
        else:
            spent = kept + b.visit_paid_cents + b.tip_cents if b.checked_out_at else b.price_cents if paid else max(kept, 0)
        out.append(Act("bookings", b.starts_at, b.service_name + (" (class pack)" if b.pack_credits else ""), spent,
                       b.status, b.email, b.name, b.phone, "bookings"))
    for p in session.scalars(select(Pack).where(Pack.business_id == business_id, *mine(Pack.holder_email))):
        out.append(Act("packs", p.created_at, p.name, p.price_cents if p.source == "sold" else 0, p.status, p.holder_email, p.holder_name, None, "packs"))
    for g in session.scalars(select(GiftCard).where(GiftCard.business_id == business_id, GiftCard.purchaser_email.is_not(None), *mine(GiftCard.purchaser_email))):
        out.append(Act("gift_cards", g.created_at, "Gift card", g.initial_cents if g.source == "sold" else 0, g.status,
                       g.purchaser_email or "", g.purchaser_name or "", None, "gift-cards"))
    for d in session.scalars(select(Document).where(Document.business_id == business_id, Document.status != "draft", *mine(Document.customer_email))):
        label = f"{'Invoice' if d.kind == 'invoice' else 'Quote'} #{d.number}{f': {d.title}' if d.title else ''}"
        out.append(Act("invoices", d.paid_at or d.created_at, label, d.total_cents if d.paid_at else 0, "paid" if d.paid_at else d.status,
                       d.customer_email, d.customer_name, None, "invoices"))
    for m, plan in session.execute(select(Member, MemberPlan.name).join(MemberPlan, MemberPlan.id == Member.plan_id)
                                   .where(Member.business_id == business_id, *mine(Member.email))):
        out.append(Act("membership", m.created_at, f"{plan} membership", 0, m.status, m.email, m.name, None, "memberships"))
    for v, m in session.execute(select(MemberVisit, Member).join(Member, Member.id == MemberVisit.member_id)
                                .where(MemberVisit.business_id == business_id, *mine(Member.email)).order_by(MemberVisit.checked_in_at.desc()).limit(2000)):
        out.append(Act("visit", v.checked_in_at, "Checked in", 0, "done", m.email, m.name, None, "check-in"))
    for c in session.scalars(select(Customer).where(Customer.business_id == business_id, *mine(Customer.email))):
        out.append(Act("account", c.created_at, "Created an account", 0, "active", c.email, c.display_name, None, ""))
    out.sort(key=lambda a: a.at, reverse=True)
    return out


class Person(BaseModel):
    email: str
    name: str
    phone: str | None
    has_account: bool
    spent_cents: int
    visits: int  # purchases and bookings that counted
    first_seen: datetime
    last_seen: datetime
    sources: list[str]
    tags: list[str]


def _people(acts: list[Act], notes: dict[str, CustomerNote]) -> list[Person]:
    by: dict[str, list[Act]] = {}
    for a in acts:
        if a.email:
            by.setdefault(a.email.lower(), []).append(a)
    out = []
    for email, mine in by.items():  # newest first
        n = notes.get(email)
        out.append(Person(
            email=email, name=next((a.name for a in mine if a.name), email.split("@")[0]), phone=next((a.phone for a in mine if a.phone), None),
            has_account=any(a.source == "account" for a in mine), spent_cents=sum(a.cents for a in mine),
            visits=sum(1 for a in mine if a.cents > 0 or a.source == "visit" or (a.source == "bookings" and a.status in ("confirmed", "completed"))),
            first_seen=min(a.at for a in mine), last_seen=max(a.at for a in mine), sources=sorted({a.source for a in mine} - {"account", "visit"}), tags=n.tags if n else [],
        ))
    return out


def _notes(session: Session, business_id: uuid.UUID) -> dict[str, CustomerNote]:
    return {n.email: n for n in session.scalars(select(CustomerNote).where(CustomerNote.business_id == business_id))}


class PeoplePage(BaseModel):
    people: list[Person]
    total: int  # matching, before the limit
    tags: list[str]  # every tag in use, for filtering


@router.get("", response_model=PeoplePage)
def people(business_id: uuid.UUID, user: CurrentUser, session: SessionDep,
           q: Annotated[str, Query(max_length=100)] = "", tag: Annotated[str, Query(max_length=30)] = "",
           sort: Literal["recent", "spent", "visits", "name"] = "recent", limit: Annotated[int, Query(ge=1, le=500)] = 200) -> PeoplePage:
    """Everyone who has bought, booked or signed up. Search by name, email or phone."""
    require_member(session, user, business_id)
    notes = _notes(session, business_id)
    everyone = _people(_acts(session, business_id), notes)
    needle = q.strip().lower()
    found = [p for p in everyone if (not needle or needle in p.email or needle in p.name.lower() or (p.phone and needle in p.phone))
             and (not tag or tag in p.tags)]
    key = {"recent": lambda p: p.last_seen, "spent": lambda p: p.spent_cents, "visits": lambda p: p.visits, "name": lambda p: p.name.lower()}[sort]
    found.sort(key=key, reverse=sort != "name")
    return PeoplePage(people=found[:limit], total=len(found), tags=sorted({t for n in notes.values() for t in n.tags}))


class ActOut(BaseModel):
    source: str
    at: datetime
    title: str
    cents: int
    status: str
    page: str


class Detail(BaseModel):
    person: Person
    notes: str
    notes_updated_by: str | None
    no_shows: int
    subscribed: bool  # gets the business's newsletters
    pack_credits: int  # usable class pack credits
    memberships: list[str]  # active ones, e.g. "Unlimited monthly"
    history: list[ActOut]


def _email(raw: str) -> str:
    e = raw.strip().lower()
    if "@" not in e or len(e) > 320:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Customer not found")
    return e


@router.get("/{email}", response_model=Detail)
def person(business_id: uuid.UUID, email: str, user: CurrentUser, session: SessionDep) -> Detail:
    require_member(session, user, business_id)
    email = _email(email)
    acts = _acts(session, business_id, email)
    note = session.get(CustomerNote, (business_id, email))
    if not acts and note is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Customer not found")
    p = _people(acts, {email: note} if note else {})
    now = datetime.now().astimezone()
    packs = session.scalars(select(Pack).where(Pack.business_id == business_id, func.lower(Pack.holder_email) == email, Pack.status == "active"))
    return Detail(
        person=p[0] if p else Person(email=email, name=email.split("@")[0], phone=None, has_account=False, spent_cents=0, visits=0,
                                     first_seen=note.updated_at, last_seen=note.updated_at, sources=[], tags=note.tags if note else []),
        notes=note.notes if note else "", notes_updated_by=note.updated_by if note else None,
        no_shows=sum(1 for a in acts if a.source == "bookings" and a.status == "no_show"),
        subscribed=(sub := session.get(EmailSubscriber, (business_id, email))) is not None and sub.status == "subscribed",
        pack_credits=sum(k.credits_left for k in packs if k.expires_at is None or k.expires_at > now),
        memberships=[a.title.removesuffix(" membership") for a in acts if a.source == "membership" and a.status in ("active", "trialing", "past_due")],
        history=[ActOut(source=a.source, at=a.at, title=a.title, cents=a.cents, status=a.status, page=a.page) for a in acts[:200]],
    )


class NotesIn(BaseModel):
    notes: str = Field(default="", max_length=5000)
    tags: list[str] = Field(default=[], max_length=20)

    @field_validator("tags")
    @classmethod
    def _tags(cls, v: list[str]) -> list[str]:
        out: list[str] = []
        for t in v:
            t = " ".join(t.split())[:30]
            if t and t.lower() not in (x.lower() for x in out):
                out.append(t)
        return out


@router.put("/{email}/notes", response_model=Detail)
def save_notes(business_id: uuid.UUID, email: EmailStr, data: NotesIn, user: CurrentUser, session: SessionDep) -> Detail:
    """The team's private notes and tags (never shown to the customer). Anyone on the team."""
    require_member(session, user, business_id)
    email = _email(str(email))
    note = session.get(CustomerNote, (business_id, email)) or CustomerNote(business_id=business_id, email=email)
    note.notes, note.tags, note.updated_by = data.notes.strip(), data.tags, user.email
    session.add(note)
    session.commit()
    return person(business_id, email, user, session)



class Erased(BaseModel):
    records: int


@router.delete("/{email}", response_model=Erased)
def erase_person(business_id: uuid.UUID, email: str, user: CurrentUser, session: SessionDep) -> Erased:
    """Deletes a customer's personal data here (a privacy request). Owners only. Amounts stay for the
    books; signed waivers are kept as the legal record."""
    require_member(session, user, business_id, minimum_role="owner")
    return Erased(records=privacy.erase(session, business_id, _email(email)))
