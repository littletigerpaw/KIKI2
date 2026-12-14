"""The storage cleaner (app/cleanup.py) for owners and admins: what's stored, and clearing out what isn't needed."""

import uuid
from typing import Annotated, Literal

from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from app import cleanup
from app.auth import CurrentUser, require_member
from app.db import get_session

router = APIRouter(prefix="/businesses/{business_id}/storage", tags=["storage"])
SessionDep = Annotated[Session, Depends(get_session)]
Key = Literal["unused_files", "ab_results", "site_versions", "checkpoints", "messages", "carts", "reminder_log", "stock_alerts", "marketing_visits", "ai_usage"]


@router.get("")
def overview(business_id: uuid.UUID, user: CurrentUser, session: SessionDep) -> dict:
    require_member(session, user, business_id, "admin")
    return cleanup.overview(session, business_id)


class CleanIn(BaseModel):
    category: Key
    older_than_days: int | None = Field(default=None, ge=7, le=3650)


@router.post("/clean")
def clean(business_id: uuid.UUID, data: CleanIn, user: CurrentUser, session: SessionDep) -> dict:
    """Removes one kind of old data (never money records). Can't be undone."""
    require_member(session, user, business_id, "admin")
    try:
        removed = cleanup.clean(session, business_id, data.category, data.older_than_days)
    except KeyError as e:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, "Unknown category") from e
    return {"removed": removed}


@router.post("/clear-cache")
def clear_cache(business_id: uuid.UUID, user: CurrentUser, session: SessionDep) -> dict:
    require_member(session, user, business_id, "admin")
    return {"cleared": cleanup.clear_caches(session, business_id)}
