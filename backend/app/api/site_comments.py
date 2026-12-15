"""Comments on a KIKI Studio design: the team (anyone in the business, staff and up) pins notes to a page or a
block, replies, and marks them resolved. Kept apart from the design, so they never reach the live site."""

import uuid
from datetime import UTC, datetime
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel, ConfigDict, Field
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.auth import ROLE_RANK, CurrentUser, require_member
from app.db import get_session
from app.models import Site, SiteComment

router = APIRouter(prefix="/businesses/{business_id}/sites/{site_id}/comments", tags=["site comments"])
SessionDep = Annotated[Session, Depends(get_session)]
MAX_COMMENTS = 2000


class CommentIn(BaseModel):
    model_config = ConfigDict(extra="forbid")
    body: str = Field(min_length=1, max_length=2000)
    page_id: str = Field(default="", max_length=64)
    node_id: str | None = Field(default=None, max_length=64)
    parent_id: uuid.UUID | None = None


class CommentPatch(BaseModel):
    model_config = ConfigDict(extra="forbid")
    resolved: bool


class CommentOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: uuid.UUID
    parent_id: uuid.UUID | None
    page_id: str
    node_id: str | None
    body: str
    author: str
    created_at: datetime
    resolved_at: datetime | None
    resolved_by: str | None


def _site(session: Session, business_id: uuid.UUID, site_id: uuid.UUID) -> Site:
    site = session.scalar(select(Site).where(Site.id == site_id, Site.business_id == business_id))
    if site is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Site not found")
    return site


def _comment(session: Session, site: Site, comment_id: uuid.UUID) -> SiteComment:
    c = session.scalar(select(SiteComment).where(SiteComment.id == comment_id, SiteComment.site_id == site.id))
    if c is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Comment not found")
    return c


@router.get("", response_model=list[CommentOut])
def list_comments(business_id: uuid.UUID, site_id: uuid.UUID, user: CurrentUser, session: SessionDep) -> list[SiteComment]:
    require_member(session, user, business_id)
    site = _site(session, business_id, site_id)
    return list(session.scalars(select(SiteComment).where(SiteComment.site_id == site.id).order_by(SiteComment.created_at).limit(MAX_COMMENTS)))


@router.post("", response_model=CommentOut, status_code=status.HTTP_201_CREATED)
def add_comment(business_id: uuid.UUID, site_id: uuid.UUID, data: CommentIn, user: CurrentUser, session: SessionDep) -> SiteComment:
    require_member(session, user, business_id)
    site = _site(session, business_id, site_id)
    if session.scalar(select(func.count()).select_from(SiteComment).where(SiteComment.site_id == site.id)) >= MAX_COMMENTS:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, "This site has too many comments. Delete some resolved ones first.")
    page_id, node_id, parent_id = data.page_id, data.node_id, None
    if data.parent_id:
        # A reply joins the thread (replies to replies go to the thread's first comment) and its place
        parent = _comment(session, site, data.parent_id)
        top = _comment(session, site, parent.parent_id) if parent.parent_id else parent
        parent_id, page_id, node_id = top.id, top.page_id, top.node_id
        top.resolved_at = top.resolved_by = None  # a new reply reopens the thread
    elif not page_id:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, "Say which page the comment is on")
    comment = SiteComment(business_id=business_id, site_id=site.id, parent_id=parent_id, page_id=page_id, node_id=node_id,
                          body=data.body.strip(), author=user.email)
    session.add(comment)
    session.commit()
    session.refresh(comment)
    return comment


@router.patch("/{comment_id}", response_model=CommentOut)
def resolve_comment(business_id: uuid.UUID, site_id: uuid.UUID, comment_id: uuid.UUID, data: CommentPatch, user: CurrentUser, session: SessionDep) -> SiteComment:
    """Marks a thread resolved (or open again). Anyone on the team."""
    require_member(session, user, business_id)
    site = _site(session, business_id, site_id)
    c = _comment(session, site, comment_id)
    if c.parent_id:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, "Resolve the thread, not a reply")
    c.resolved_at, c.resolved_by = (datetime.now(UTC), user.email) if data.resolved else (None, None)
    session.commit()
    session.refresh(c)
    return c


@router.delete("/{comment_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_comment(business_id: uuid.UUID, site_id: uuid.UUID, comment_id: uuid.UUID, user: CurrentUser, session: SessionDep) -> None:
    """Deletes a comment (and, for a thread's first comment, its replies). Its writer, or owners and admins."""
    member = require_member(session, user, business_id)
    site = _site(session, business_id, site_id)
    c = _comment(session, site, comment_id)
    if c.author != user.email and ROLE_RANK[member.role] < ROLE_RANK["admin"]:
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Only its writer, an owner or an admin can delete this comment")
    session.delete(c)
    session.commit()
