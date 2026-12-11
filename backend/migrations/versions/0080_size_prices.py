"""Price and length by pet size (a groomer: small $45 for 60 min, extra large $95 for 2 hours).

Revision ID: 0080
Revises: 0079
Create Date: 2026-12-10
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision: str = "0080"
down_revision: str | None = "0079"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.add_column("services", sa.Column("size_options", postgresql.JSONB, nullable=False, server_default="[]"))  # [{size, price_cents, minutes}]
    op.add_column("bookings", sa.Column("size", sa.String(40)))  # the size it was priced for (kept when moved)


def downgrade() -> None:
    op.drop_column("bookings", "size")
    op.drop_column("services", "size_options")
