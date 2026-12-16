"""The Studio Guide (AI assistant): questions asked per business per day, for its daily limit.

Revision ID: 0104
Revises: 0103
Create Date: 2026-12-15
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision: str = "0104"
down_revision: str | None = "0103"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

CURRENT_BUSINESS = "NULLIF(current_setting('app.business_id', true), '')::uuid"


def upgrade() -> None:
    op.create_table(
        "assistant_usage",
        sa.Column("business_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("businesses.id", ondelete="CASCADE"), primary_key=True),
        sa.Column("day", sa.Date, primary_key=True),
        sa.Column("count", sa.Integer, nullable=False, server_default="0"),
    )
    op.execute("ALTER TABLE assistant_usage ENABLE ROW LEVEL SECURITY")
    op.execute("ALTER TABLE assistant_usage FORCE ROW LEVEL SECURITY")
    op.execute(f"""
        CREATE POLICY assistant_usage_tenant ON assistant_usage
        USING (business_id = {CURRENT_BUSINESS})
        WITH CHECK (business_id = {CURRENT_BUSINESS})""")
    op.execute("GRANT SELECT, INSERT, UPDATE, DELETE ON assistant_usage TO kiki_app")


def downgrade() -> None:
    op.drop_table("assistant_usage")
