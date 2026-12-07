"""Waitlists: customers wait for a full class or a sold-out event/tour date. When a spot opens,
the next person in line is offered it and the seats are held for them for a few hours.

Revision ID: 0040
Revises: 0039
Create Date: 2026-12-07
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision: str = "0040"
down_revision: str | None = "0039"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

CURRENT_BUSINESS = "NULLIF(current_setting('app.business_id', true), '')::uuid"
UUID = postgresql.UUID(as_uuid=True)


def upgrade() -> None:
    op.create_table(
        "waitlist_entries",
        sa.Column("id", UUID, primary_key=True),
        sa.Column("business_id", UUID, sa.ForeignKey("businesses.id", ondelete="CASCADE"), nullable=False, index=True),
        sa.Column("kind", sa.String(8), nullable=False),  # class (a group service at a time) | tickets (an event/tour date)
        sa.Column("service_id", UUID, sa.ForeignKey("services.id", ondelete="CASCADE")),
        sa.Column("session_id", UUID, sa.ForeignKey("sessions.id", ondelete="CASCADE")),
        sa.Column("starts_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("label", sa.String(200), nullable=False),  # e.g. "Vinyasa Flow"
        sa.Column("customer_id", UUID, sa.ForeignKey("customers.id", ondelete="SET NULL")),
        sa.Column("name", sa.String(120), nullable=False),
        sa.Column("email", sa.String(320), nullable=False),
        sa.Column("phone", sa.String(40)),
        sa.Column("party_size", sa.Integer, nullable=False),
        # waiting | offered (seats held until offer_expires_at) | booked | expired | left | removed
        sa.Column("status", sa.String(8), nullable=False, server_default="waiting"),
        sa.Column("offered_at", sa.DateTime(timezone=True)),
        sa.Column("offer_expires_at", sa.DateTime(timezone=True)),
        sa.Column("token", sa.String(40), nullable=False, unique=True),
        sa.Column("booked_ref", sa.String(80)),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.CheckConstraint("party_size > 0", name="waitlist_party_check"),
    )
    op.create_index("waitlist_open", "waitlist_entries", ["business_id", "status", "starts_at"])
    op.execute("ALTER TABLE waitlist_entries ENABLE ROW LEVEL SECURITY")
    op.execute("ALTER TABLE waitlist_entries FORCE ROW LEVEL SECURITY")
    op.execute(f"""
        CREATE POLICY waitlist_entries_tenant ON waitlist_entries
        USING (business_id = {CURRENT_BUSINESS})
        WITH CHECK (business_id = {CURRENT_BUSINESS})""")
    op.execute("GRANT SELECT, INSERT, UPDATE, DELETE ON waitlist_entries TO kiki_app")


def downgrade() -> None:
    op.drop_table("waitlist_entries")
