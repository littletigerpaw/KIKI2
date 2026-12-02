"""Shipping and tracking on orders: carrier, tracking number, shipped and delivered dates.

Revision ID: 0005
Revises: 0004
Create Date: 2026-12-02
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "0005"
down_revision: str | None = "0004"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.add_column("orders", sa.Column("carrier", sa.String(20)))
    op.add_column("orders", sa.Column("tracking_number", sa.String(40)))
    op.add_column("orders", sa.Column("tracking_link", sa.String(2000)))  # only for "other" carriers
    op.add_column("orders", sa.Column("shipped_at", sa.DateTime(timezone=True)))
    op.add_column("orders", sa.Column("delivered_at", sa.DateTime(timezone=True)))
    op.execute("UPDATE orders SET shipped_at = created_at WHERE status = 'fulfilled'")
    op.drop_constraint("orders_status_check", "orders", type_="check")
    op.create_check_constraint("orders_status_check", "orders", "status IN ('paid', 'fulfilled', 'delivered', 'cancelled')")
    op.create_check_constraint(
        "orders_carrier_check", "orders", "carrier IS NULL OR carrier IN ('usps', 'ups', 'fedex', 'dhl', 'other')"
    )


def downgrade() -> None:
    op.drop_constraint("orders_carrier_check", "orders", type_="check")
    op.drop_constraint("orders_status_check", "orders", type_="check")
    op.execute("UPDATE orders SET status = 'fulfilled' WHERE status = 'delivered'")
    op.create_check_constraint("orders_status_check", "orders", "status IN ('paid', 'fulfilled', 'cancelled')")
    for column in ["delivered_at", "shipped_at", "tracking_link", "tracking_number", "carrier"]:
        op.drop_column("orders", column)
