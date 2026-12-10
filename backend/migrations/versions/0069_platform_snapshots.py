"""A daily snapshot of KIKI's totals (businesses, paying, monthly plan revenue...), so KIKI admin can
chart growth over time. Saved by the scheduled jobs once a day.

Revision ID: 0069
Revises: 0068
Create Date: 2026-12-10
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision: str = "0069"
down_revision: str | None = "0068"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.create_table(
        "platform_snapshots",
        sa.Column("day", sa.Date, primary_key=True),
        sa.Column("businesses", sa.Integer, nullable=False),
        sa.Column("paying", sa.Integer, nullable=False),
        sa.Column("trialing", sa.Integer, nullable=False),
        sa.Column("suspended", sa.Integer, nullable=False),
        sa.Column("mrr_cents", sa.Integer, nullable=False),
        sa.Column("sales_30d_cents", sa.BigInteger, nullable=False),
        sa.Column("by_plan", postgresql.JSONB, nullable=False, server_default="{}"),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
    )


def downgrade() -> None:
    op.drop_table("platform_snapshots")
