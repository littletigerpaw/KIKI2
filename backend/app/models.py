"""Database tables for the platform core.

Every table that belongs to a business has a `business_id` and is protected by
row-level security (see the first migration).
"""

import uuid
from datetime import datetime
from typing import Any

from sqlalchemy import Boolean, DateTime, ForeignKey, String, UniqueConstraint, func
from sqlalchemy.dialects.postgresql import JSONB, UUID
from sqlalchemy.orm import DeclarativeBase, Mapped, mapped_column


class Base(DeclarativeBase):
    pass


def _id() -> Mapped[uuid.UUID]:
    return mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)


def _created() -> Mapped[datetime]:
    return mapped_column(DateTime(timezone=True), server_default=func.now(), nullable=False)


def _business_fk() -> Mapped[uuid.UUID]:
    return mapped_column(UUID(as_uuid=True), ForeignKey("businesses.id", ondelete="CASCADE"), index=True, nullable=False)


class User(Base):
    """A person who can sign in. One user can belong to many businesses."""

    __tablename__ = "users"

    id: Mapped[uuid.UUID] = _id()
    email: Mapped[str] = mapped_column(String(320), unique=True, nullable=False)  # stored lowercase
    firebase_uid: Mapped[str | None] = mapped_column(String(128), unique=True)
    display_name: Mapped[str | None] = mapped_column(String(120))
    created_at: Mapped[datetime] = _created()


class Business(Base):
    """A tenant: one clothing store, restaurant, tour company, agency..."""

    __tablename__ = "businesses"

    id: Mapped[uuid.UUID] = _id()
    name: Mapped[str] = mapped_column(String(120), nullable=False)
    slug: Mapped[str] = mapped_column(String(40), unique=True, nullable=False)  # its free web address
    industry: Mapped[str] = mapped_column(String(30), nullable=False)
    plan: Mapped[str] = mapped_column(String(20), nullable=False, default="starter")
    status: Mapped[str] = mapped_column(String(20), nullable=False, default="active")
    created_at: Mapped[datetime] = _created()


class Membership(Base):
    """Links a user to a business with a role (owner, admin, staff)."""

    __tablename__ = "memberships"
    __table_args__ = (UniqueConstraint("business_id", "user_id"),)

    id: Mapped[uuid.UUID] = _id()
    business_id: Mapped[uuid.UUID] = _business_fk()
    user_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("users.id", ondelete="CASCADE"), index=True, nullable=False
    )
    role: Mapped[str] = mapped_column(String(20), nullable=False)
    created_at: Mapped[datetime] = _created()


class BusinessModule(Base):
    """Which industry tools a business has switched on."""

    __tablename__ = "business_modules"

    business_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("businesses.id", ondelete="CASCADE"), primary_key=True
    )
    module: Mapped[str] = mapped_column(String(30), primary_key=True)
    enabled: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True)


class Site(Base):
    """A website built in KIKI Studio. `design` is the working copy; `published_design` is live."""

    __tablename__ = "sites"

    id: Mapped[uuid.UUID] = _id()
    business_id: Mapped[uuid.UUID] = _business_fk()
    name: Mapped[str] = mapped_column(String(120), nullable=False)
    design: Mapped[dict[str, Any]] = mapped_column(JSONB, nullable=False)
    published_design: Mapped[dict[str, Any] | None] = mapped_column(JSONB)
    published_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now(), nullable=False
    )


class Domain(Base):
    """A web address that shows a business's site: its free subdomain or its own domain."""

    __tablename__ = "domains"

    id: Mapped[uuid.UUID] = _id()
    business_id: Mapped[uuid.UUID] = _business_fk()
    hostname: Mapped[str] = mapped_column(String(253), unique=True, nullable=False)  # lowercase
    kind: Mapped[str] = mapped_column(String(20), nullable=False)  # "subdomain" or "custom"
    verified: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    is_primary: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    created_at: Mapped[datetime] = _created()


class Customer(Base):
    """A shopper's account at ONE business. The same email at two stores is two separate
    customers, and a store can only ever see its own (row-level security)."""

    __tablename__ = "customers"
    __table_args__ = (UniqueConstraint("business_id", "email"),)

    id: Mapped[uuid.UUID] = _id()
    business_id: Mapped[uuid.UUID] = _business_fk()
    email: Mapped[str] = mapped_column(String(320), nullable=False)  # stored lowercase
    firebase_uid: Mapped[str | None] = mapped_column(String(128))
    display_name: Mapped[str] = mapped_column(String(120), nullable=False)
    created_at: Mapped[datetime] = _created()
