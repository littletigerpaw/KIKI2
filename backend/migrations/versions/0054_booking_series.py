"""Repeating bookings belong to a series, so "this and all following" can be cancelled together.

Revision ID: 0054
Revises: 0053
Create Date: 2026-12-09
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision: str = "0054"
down_revision: str | None = "0053"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.add_column("bookings", sa.Column("series_id", postgresql.UUID(as_uuid=True)))
    op.create_index("ix_bookings_series", "bookings", ["business_id", "series_id"])


def downgrade() -> None:
    op.drop_index("ix_bookings_series", "bookings")
    op.drop_column("bookings", "series_id")
