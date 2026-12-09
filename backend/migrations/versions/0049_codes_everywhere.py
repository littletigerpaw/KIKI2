"""Discount codes beyond the shop: a code can work on products, bookings (appointments and classes),
tickets and rentals. Bookings, ticket orders and rentals record the code and what it took off.

Revision ID: 0049
Revises: 0048
Create Date: 2026-12-09
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision: str = "0049"
down_revision: str | None = "0048"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.add_column("sales", sa.Column("applies_to", postgresql.ARRAY(sa.String(10)), nullable=False, server_default="{products}"))
    for table in ("bookings", "ticket_orders", "rentals"):
        op.add_column(table, sa.Column("discount_code", sa.String(40)))
        op.add_column(table, sa.Column("discount_cents", sa.Integer, nullable=False, server_default="0"))


def downgrade() -> None:
    for table in ("bookings", "ticket_orders", "rentals"):
        op.drop_column(table, "discount_cents")
        op.drop_column(table, "discount_code")
    op.drop_column("sales", "applies_to")
