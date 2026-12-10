"""Shipping and pickup for online orders: what the customer chose and what shipping cost.

Revision ID: 0056
Revises: 0055
Create Date: 2026-12-09
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "0056"
down_revision: str | None = "0055"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.add_column("orders", sa.Column("delivery", sa.String(6), nullable=False, server_default="ship"))  # ship | pickup
    op.add_column("orders", sa.Column("shipping_cents", sa.Integer, nullable=False, server_default="0"))


def downgrade() -> None:
    op.drop_column("orders", "shipping_cents")
    op.drop_column("orders", "delivery")
