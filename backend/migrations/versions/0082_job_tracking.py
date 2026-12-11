"""Job tracking (auto repair, detailing, other trades): a booking moves through the business's steps
(Checked in -> Inspecting -> ... -> Ready for pickup); each update is logged and the customer follows
along on a private tracking page.

Revision ID: 0082
Revises: 0081
Create Date: 2026-12-11
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision: str = "0082"
down_revision: str | None = "0081"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

CURRENT_BUSINESS = "NULLIF(current_setting('app.business_id', true), '')::uuid"
UUID = postgresql.UUID(as_uuid=True)


def upgrade() -> None:
    op.add_column("bookings", sa.Column("job_status", sa.String(40)))  # the step it's at (one of the business's steps)
    op.add_column("bookings", sa.Column("track_token", sa.String(40), unique=True))  # the customer's tracking link
    op.create_table(
        "job_updates",
        sa.Column("id", UUID, primary_key=True),
        sa.Column("business_id", UUID, sa.ForeignKey("businesses.id", ondelete="CASCADE"), nullable=False),
        sa.Column("booking_id", UUID, sa.ForeignKey("bookings.id", ondelete="CASCADE"), nullable=False),
        sa.Column("status", sa.String(40), nullable=False),
        sa.Column("note", sa.String(1000)),  # shown to the customer
        sa.Column("by_email", sa.String(320)),
        sa.Column("notified", sa.Boolean, nullable=False, server_default="false"),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
    )
    op.create_index("ix_job_updates_booking", "job_updates", ["business_id", "booking_id"])
    op.execute("ALTER TABLE job_updates ENABLE ROW LEVEL SECURITY")
    op.execute("ALTER TABLE job_updates FORCE ROW LEVEL SECURITY")
    op.execute(f"""
        CREATE POLICY job_updates_tenant ON job_updates
        USING (business_id = {CURRENT_BUSINESS})
        WITH CHECK (business_id = {CURRENT_BUSINESS})""")
    op.execute("GRANT SELECT, INSERT, UPDATE, DELETE ON job_updates TO kiki_app")


def downgrade() -> None:
    op.drop_table("job_updates")
    op.drop_column("bookings", "track_token")
    op.drop_column("bookings", "job_status")
