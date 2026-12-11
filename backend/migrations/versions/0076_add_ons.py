"""Service add-ons (hot stones +$20, +15 minutes): offered on a service, chosen when booking. They add
to the price and the length (so the free-time check needs the longer slot).

Revision ID: 0076
Revises: 0075
Create Date: 2026-12-10
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision: str = "0076"
down_revision: str | None = "0075"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.add_column("services", sa.Column("add_ons", postgresql.JSONB, nullable=False, server_default="[]"))  # [{name, price_cents, minutes}]
    op.add_column("bookings", sa.Column("add_ons", postgresql.JSONB, nullable=False, server_default="[]"))  # the ones chosen


def downgrade() -> None:
    op.drop_column("bookings", "add_ons")
    op.drop_column("services", "add_ons")
