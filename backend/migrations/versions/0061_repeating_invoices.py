"""Repeating invoices: an invoice can be sent again every week, 2 weeks, month, quarter or year.

Revision ID: 0061
Revises: 0060
Create Date: 2026-12-09
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision: str = "0061"
down_revision: str | None = "0060"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.add_column("documents", sa.Column("repeat_every", sa.String(8)))  # week | 2weeks | month | quarter | year
    op.add_column("documents", sa.Column("repeat_until", sa.Date))
    op.add_column("documents", sa.Column("next_issue_on", sa.Date))
    op.add_column("documents", sa.Column("repeat_of_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("documents.id", ondelete="SET NULL")))


def downgrade() -> None:
    for col in ("repeat_of_id", "next_issue_on", "repeat_until", "repeat_every"):
        op.drop_column("documents", col)
