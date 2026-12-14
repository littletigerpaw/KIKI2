"""KIKI Studio A/B tests: visitors and goals reached for each version of each test.

Revision ID: 0099
Revises: 0098
Create Date: 2026-12-14
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision: str = "0099"
down_revision: str | None = "0098"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

CURRENT_BUSINESS = "NULLIF(current_setting('app.business_id', true), '')::uuid"


def upgrade() -> None:
    op.create_table(
        "ab_stats",
        sa.Column("business_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("businesses.id", ondelete="CASCADE"), primary_key=True),
        sa.Column("experiment", sa.String(40), primary_key=True),
        sa.Column("variant", sa.String(1), primary_key=True),
        sa.Column("views", sa.Integer, nullable=False, server_default="0"),
        sa.Column("conversions", sa.Integer, nullable=False, server_default="0"),
    )
    op.execute("ALTER TABLE ab_stats ENABLE ROW LEVEL SECURITY")
    op.execute("ALTER TABLE ab_stats FORCE ROW LEVEL SECURITY")
    op.execute(f"""
        CREATE POLICY ab_stats_tenant ON ab_stats
        USING (business_id = {CURRENT_BUSINESS})
        WITH CHECK (business_id = {CURRENT_BUSINESS})""")
    op.execute("GRANT SELECT, INSERT, UPDATE, DELETE ON ab_stats TO kiki_app")


def downgrade() -> None:
    op.drop_table("ab_stats")
