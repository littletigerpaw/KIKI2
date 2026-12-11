"""Venue hire requests: someone asks to book the venue for a private event (birthday, company party,
wedding...). The team replies with a quote (Quotes & invoices); once it's accepted, it's booked.

Revision ID: 0075
Revises: 0074
Create Date: 2026-12-10
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision: str = "0075"
down_revision: str | None = "0074"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

CURRENT_BUSINESS = "NULLIF(current_setting('app.business_id', true), '')::uuid"
UUID = postgresql.UUID(as_uuid=True)


def upgrade() -> None:
    op.create_table(
        "venue_requests",
        sa.Column("id", UUID, primary_key=True),
        sa.Column("business_id", UUID, sa.ForeignKey("businesses.id", ondelete="CASCADE"), nullable=False),
        sa.Column("number", sa.Integer, nullable=False),
        sa.Column("name", sa.String(120), nullable=False),
        sa.Column("email", sa.String(320), nullable=False),
        sa.Column("phone", sa.String(40)),
        sa.Column("company", sa.String(120)),
        sa.Column("occasion", sa.String(20), nullable=False),  # birthday | corporate | wedding | party | other
        sa.Column("event_date", sa.Date, nullable=False),
        sa.Column("start_time", sa.Time),
        sa.Column("hours", sa.Numeric(4, 1)),
        sa.Column("guests", sa.Integer, nullable=False),
        sa.Column("budget_cents", sa.Integer),
        sa.Column("message", sa.String(3000), nullable=False, server_default=""),
        sa.Column("status", sa.String(10), nullable=False, server_default="new"),  # new | replied | declined
        sa.Column("quote_id", UUID, sa.ForeignKey("documents.id", ondelete="SET NULL")),
        sa.Column("notes", sa.String(3000)),  # the team's, private
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.UniqueConstraint("business_id", "number", name="venue_requests_number"),
        sa.CheckConstraint("status IN ('new', 'replied', 'declined')", name="venue_requests_status_check"),
    )
    op.create_index("ix_venue_requests_business", "venue_requests", ["business_id", "event_date"])
    op.execute("ALTER TABLE venue_requests ENABLE ROW LEVEL SECURITY")
    op.execute("ALTER TABLE venue_requests FORCE ROW LEVEL SECURITY")
    op.execute(f"""
        CREATE POLICY venue_requests_tenant ON venue_requests
        USING (business_id = {CURRENT_BUSINESS})
        WITH CHECK (business_id = {CURRENT_BUSINESS})""")
    op.execute("GRANT SELECT, INSERT, UPDATE, DELETE ON venue_requests TO kiki_app")


def downgrade() -> None:
    op.drop_table("venue_requests")
