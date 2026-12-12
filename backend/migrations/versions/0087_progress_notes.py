"""Progress notes: after a lesson (tutoring, music, swimming...) the teacher writes what was covered,
how it went and what to practise; shared notes go to the family by email and show in their store account.

Revision ID: 0087
Revises: 0086
Create Date: 2026-12-11
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision: str = "0087"
down_revision: str | None = "0086"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

CURRENT_BUSINESS = "NULLIF(current_setting('app.business_id', true), '')::uuid"
UUID = postgresql.UUID(as_uuid=True)


def upgrade() -> None:
    op.create_table(
        "progress_notes",
        sa.Column("id", UUID, primary_key=True),
        sa.Column("business_id", UUID, sa.ForeignKey("businesses.id", ondelete="CASCADE"), nullable=False),
        sa.Column("email", sa.String(320), nullable=False),  # the customer (parent, or the student themselves)
        sa.Column("student", sa.String(120), nullable=False),  # who it's about, as written at the time
        sa.Column("profile_id", UUID, sa.ForeignKey("profiles.id", ondelete="SET NULL")),
        sa.Column("booking_id", UUID, sa.ForeignKey("bookings.id", ondelete="SET NULL")),
        sa.Column("order_id", UUID, sa.ForeignKey("ticket_orders.id", ondelete="SET NULL")),
        sa.Column("lesson_at", sa.DateTime(timezone=True)),
        sa.Column("topic", sa.String(200), nullable=False, server_default=""),
        sa.Column("body", sa.Text, nullable=False, server_default=""),
        sa.Column("homework", sa.String(1000), nullable=False, server_default=""),
        sa.Column("shared", sa.Boolean, nullable=False, server_default="true"),
        sa.Column("notified", sa.Boolean, nullable=False, server_default="false"),
        sa.Column("by_email", sa.String(320)),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
    )
    op.create_index("ix_progress_notes_email", "progress_notes", ["business_id", "email"])
    op.execute("ALTER TABLE progress_notes ENABLE ROW LEVEL SECURITY")
    op.execute("ALTER TABLE progress_notes FORCE ROW LEVEL SECURITY")
    op.execute(f"""
        CREATE POLICY progress_notes_tenant ON progress_notes
        USING (business_id = {CURRENT_BUSINESS})
        WITH CHECK (business_id = {CURRENT_BUSINESS})""")
    op.execute("GRANT SELECT, INSERT, UPDATE, DELETE ON progress_notes TO kiki_app")


def downgrade() -> None:
    op.drop_table("progress_notes")
