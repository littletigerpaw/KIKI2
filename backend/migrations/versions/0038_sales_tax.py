"""Sales tax (simple): each business sets its rate, the name on receipts, and which areas are taxed;
products can be marked not taxable. Orders, food orders, rentals and ticket orders keep the tax charged.

Revision ID: 0038
Revises: 0037
Create Date: 2026-12-07
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision: str = "0038"
down_revision: str | None = "0037"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None
TAXED = ["orders", "food_orders", "rentals", "ticket_orders"]


def upgrade() -> None:
    op.add_column("businesses", sa.Column("tax_rate", sa.Numeric(6, 4), nullable=False, server_default="0"))  # percent, e.g. 8.2500
    op.add_column("businesses", sa.Column("tax_label", sa.String(40), nullable=False, server_default="Sales tax"))
    # products (online and in store) | food | rentals | tickets
    op.add_column("businesses", sa.Column("tax_on", postgresql.JSONB, nullable=False, server_default='["products", "food"]'))
    op.add_column("products", sa.Column("taxable", sa.Boolean, nullable=False, server_default=sa.true()))
    for table in TAXED:
        op.add_column(table, sa.Column("tax_cents", sa.Integer, nullable=False, server_default="0"))


def downgrade() -> None:
    for table in TAXED:
        op.drop_column(table, "tax_cents")
    op.drop_column("products", "taxable")
    for column in ["tax_on", "tax_label", "tax_rate"]:
        op.drop_column("businesses", column)
