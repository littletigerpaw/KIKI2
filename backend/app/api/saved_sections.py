"""Saved sections: sections a business designed in KIKI Studio and saved to reuse ("Saved by you" in Add section).
Shared by everyone on the team who designs the site (owners and admins)."""

import json
import uuid
from datetime import datetime
from typing import Annotated, Any

from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel, ConfigDict, Field
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.auth import CurrentUser, require_member
from app.db import get_session
from app.models import SavedSection

router = APIRouter(tags=["saved sections"])
SessionDep = Annotated[Session, Depends(get_session)]
MAX_SECTIONS = 60
MAX_BYTES = 500_000


class SectionIn(BaseModel):
    name: str = Field(min_length=1, max_length=60)
    fragment: dict[str, Any]


class SectionOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    name: str
    fragment: dict[str, Any]
    created_at: datetime


def _check(fragment: dict[str, Any]) -> None:
    nodes, root = fragment.get("nodes"), fragment.get("rootId")
    if not isinstance(nodes, dict) or not isinstance(root, str) or root not in nodes or not nodes:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, "That isn't a section")
    if len(nodes) > 2000 or len(json.dumps(fragment, separators=(",", ":")).encode()) > MAX_BYTES:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, "That section is too big to save")


@router.get("/businesses/{business_id}/saved-sections", response_model=list[SectionOut])
def saved(business_id: uuid.UUID, user: CurrentUser, session: SessionDep) -> list[SavedSection]:
    require_member(session, user, business_id, "admin")
    return list(session.scalars(select(SavedSection).where(SavedSection.business_id == business_id).order_by(SavedSection.created_at.desc())))


@router.post("/businesses/{business_id}/saved-sections", response_model=SectionOut, status_code=status.HTTP_201_CREATED)
def save(business_id: uuid.UUID, data: SectionIn, user: CurrentUser, session: SessionDep) -> SavedSection:
    require_member(session, user, business_id, "admin")
    _check(data.fragment)
    count = session.scalar(select(func.count()).select_from(SavedSection).where(SavedSection.business_id == business_id)) or 0
    if count >= MAX_SECTIONS:
        raise HTTPException(status.HTTP_409_CONFLICT, f"You can save up to {MAX_SECTIONS} sections. Delete one you don't use first")
    item = SavedSection(business_id=business_id, name=data.name.strip(), fragment=data.fragment, created_by=user.email)
    session.add(item)
    session.commit()
    return item


@router.delete("/businesses/{business_id}/saved-sections/{section_id}", status_code=status.HTTP_204_NO_CONTENT)
def remove(business_id: uuid.UUID, section_id: uuid.UUID, user: CurrentUser, session: SessionDep) -> None:
    require_member(session, user, business_id, "admin")
    item = session.scalar(select(SavedSection).where(SavedSection.id == section_id, SavedSection.business_id == business_id))
    if item is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Not found")
    session.delete(item)
    session.commit()
