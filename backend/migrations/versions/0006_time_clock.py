"""Time clock: shifts punched in and out by team members, and hourly pay rates for payroll.

Revision ID: 0006
Revises: 0005
Create Date: 2026-12-02
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision: str = "0006"
down_revision: str | None = "0005"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

CURRENT_BUSINESS = "NULLIF(current_setting('app.business_id', true), '')::uuid"
UUID = postgresql.UUID(as_uuid=True)


def upgrade() -> None:
    op.add_column("memberships", sa.Column("pay_rate_cents", sa.Integer))  # per hour; managers only
    op.create_check_constraint("memberships_pay_rate_check", "memberships", "pay_rate_cents IS NULL OR pay_rate_cents >= 0")

    op.create_table(
        "time_entries",
        sa.Column("id", UUID, primary_key=True),
        sa.Column("business_id", UUID, sa.ForeignKey("businesses.id", ondelete="CASCADE"), nullable=False, index=True),
        # The person, not their membership: hours stay for payroll after someone leaves the team.
        sa.Column("user_id", UUID, sa.ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True),
        sa.Column("clock_in", sa.DateTime(timezone=True), nullable=False),
        sa.Column("clock_out", sa.DateTime(timezone=True)),
        sa.Column("note", sa.String(300)),
        sa.Column("edited_by", UUID, sa.ForeignKey("users.id", ondelete="SET NULL")),
        sa.Column("edited_at", sa.DateTime(timezone=True)),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.CheckConstraint("clock_out IS NULL OR clock_out > clock_in", name="time_entries_out_after_in"),
    )
    # Nobody can be punched in twice at the same business.
    op.create_index(
        "time_entries_one_open_shift", "time_entries", ["business_id", "user_id"],
        unique=True, postgresql_where=sa.text("clock_out IS NULL"),
    )
    op.execute("ALTER TABLE time_entries ENABLE ROW LEVEL SECURITY")
    op.execute("ALTER TABLE time_entries FORCE ROW LEVEL SECURITY")
    op.execute(f"""
        CREATE POLICY time_entries_tenant ON time_entries
        USING (business_id = {CURRENT_BUSINESS})
        WITH CHECK (business_id = {CURRENT_BUSINESS})""")
    op.execute("GRANT SELECT, INSERT, UPDATE, DELETE ON time_entries TO kiki_app")


def downgrade() -> None:
    op.drop_table("time_entries")
    op.drop_constraint("memberships_pay_rate_check", "memberships", type_="check")
    op.drop_column("memberships", "pay_rate_cents")
