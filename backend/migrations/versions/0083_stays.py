"""Stays (hotels, B&Bs, vacation rentals): weekend and seasonal nightly prices, a cleaning fee per stay,
a lodging tax rate per room type, and how many guests.

Revision ID: 0083
Revises: 0082
Create Date: 2026-12-11
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision: str = "0083"
down_revision: str | None = "0082"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.add_column("rental_items", sa.Column("weekend_price_cents", sa.Integer))  # Friday and Saturday nights
    op.add_column("rental_items", sa.Column("seasons", postgresql.JSONB, nullable=False, server_default="[]"))  # [{name, start "MM-DD", end "MM-DD", price_cents}]
    op.add_column("rental_items", sa.Column("cleaning_fee_cents", sa.Integer, nullable=False, server_default="0"))  # once per stay (per unit)
    op.add_column("rental_items", sa.Column("tax_percent", sa.Numeric(6, 3)))  # its own rate (lodging tax); null = the business's rental rate
    op.add_column("rental_items", sa.Column("max_guests", sa.Integer))  # per unit
    op.add_column("rentals", sa.Column("guests", sa.Integer))


def downgrade() -> None:
    op.drop_column("rentals", "guests")
    for col in ("max_guests", "tax_percent", "cleaning_fee_cents", "seasons", "weekend_price_cents"):
        op.drop_column("rental_items", col)
