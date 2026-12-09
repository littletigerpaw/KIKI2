"""Team availability: a team member's own weekly working hours (none = the business's hours) and
their time off. Customers are only offered appointments with someone who's working and not off.

Revision ID: 0050
Revises: 0049
Create Date: 2026-12-09
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision: str = "0050"
down_revision: str | None = "0049"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

CURRENT_BUSINESS = "NULLIF(current_setting('app.business_id', true), '')::uuid"
UUID = postgresql.UUID(as_uuid=True)


def _rls(table: str) -> None:
    op.execute(f"ALTER TABLE {table} ENABLE ROW LEVEL SECURITY")
    op.execute(f"ALTER TABLE {table} FORCE ROW LEVEL SECURITY")
    op.execute(f"""
        CREATE POLICY {table}_tenant ON {table}
        USING (business_id = {CURRENT_BUSINESS})
        WITH CHECK (business_id = {CURRENT_BUSINESS})""")
    op.execute(f"GRANT SELECT, INSERT, UPDATE, DELETE ON {table} TO kiki_app")


def upgrade() -> None:
    op.create_table(
        "staff_hours",
        sa.Column("id", UUID, primary_key=True),
        sa.Column("business_id", UUID, sa.ForeignKey("businesses.id", ondelete="CASCADE"), nullable=False),
        sa.Column("user_id", UUID, sa.ForeignKey("users.id", ondelete="CASCADE"), nullable=False),
        sa.Column("weekday", sa.Integer, nullable=False),
        sa.Column("opens", sa.Time, nullable=False),
        sa.Column("closes", sa.Time, nullable=False),
        sa.CheckConstraint("closes <> opens", name="staff_hours_not_empty"),
    )
    op.create_index("ix_staff_hours_member", "staff_hours", ["business_id", "user_id", "weekday"])
    _rls("staff_hours")
    op.create_table(
        "staff_time_off",
        sa.Column("id", UUID, primary_key=True),
        sa.Column("business_id", UUID, sa.ForeignKey("businesses.id", ondelete="CASCADE"), nullable=False),
        sa.Column("user_id", UUID, sa.ForeignKey("users.id", ondelete="CASCADE"), nullable=False),
        sa.Column("starts_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("ends_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("reason", sa.String(120)),
        sa.Column("created_by", sa.String(320)),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.CheckConstraint("ends_at > starts_at", name="staff_time_off_order"),
    )
    op.create_index("ix_staff_time_off_member", "staff_time_off", ["business_id", "user_id", "starts_at"])
    _rls("staff_time_off")


def downgrade() -> None:
    op.drop_table("staff_time_off")
    op.drop_table("staff_hours")
