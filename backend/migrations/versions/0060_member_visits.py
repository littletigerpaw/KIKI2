"""Member check-ins at the front desk.

Revision ID: 0060
Revises: 0059
Create Date: 2026-12-09
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision: str = "0060"
down_revision: str | None = "0059"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

CURRENT_BUSINESS = "NULLIF(current_setting('app.business_id', true), '')::uuid"
UUID = postgresql.UUID(as_uuid=True)


def upgrade() -> None:
    op.create_table(
        "member_visits",
        sa.Column("id", UUID, primary_key=True),
        sa.Column("business_id", UUID, sa.ForeignKey("businesses.id", ondelete="CASCADE"), nullable=False),
        sa.Column("member_id", UUID, sa.ForeignKey("members.id", ondelete="CASCADE"), nullable=False),
        sa.Column("checked_in_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.Column("by_email", sa.String(320)),
        sa.Column("override", sa.Boolean, nullable=False, server_default=sa.false()),  # let in although not active
    )
    op.create_index("ix_member_visits_member", "member_visits", ["business_id", "member_id", "checked_in_at"])
    op.execute("ALTER TABLE member_visits ENABLE ROW LEVEL SECURITY")
    op.execute("ALTER TABLE member_visits FORCE ROW LEVEL SECURITY")
    op.execute(f"""
        CREATE POLICY member_visits_tenant ON member_visits
        USING (business_id = {CURRENT_BUSINESS})
        WITH CHECK (business_id = {CURRENT_BUSINESS})""")
    op.execute("GRANT SELECT, INSERT, UPDATE, DELETE ON member_visits TO kiki_app")


def downgrade() -> None:
    op.drop_table("member_visits")
