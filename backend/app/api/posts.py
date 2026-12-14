"""News and blog posts: written in the dashboard (Online store → News & blog), shown on the business's site at /news
and in KIKI Studio's "Latest news" block. Drafts stay private; a publish date in the future schedules a post."""

import re
import unicodedata
import uuid
from datetime import UTC, datetime
from typing import Annotated, Literal

from fastapi import APIRouter, Depends, HTTPException, Query, status
from pydantic import BaseModel, ConfigDict, Field, field_validator
from sqlalchemy import func, or_, select
from sqlalchemy.orm import Session

from app.auth import CurrentUser, require_member
from app.db import get_session
from app.hosts import business_for_host
from app.models import Post

router = APIRouter(tags=["posts"])
SessionDep = Annotated[Session, Depends(get_session)]
HostQuery = Annotated[str, Query(max_length=253)]
MAX_POSTS = 2000
MAX_BODY = 50_000


def slugify(text: str) -> str:
    plain = unicodedata.normalize("NFKD", text).encode("ascii", "ignore").decode()
    return re.sub(r"[^a-z0-9]+", "-", plain.lower()).strip("-")[:70].strip("-") or "post"


class PostIn(BaseModel):
    title: str = Field(min_length=1, max_length=140)
    slug: str = Field(default="", max_length=80)  # blank = made from the title
    excerpt: str = Field(default="", max_length=300)
    body: str = Field(default="", max_length=MAX_BODY)
    cover_image: str | None = Field(default=None, max_length=1000)
    cover_alt: str = Field(default="", max_length=250)
    status: Literal["draft", "published"] = "draft"
    published_at: datetime | None = None  # blank when publishing = now
    pinned: bool = False
    author: str = Field(default="", max_length=80)

    @field_validator("cover_image")
    @classmethod
    def _web_address(cls, v: str | None) -> str | None:
        v = (v or "").strip()
        if not v:
            return None
        if not re.match(r"^https?://", v, re.I):
            raise ValueError("The cover photo must be a web address (https://...)")
        return v


class PostOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    title: str
    slug: str
    excerpt: str
    body: str
    cover_image: str | None
    cover_alt: str
    status: str
    published_at: datetime | None
    pinned: bool
    author: str
    created_at: datetime
    updated_at: datetime


def _unique_slug(session: Session, business_id: uuid.UUID, wanted: str, skip: uuid.UUID | None = None) -> str:
    base = slugify(wanted)
    slug, n = base, 2
    while True:
        q = select(Post.id).where(Post.business_id == business_id, Post.slug == slug)
        if skip:
            q = q.where(Post.id != skip)
        if session.scalar(q) is None:
            return slug
        slug, n = f"{base[:74]}-{n}", n + 1


def _apply(session: Session, post: Post, data: PostIn) -> None:
    post.title = data.title.strip()
    post.slug = _unique_slug(session, post.business_id, data.slug.strip() or data.title, post.id)
    post.excerpt = data.excerpt.strip()
    post.body = data.body.replace("\r\n", "\n").strip()
    post.cover_image = data.cover_image
    post.cover_alt = data.cover_alt.strip()
    post.pinned = data.pinned
    post.author = data.author.strip()
    post.status = data.status
    if data.status == "published":
        post.published_at = data.published_at or post.published_at or datetime.now(UTC)
    else:
        post.published_at = data.published_at


def _get(session: Session, business_id: uuid.UUID, post_id: uuid.UUID) -> Post:
    post = session.scalar(select(Post).where(Post.id == post_id, Post.business_id == business_id))
    if post is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Post not found")
    return post


@router.get("/businesses/{business_id}/posts", response_model=list[PostOut])
def posts(business_id: uuid.UUID, user: CurrentUser, session: SessionDep) -> list[Post]:
    require_member(session, user, business_id, "admin")
    return list(session.scalars(select(Post).where(Post.business_id == business_id)
                                .order_by(Post.status, Post.published_at.desc().nulls_first(), Post.created_at.desc())))


@router.post("/businesses/{business_id}/posts", response_model=PostOut, status_code=status.HTTP_201_CREATED)
def create(business_id: uuid.UUID, data: PostIn, user: CurrentUser, session: SessionDep) -> Post:
    require_member(session, user, business_id, "admin")
    count = session.scalar(select(func.count()).select_from(Post).where(Post.business_id == business_id)) or 0
    if count >= MAX_POSTS:
        raise HTTPException(status.HTTP_409_CONFLICT, f"You can keep up to {MAX_POSTS} posts. Delete old ones first")
    post = Post(business_id=business_id)
    _apply(session, post, data)
    session.add(post)
    session.commit()
    return post


@router.put("/businesses/{business_id}/posts/{post_id}", response_model=PostOut)
def update(business_id: uuid.UUID, post_id: uuid.UUID, data: PostIn, user: CurrentUser, session: SessionDep) -> Post:
    require_member(session, user, business_id, "admin")
    post = _get(session, business_id, post_id)
    _apply(session, post, data)
    session.commit()
    return post


@router.delete("/businesses/{business_id}/posts/{post_id}", status_code=status.HTTP_204_NO_CONTENT)
def remove(business_id: uuid.UUID, post_id: uuid.UUID, user: CurrentUser, session: SessionDep) -> None:
    require_member(session, user, business_id, "admin")
    session.delete(_get(session, business_id, post_id))
    session.commit()


# ---------- On the store ----------

class PublicPost(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    title: str
    slug: str
    excerpt: str
    cover_image: str | None
    cover_alt: str
    published_at: datetime | None
    pinned: bool
    author: str


class PublicPostFull(PublicPost):
    body: str


class PostPage(BaseModel):
    posts: list[PublicPost]
    more: bool


def _live(business_id: uuid.UUID):
    return (Post.business_id == business_id, Post.status == "published", or_(Post.published_at.is_(None), Post.published_at <= func.now()))


@router.get("/shop/posts", response_model=PostPage)
def shop_posts(session: SessionDep, host: HostQuery, limit: Annotated[int, Query(ge=1, le=50)] = 12,
               offset: Annotated[int, Query(ge=0, le=100_000)] = 0) -> PostPage:
    business, _ = business_for_host(session, host)
    rows = list(session.scalars(select(Post).where(*_live(business.id))
                                .order_by(Post.pinned.desc(), Post.published_at.desc(), Post.created_at.desc())
                                .offset(offset).limit(limit + 1)))
    return PostPage(posts=[PublicPost.model_validate(p) for p in rows[:limit]], more=len(rows) > limit)


@router.get("/shop/posts/{slug}", response_model=PublicPostFull)
def shop_post(slug: str, session: SessionDep, host: HostQuery) -> Post:
    business, _ = business_for_host(session, host)
    post = session.scalar(select(Post).where(*_live(business.id), Post.slug == slug[:80]))
    if post is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Post not found")
    return post
