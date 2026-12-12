"""Progress notes: after a lesson the teacher writes what was covered, how it went and what to practise.
Written from a booking (one-to-one lessons) or a class list row (courses and classes), or straight onto a
customer. Shared notes are emailed to the family and show in their store account, under the student."""

import uuid
from datetime import datetime
from typing import Annotated

from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException, Query, status
from pydantic import BaseModel, ConfigDict, EmailStr, Field
from sqlalchemy import select
from sqlalchemy.orm import Session

from app import emails
from app.auth import CurrentUser, CustomerEmail, require_member
from app.db import get_session
from app.hosts import business_for_host
from app.models import Booking, Business, Profile, ProgressNote, TicketOrder, TicketSession

router = APIRouter(tags=["progress notes"])
SessionDep = Annotated[Session, Depends(get_session)]
HostQuery = Annotated[str, Query(max_length=253)]


class NoteIn(BaseModel):
    booking_id: uuid.UUID | None = None  # write it on a lesson...
    order_id: uuid.UUID | None = None  # ...or a class list row...
    email: EmailStr | None = None  # ...or straight onto a customer
    profile_id: uuid.UUID | None = None  # which of their students (or children, pets...)
    student: str | None = Field(default=None, max_length=120)  # the name, when written straight onto a customer
    topic: str = Field(default="", max_length=200)  # "Fractions", "Scales in G"
    body: str = Field(default="", max_length=4000)  # how it went
    homework: str = Field(default="", max_length=1000)  # what to practise before next time
    shared: bool = True  # the family can see it (and gets an email)
    notify: bool = True


class NoteEdit(BaseModel):
    topic: str = Field(default="", max_length=200)
    body: str = Field(default="", max_length=4000)
    homework: str = Field(default="", max_length=1000)
    shared: bool = True


class NoteOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    email: str
    student: str
    profile_id: uuid.UUID | None
    booking_id: uuid.UUID | None
    order_id: uuid.UUID | None
    lesson_at: datetime | None
    topic: str
    body: str
    homework: str
    shared: bool
    notified: bool
    by_email: str | None
    created_at: datetime


def _empty(topic: str, body: str, homework: str) -> bool:
    return not (topic.strip() or body.strip() or homework.strip())


@router.get("/businesses/{business_id}/progress", response_model=list[NoteOut])
def notes(business_id: uuid.UUID, user: CurrentUser, session: SessionDep, email: Annotated[str | None, Query(max_length=320)] = None,
          booking_id: uuid.UUID | None = None, order_id: uuid.UUID | None = None, profile_id: uuid.UUID | None = None) -> list[ProgressNote]:
    """A student's notes, newest first: by customer, profile, lesson or class list row."""
    require_member(session, user, business_id)
    q = select(ProgressNote).where(ProgressNote.business_id == business_id)
    if email:
        q = q.where(ProgressNote.email == email.strip().lower())
    if booking_id:
        q = q.where(ProgressNote.booking_id == booking_id)
    if order_id:
        q = q.where(ProgressNote.order_id == order_id)
    if profile_id:
        q = q.where(ProgressNote.profile_id == profile_id)
    if not (email or booking_id or order_id or profile_id):
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, "Say whose notes")
    return list(session.scalars(q.order_by(ProgressNote.created_at.desc()).limit(200)))


@router.post("/businesses/{business_id}/progress", response_model=NoteOut, status_code=status.HTTP_201_CREATED)
def write(business_id: uuid.UUID, data: NoteIn, user: CurrentUser, session: SessionDep, background: BackgroundTasks) -> ProgressNote:
    require_member(session, user, business_id)
    if _empty(data.topic, data.body, data.homework):
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, "Write something first")
    business = session.get(Business, business_id)
    email, name, profile_id, lesson_at = None, None, data.profile_id, None
    if data.booking_id:
        b = session.scalar(select(Booking).where(Booking.id == data.booking_id, Booking.business_id == business_id))
        if b is None:
            raise HTTPException(status.HTTP_404_NOT_FOUND, "Booking not found")
        email, name, profile_id, lesson_at = b.email, b.name, profile_id or b.profile_id, b.starts_at
    elif data.order_id:
        o = session.scalar(select(TicketOrder).where(TicketOrder.id == data.order_id, TicketOrder.business_id == business_id))
        if o is None:
            raise HTTPException(status.HTTP_404_NOT_FOUND, "Not found")
        s = session.get(TicketSession, o.session_id)
        email, name, lesson_at = o.email, o.name, s.starts_at if s else None
    elif data.email:
        email = str(data.email)
    if not email:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, "Pick a lesson or a customer")
    student = name or (data.student or "").strip() or email
    if profile_id:
        p = session.scalar(select(Profile).where(Profile.id == profile_id, Profile.business_id == business_id))
        if p is None or p.email != email.lower():
            raise HTTPException(status.HTTP_404_NOT_FOUND, "Not found")
        student = p.name or student
    note = ProgressNote(business_id=business_id, email=email.lower(), student=student[:120], profile_id=profile_id, booking_id=data.booking_id,
                        order_id=data.order_id if not data.booking_id else None, lesson_at=lesson_at, topic=data.topic.strip(),
                        body=data.body.strip(), homework=data.homework.strip(), shared=data.shared, by_email=user.email,
                        notified=data.shared and data.notify)
    session.add(note)
    session.commit()
    if note.notified:
        link = f"{emails.store_url(session, business)}/account"  # type: ignore[arg-type]
        background.add_task(emails.deliver, emails.progress_note(business.name, note.email, name or "there", note.student,  # type: ignore[union-attr]
                                                                 note.topic, note.body, note.homework, link))
    return note


def _note(session: Session, business_id: uuid.UUID, note_id: uuid.UUID) -> ProgressNote:
    n = session.scalar(select(ProgressNote).where(ProgressNote.id == note_id, ProgressNote.business_id == business_id))
    if n is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Not found")
    return n


def _may_change(membership_role: str, user_email: str, n: ProgressNote) -> None:
    if n.by_email != user_email and membership_role not in ("owner", "admin"):
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Only the teacher who wrote it (or a manager) can change it")


@router.put("/businesses/{business_id}/progress/{note_id}", response_model=NoteOut)
def edit(business_id: uuid.UUID, note_id: uuid.UUID, data: NoteEdit, user: CurrentUser, session: SessionDep) -> ProgressNote:
    m = require_member(session, user, business_id)
    n = _note(session, business_id, note_id)
    _may_change(m.role, user.email, n)
    if _empty(data.topic, data.body, data.homework):
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, "Write something first")
    n.topic, n.body, n.homework, n.shared = data.topic.strip(), data.body.strip(), data.homework.strip(), data.shared
    session.commit()
    return n


@router.delete("/businesses/{business_id}/progress/{note_id}", status_code=status.HTTP_204_NO_CONTENT)
def remove(business_id: uuid.UUID, note_id: uuid.UUID, user: CurrentUser, session: SessionDep) -> None:
    m = require_member(session, user, business_id)
    n = _note(session, business_id, note_id)
    _may_change(m.role, user.email, n)
    session.delete(n)
    session.commit()


class SharedNote(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    student: str
    profile_id: uuid.UUID | None
    lesson_at: datetime | None
    topic: str
    body: str
    homework: str
    created_at: datetime


@router.get("/shop/progress", response_model=list[SharedNote])
def mine(session: SessionDep, host: HostQuery, email: CustomerEmail) -> list[ProgressNote]:
    """The signed-in customer's shared notes, newest first."""
    business, _ = business_for_host(session, host)
    return list(session.scalars(select(ProgressNote).where(ProgressNote.business_id == business.id, ProgressNote.email == email.lower(),
                                                           ProgressNote.shared.is_(True)).order_by(ProgressNote.created_at.desc()).limit(200)))
