"""Contact form messages from businesses' KIKI Studio sites: sent from the store (with a hidden spam trap and the
firewall's form limits), emailed to the team (and a confirmation to the sender), and kept in the business's
inbox (Customers → Messages)."""

import uuid
from datetime import datetime
from typing import Annotated, Literal

from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException, Query, status
from pydantic import BaseModel, ConfigDict, EmailStr, Field
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app import emails
from app.auth import CurrentUser, require_member
from app.db import get_session
from app.hosts import business_for_host
from app.models import SiteMessage

router = APIRouter(tags=["site messages"])
SessionDep = Annotated[Session, Depends(get_session)]
HostQuery = Annotated[str, Query(max_length=253)]


class MessageIn(BaseModel):
    name: str = Field(default="", max_length=120)
    email: EmailStr
    phone: str | None = Field(default=None, max_length=40)
    message: str = Field(default="", max_length=5000)
    fields: list[tuple[str, str]] = Field(default=[], max_length=20)  # the form's other questions: [label, answer]
    form: str = Field(default="", max_length=80)
    page: str = Field(default="", max_length=200)
    website: str = Field(default="", max_length=200)  # a hidden field people never see: bots fill it in


@router.post("/shop/messages", status_code=status.HTTP_201_CREATED)
def send(data: MessageIn, session: SessionDep, host: HostQuery, background: BackgroundTasks) -> dict:
    business, _ = business_for_host(session, host)
    if data.website.strip():  # a bot: pretend it worked, keep nothing
        return {"ok": True}
    fields = [[label.strip()[:80], value.strip()[:1000]] for label, value in data.fields if label.strip() and value.strip()]
    if not (data.message.strip() or fields):
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, "Please write a message")
    msg = SiteMessage(business_id=business.id, name=data.name.strip(), email=str(data.email).lower(), phone=(data.phone or "").strip() or None,
                      message=data.message.strip(), fields=fields, form=data.form.strip(), page=data.page.strip())
    session.add(msg)
    session.commit()
    summary = msg.message or "\n".join(f"{k}: {v}" for k, v in fields)
    if team := emails.team_emails(session, business.id):
        background.add_task(emails.deliver, emails.site_message_alert(business.name, team, msg.name or msg.email, msg.email, summary, msg.form))
    background.add_task(emails.deliver, emails.site_message_received(business.name, msg.email, msg.name))
    return {"ok": True}


class MessageOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    name: str
    email: str
    phone: str | None
    message: str
    fields: list
    form: str
    page: str
    status: str
    created_at: datetime


class Inbox(BaseModel):
    messages: list[MessageOut]
    new: int


@router.get("/businesses/{business_id}/messages", response_model=Inbox)
def inbox(business_id: uuid.UUID, user: CurrentUser, session: SessionDep, show: Literal["open", "archived"] = "open") -> Inbox:
    require_member(session, user, business_id)
    q = select(SiteMessage).where(SiteMessage.business_id == business_id)
    q = q.where(SiteMessage.status == "archived") if show == "archived" else q.where(SiteMessage.status != "archived")
    new = session.scalar(select(func.count()).select_from(SiteMessage).where(SiteMessage.business_id == business_id, SiteMessage.status == "new")) or 0
    return Inbox(messages=[MessageOut.model_validate(m) for m in session.scalars(q.order_by(SiteMessage.created_at.desc()).limit(300))], new=new)


class StatusIn(BaseModel):
    status: Literal["new", "done", "archived"]


@router.put("/businesses/{business_id}/messages/{message_id}", response_model=MessageOut)
def set_status(business_id: uuid.UUID, message_id: uuid.UUID, data: StatusIn, user: CurrentUser, session: SessionDep) -> SiteMessage:
    require_member(session, user, business_id)
    msg = session.scalar(select(SiteMessage).where(SiteMessage.id == message_id, SiteMessage.business_id == business_id))
    if msg is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Message not found")
    msg.status = data.status
    session.commit()
    return msg
