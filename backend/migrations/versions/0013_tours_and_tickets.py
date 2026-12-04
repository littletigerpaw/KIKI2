"""Tours & trips, on a shared ticket engine (sessions, ticket orders, individual tickets)
that events will use too.

Revision ID: 0013
Revises: 0012
Create Date: 2026-12-03
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision: str = "0013"
down_revision: str | None = "0012"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

CURRENT_BUSINESS = "NULLIF(current_setting('app.business_id', true), '')::uuid"
UUID = postgresql.UUID(as_uuid=True)
TABLES = ["tours", "sessions", "ticket_orders", "tickets"]


def _business_id() -> sa.Column:
    return sa.Column("business_id", UUID, sa.ForeignKey("businesses.id", ondelete="CASCADE"), nullable=False, index=True)


def _created() -> sa.Column:
    return sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False)


def upgrade() -> None:
    op.create_table(
        "tours",
        sa.Column("id", UUID, primary_key=True),
        _business_id(),
        sa.Column("name", sa.String(160), nullable=False),
        sa.Column("summary", sa.String(300), nullable=False, server_default=""),
        sa.Column("description", sa.String(8000), nullable=False, server_default=""),
        sa.Column("itinerary", postgresql.JSONB, nullable=False, server_default="[]"),  # [{"title","details"}]
        sa.Column("duration_minutes", sa.Integer, nullable=False),
        sa.Column("meeting_point", sa.String(300)),
        sa.Column("includes", postgresql.ARRAY(sa.String(100)), nullable=False, server_default="{}"),
        sa.Column("excludes", postgresql.ARRAY(sa.String(100)), nullable=False, server_default="{}"),
        sa.Column("bring", postgresql.ARRAY(sa.String(100)), nullable=False, server_default="{}"),
        sa.Column("languages", postgresql.ARRAY(sa.String(40)), nullable=False, server_default="{}"),
        sa.Column("difficulty", sa.String(12)),
        sa.Column("min_age", sa.Integer),
        sa.Column("images", postgresql.JSONB, nullable=False, server_default="[]"),
        sa.Column("ticket_types", postgresql.JSONB, nullable=False),  # [{"name","price_cents","capacity"?}]
        sa.Column("max_per_order", sa.Integer, nullable=False, server_default="10"),
        sa.Column("cancel_hours", sa.Integer, nullable=False, server_default="24"),  # customers cancel up to this before
        sa.Column("active", sa.Boolean, nullable=False, server_default=sa.true()),
        _created(),
        sa.CheckConstraint("duration_minutes > 0", name="tours_duration_check"),
        sa.CheckConstraint("difficulty IS NULL OR difficulty IN ('easy', 'moderate', 'challenging')", name="tours_difficulty_check"),
    )
    # A dated session of something ticketed: a tour's departure (and later an event's date).
    op.create_table(
        "sessions",
        sa.Column("id", UUID, primary_key=True),
        _business_id(),
        sa.Column("kind", sa.String(10), nullable=False),  # tour | event
        sa.Column("parent_id", UUID, nullable=False, index=True),  # the tour (or event)
        sa.Column("starts_at", sa.DateTime(timezone=True), nullable=False, index=True),
        sa.Column("ends_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("capacity", sa.Integer, nullable=False),
        sa.Column("status", sa.String(12), nullable=False, server_default="scheduled"),
        sa.Column("note", sa.String(300)),  # e.g. "Guide: Sam", shown to the team
        _created(),
        sa.CheckConstraint("kind IN ('tour', 'event')", name="sessions_kind_check"),
        sa.CheckConstraint("status IN ('scheduled', 'cancelled')", name="sessions_status_check"),
        sa.CheckConstraint("capacity > 0 AND ends_at > starts_at", name="sessions_shape_check"),
    )
    op.create_table(
        "ticket_orders",
        sa.Column("id", UUID, primary_key=True),
        _business_id(),
        sa.Column("number", sa.Integer, nullable=False),
        sa.Column("access_key", sa.String(40), nullable=False),
        sa.Column("kind", sa.String(10), nullable=False),
        sa.Column("parent_id", UUID, nullable=False),
        sa.Column("parent_name", sa.String(160), nullable=False),  # copied
        sa.Column("session_id", UUID, sa.ForeignKey("sessions.id", ondelete="CASCADE"), nullable=False, index=True),
        sa.Column("starts_at", sa.DateTime(timezone=True), nullable=False),  # copied
        sa.Column("customer_id", UUID, sa.ForeignKey("customers.id", ondelete="SET NULL"), index=True),
        sa.Column("name", sa.String(120), nullable=False),
        sa.Column("email", sa.String(320), nullable=False),
        sa.Column("phone", sa.String(40)),
        sa.Column("notes", sa.String(1000)),
        sa.Column("lines", postgresql.JSONB, nullable=False),  # [{"type","quantity","unit_price_cents"}]
        sa.Column("quantity", sa.Integer, nullable=False),
        sa.Column("total_cents", sa.Integer, nullable=False),
        sa.Column("status", sa.String(12), nullable=False, server_default="confirmed"),
        sa.Column("payment_ref", sa.String(200)),
        _created(),
        sa.UniqueConstraint("business_id", "number"),
        sa.CheckConstraint("status IN ('confirmed', 'cancelled')", name="ticket_orders_status_check"),
    )
    op.create_table(
        "tickets",
        sa.Column("id", UUID, primary_key=True),
        _business_id(),
        sa.Column("order_id", UUID, sa.ForeignKey("ticket_orders.id", ondelete="CASCADE"), nullable=False, index=True),
        sa.Column("session_id", UUID, sa.ForeignKey("sessions.id", ondelete="CASCADE"), nullable=False, index=True),
        sa.Column("type_name", sa.String(60), nullable=False),
        sa.Column("code", sa.String(12), nullable=False),
        sa.Column("checked_in_at", sa.DateTime(timezone=True)),
        sa.UniqueConstraint("business_id", "code"),
    )
    for table in TABLES:
        op.execute(f"ALTER TABLE {table} ENABLE ROW LEVEL SECURITY")
        op.execute(f"ALTER TABLE {table} FORCE ROW LEVEL SECURITY")
        op.execute(f"""
            CREATE POLICY {table}_tenant ON {table}
            USING (business_id = {CURRENT_BUSINESS})
            WITH CHECK (business_id = {CURRENT_BUSINESS})""")
        op.execute(f"GRANT SELECT, INSERT, UPDATE, DELETE ON {table} TO kiki_app")


def downgrade() -> None:
    for table in reversed(TABLES):
        op.drop_table(table)
