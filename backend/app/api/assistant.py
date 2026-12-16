"""The KIKI Studio Guide: ask how to do anything in Studio and get step-by-step help (app/assistant.py).
Growth, Pro and Premium plans (like AI writing help), owners and admins, with a daily limit per business."""

import uuid
from datetime import UTC, datetime
from typing import Annotated, Literal

from fastapi import APIRouter, Depends, HTTPException, status
from fastapi.responses import StreamingResponse
from pydantic import BaseModel, ConfigDict, Field
from sqlalchemy import select
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.orm import Session

from app import ai, assistant, billing
from app.auth import CurrentUser, require_member
from app.config import get_settings
from app.db import get_session
from app.models import AssistantUsage, Business

router = APIRouter(prefix="/businesses/{business_id}/assistant", tags=["studio guide"])
SessionDep = Annotated[Session, Depends(get_session)]


class Turn(BaseModel):
    model_config = ConfigDict(extra="forbid")
    role: Literal["user", "assistant"]
    content: str = Field(min_length=1, max_length=6000)


class AskIn(BaseModel):
    model_config = ConfigDict(extra="forbid")
    messages: list[Turn] = Field(min_length=1, max_length=40)  # the conversation so far; the last is the new question
    context: dict[str, Annotated[str, Field(max_length=200)]] = Field(default={}, max_length=10)  # where they are in Studio


def _business(session: Session, user: CurrentUser, business_id: uuid.UUID) -> Business:
    require_member(session, user, business_id, "admin")
    business = session.get(Business, business_id)
    assert business is not None
    return business


def _used_today(session: Session, business_id: uuid.UUID) -> int:
    day = datetime.now(UTC).date()
    return session.scalar(select(AssistantUsage.count).where(AssistantUsage.business_id == business_id, AssistantUsage.day == day)) or 0


@router.get("")
def guide_status(business_id: uuid.UUID, user: CurrentUser, session: SessionDep) -> dict:
    """Whether the Guide can answer here, and how many questions are left today."""
    business = _business(session, user, business_id)
    reason = None if billing.ai_allowed(business) else "plan"
    if reason is None and not ai.configured():
        reason = "off"
    return {"available": reason is None, "reason": reason, "left": max(0, get_settings().assistant_daily_limit - _used_today(session, business_id))}


@router.post("/chat")
def ask(business_id: uuid.UUID, data: AskIn, user: CurrentUser, session: SessionDep) -> StreamingResponse:
    """Streams the Guide's answer (plain text, with [[action:id|words]] buttons on their own lines)."""
    business = _business(session, user, business_id)
    if not billing.ai_allowed(business):
        raise HTTPException(status.HTTP_402_PAYMENT_REQUIRED, "The Studio Guide comes with the Growth, Pro and Premium plans")
    if not ai.configured():
        raise HTTPException(status.HTTP_503_SERVICE_UNAVAILABLE, "The Studio Guide isn't switched on yet")
    if data.messages[-1].role != "user":
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, "Ask a question")
    if _used_today(session, business_id) >= get_settings().assistant_daily_limit:
        raise HTTPException(status.HTTP_429_TOO_MANY_REQUESTS, "You've asked the Guide a lot today. It resets at midnight (UTC); Help & support is always there")
    day = datetime.now(UTC).date()
    session.execute(insert(AssistantUsage).values(business_id=business_id, day=day, count=1)
                    .on_conflict_do_update(index_elements=["business_id", "day"], set_={"count": AssistantUsage.count + 1}))
    session.commit()
    messages = [t.model_dump() for t in data.messages]
    context = {k: v for k, v in data.context.items() if isinstance(v, str)}

    def body():  # type: ignore[no-untyped-def]
        try:
            yield from assistant.stream_answer(messages, context)
        except ai.AiUnavailable as e:
            yield f"\n\n⚠️ {e}"

    return StreamingResponse(body(), media_type="text/plain; charset=utf-8", headers={"Cache-Control": "no-store", "X-Accel-Buffering": "no"})
