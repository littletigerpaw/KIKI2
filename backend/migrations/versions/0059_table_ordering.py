"""Ordering from the table: a food order can be for a table (from its QR code).

Revision ID: 0059
Revises: 0058
Create Date: 2026-12-09
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "0059"
down_revision: str | None = "0058"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.add_column("food_orders", sa.Column("table_label", sa.String(20)))
    op.drop_constraint("food_orders_kind_check", "food_orders", type_="check")
    op.create_check_constraint("food_orders_kind_check", "food_orders", "kind IN ('pickup', 'delivery', 'table')")


def downgrade() -> None:
    op.execute("DELETE FROM food_orders WHERE kind = 'table'")
    op.drop_constraint("food_orders_kind_check", "food_orders", type_="check")
    op.create_check_constraint("food_orders_kind_check", "food_orders", "kind IN ('pickup', 'delivery')")
    op.drop_column("food_orders", "table_label")
