"""Class timetables: a class (group service) can run at fixed weekly times, each with an instructor,
instead of any free time in opening hours. One session can be cancelled (bookings are cancelled
and class pack credits returned).

Revision ID: 0041
Revises: 0040
Create Date: 2026-12-07
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision: str = "0041"
down_revision: str | None = "0040"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

CURRENT_BUSINESS = "NULLIF(current_setting('app.business_id', true), '')::uuid"
UUID = postgresql.UUID(as_uuid=True)


def upgrade() -> None:
    # [{"weekday": 0-6 (Monday = 0), "start": "18:00", "instructor_id": "<user uuid>" | null}]
    op.add_column("services", sa.Column("class_times", postgresql.JSONB, nullable=False, server_default="[]"))
    op.create_table(
        "class_cancellations",
        sa.Column("id", UUID, primary_key=True),
        sa.Column("business_id", UUID, sa.ForeignKey("businesses.id", ondelete="CASCADE"), nullable=False, index=True),
        sa.Column("service_id", UUID, sa.ForeignKey("services.id", ondelete="CASCADE"), nullable=False),
        sa.Column("starts_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("reason", sa.String(300)),
        sa.Column("by_email", sa.String(320)),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.UniqueConstraint("service_id", "starts_at"),
    )
    op.execute("ALTER TABLE class_cancellations ENABLE ROW LEVEL SECURITY")
    op.execute("ALTER TABLE class_cancellations FORCE ROW LEVEL SECURITY")
    op.execute(f"""
        CREATE POLICY class_cancellations_tenant ON class_cancellations
        USING (business_id = {CURRENT_BUSINESS})
        WITH CHECK (business_id = {CURRENT_BUSINESS})""")
    op.execute("GRANT SELECT, INSERT, UPDATE, DELETE ON class_cancellations TO kiki_app")


def downgrade() -> None:
    op.drop_table("class_cancellations")
    op.drop_column("services", "class_times")
