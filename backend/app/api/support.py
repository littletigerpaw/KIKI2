"""Help & support: a business's team asks KIKI for help from the dashboard; KIKI answers from
KIKI admin -> Support. Every reply is emailed to the other side.

Owners and admins see all of their business's requests; staff see the ones they sent."""

import uuid
from datetime import UTC, datetime
from html import escape
from typing import Annotated, Literal

from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException, status
from pydantic import BaseModel, ConfigDict, Field
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app import admins, emails
from app.api.admin import AdminUser, log
from app.auth import CurrentUser, require_member
from app.config import get_settings
from app.db import get_session
from app.models import Business, SupportMessage, SupportTicket, User

router = APIRouter(tags=["support"])
admin_router = APIRouter(prefix="/admin/support", tags=["platform admin"])
SessionDep = Annotated[Session, Depends(get_session)]

TOPICS = {"question": "A question", "problem": "Something isn't working", "billing": "Billing or my plan", "idea": "An idea or request"}


class MessageOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    side: str  # business | kiki
    author: str
    body: str
    internal: bool
    created_at: datetime


class TicketOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    number: int
    business_id: uuid.UUID
    business_name: str
    requester: str
    topic: str
    subject: str
    page: str | None
    status: str  # open | waiting | closed
    created_at: datetime
    updated_at: datetime
    closed_at: datetime | None
    messages: list[MessageOut] = []


class AdminTicketOut(TicketOut):
    assigned_to: str | None
    last_from: str | None = None  # who wrote last: business | kiki


def _out(session: Session, t: SupportTicket, model: type[TicketOut] = TicketOut, internal: bool = False) -> TicketOut:
    out = model.model_validate(t)
    q = select(SupportMessage).where(SupportMessage.ticket_id == t.id).order_by(SupportMessage.created_at)
    if not internal:
        q = q.where(SupportMessage.internal.is_(False))
    out.messages = [MessageOut.model_validate(m) for m in session.scalars(q)]
    if isinstance(out, AdminTicketOut):
        public = [m for m in out.messages if not m.internal]
        out.last_from = public[-1].side if public else None
    return out


# ---------- Emails ----------

def _admin_link(t: SupportTicket) -> str:
    return f"{get_settings().dashboard_url}/dashboard/admin#support"


def _to_kiki(session: Session, t: SupportTicket, heading: str, text: str) -> emails.Email:
    body = f'<p style="margin:0;color:#475569;white-space:pre-wrap">{escape(text)}</p>'
    return emails.Email(to=admins.emails_for(session, "support"), subject=f"[Support #{t.number}] {t.subject} – {t.business_name}",
                        html=emails._layout("KIKI", heading, body, _admin_link(t), "Open Support"), text=f"{text}\n\n{_admin_link(t)}",
                        kind="support_kiki", business=t.business_name)


def _to_business(t: SupportTicket, to: str, text: str, closed: bool = False) -> emails.Email:
    link = f"{get_settings().dashboard_url}/dashboard/{t.business_id}/help"
    heading = "Your request is closed" if closed else "KIKI support replied"
    body = emails._paragraphs(text) if text else ""
    if closed:
        body += '<p style="margin:0;color:#475569">If you still need help, reply in your dashboard and we\'ll pick it up again.</p>'
    return emails.Email(to=[to], subject=f"Re: {t.subject} [#{t.number}]", html=emails._layout("KIKI", heading, body, link, "See the conversation"),
                        text=f"{text}\n\n{link}", kind="support_reply", business=t.business_name)


# ---------- The business's side ----------

def _can_see(session: Session, user: User, business_id: uuid.UUID) -> tuple[bool, str]:
    m = require_member(session, user, business_id)
    return m.role != "staff", user.email


def _ticket(session: Session, user: User, business_id: uuid.UUID, ticket_id: uuid.UUID) -> SupportTicket:
    manager, email = _can_see(session, user, business_id)
    t = session.get(SupportTicket, ticket_id)
    if t is None or t.business_id != business_id or (not manager and t.requester != email):
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Request not found")
    return t


@router.get("/support-topics")
def topics() -> dict[str, str]:
    return TOPICS


@router.get("/businesses/{business_id}/support", response_model=list[TicketOut])
def my_tickets(business_id: uuid.UUID, user: CurrentUser, session: SessionDep) -> list[TicketOut]:
    manager, email = _can_see(session, user, business_id)
    q = select(SupportTicket).where(SupportTicket.business_id == business_id)
    if not manager:
        q = q.where(SupportTicket.requester == email)
    return [_out(session, t) for t in session.scalars(q.order_by(SupportTicket.status == "closed", SupportTicket.updated_at.desc()).limit(100))]


class TicketIn(BaseModel):
    topic: Literal["question", "problem", "billing", "idea"]
    subject: str = Field(min_length=3, max_length=200)
    body: str = Field(min_length=3, max_length=10000)
    page: str | None = Field(default=None, max_length=500)


@router.post("/businesses/{business_id}/support", response_model=TicketOut, status_code=status.HTTP_201_CREATED)
def ask_for_help(business_id: uuid.UUID, data: TicketIn, user: CurrentUser, session: SessionDep, background: BackgroundTasks) -> TicketOut:
    require_member(session, user, business_id)
    business = session.get(Business, business_id)
    t = SupportTicket(business_id=business_id, business_name=business.name if business else "?", requester=user.email,
                      topic=data.topic, subject=data.subject.strip(), page=(data.page or "").strip() or None, status="open")
    session.add(t)
    session.flush()
    session.add(SupportMessage(ticket_id=t.id, side="business", author=user.email, body=data.body.strip()))
    session.commit()
    background.add_task(emails.deliver, _to_kiki(session, t, f"New request: {TOPICS[t.topic]}", f"{user.email}:\n\n{data.body.strip()}"
                                                 + (f"\n\nPage: {t.page}" if t.page else "")))
    return _out(session, t)


class ReplyIn(BaseModel):
    body: str = Field(min_length=1, max_length=10000)


@router.post("/businesses/{business_id}/support/{ticket_id}/reply", response_model=TicketOut)
def business_reply(business_id: uuid.UUID, ticket_id: uuid.UUID, data: ReplyIn, user: CurrentUser, session: SessionDep,
                   background: BackgroundTasks) -> TicketOut:
    """Replying reopens a closed or waiting request."""
    t = _ticket(session, user, business_id, ticket_id)
    session.add(SupportMessage(ticket_id=t.id, side="business", author=user.email, body=data.body.strip()))
    t.status, t.closed_at, t.updated_at = "open", None, datetime.now(UTC)
    session.commit()
    background.add_task(emails.deliver, _to_kiki(session, t, "They replied", f"{user.email}:\n\n{data.body.strip()}"))
    return _out(session, t)


@router.post("/businesses/{business_id}/support/{ticket_id}/close", response_model=TicketOut)
def business_close(business_id: uuid.UUID, ticket_id: uuid.UUID, user: CurrentUser, session: SessionDep) -> TicketOut:
    """'It's sorted, thanks.'"""
    t = _ticket(session, user, business_id, ticket_id)
    t.status, t.closed_at, t.updated_at = "closed", datetime.now(UTC), datetime.now(UTC)
    session.add(SupportMessage(ticket_id=t.id, side="business", author=user.email, body="Marked it solved ✓"))
    session.commit()
    return _out(session, t)


# ---------- KIKI's side ----------

class Inbox(BaseModel):
    open: int
    waiting: int
    tickets: list[AdminTicketOut]


@admin_router.get("", response_model=Inbox)
def inbox(_: AdminUser, session: SessionDep, state: Literal["open", "waiting", "closed", "all"] = "open", business_id: uuid.UUID | None = None) -> Inbox:
    """Open requests oldest first (waiting longest at the top)."""
    q = select(SupportTicket)
    if state != "all":
        q = q.where(SupportTicket.status == state)
    if business_id:
        q = q.where(SupportTicket.business_id == business_id)
    q = q.order_by(SupportTicket.updated_at if state == "open" else SupportTicket.updated_at.desc()).limit(200)
    counts = dict(session.execute(select(SupportTicket.status, func.count()).group_by(SupportTicket.status)).all())
    return Inbox(open=counts.get("open", 0), waiting=counts.get("waiting", 0),
                 tickets=[_out(session, t, AdminTicketOut, internal=True) for t in session.scalars(q)])


class AdminReplyIn(BaseModel):
    body: str = Field(default="", max_length=10000)
    internal: bool = False  # a note for KIKI only
    then: Literal["waiting", "closed", "open"] | None = None  # set the status afterwards (default: waiting for a reply)
    assigned_to: str | None = Field(default=None, max_length=320)


@admin_router.post("/{ticket_id}", response_model=AdminTicketOut)
def answer(ticket_id: uuid.UUID, data: AdminReplyIn, admin: AdminUser, session: SessionDep, background: BackgroundTasks) -> TicketOut:
    """Reply (emailed to the person who asked), add a KIKI-only note, and/or change status or who's on it."""
    t = session.get(SupportTicket, ticket_id)
    if t is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Request not found")
    text = data.body.strip()
    if "assigned_to" in data.model_fields_set:
        t.assigned_to = (data.assigned_to or "").strip() or None
    if text:
        session.add(SupportMessage(ticket_id=t.id, side="kiki", author=admin.who, body=text, internal=data.internal))
    new_status = data.then or ("waiting" if text and not data.internal else None)
    if new_status:
        t.status = new_status
        t.closed_at = datetime.now(UTC) if new_status == "closed" else None
    t.updated_at = datetime.now(UTC)
    if new_status == "closed":
        log(session, admin, "support.close", f"#{t.number} {t.business_name}")
    session.commit()
    if (text and not data.internal) or new_status == "closed":
        background.add_task(emails.deliver, _to_business(t, t.requester, text if not data.internal else "", closed=new_status == "closed"))
    return _out(session, t, AdminTicketOut, internal=True)
