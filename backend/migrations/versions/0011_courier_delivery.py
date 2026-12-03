"""Courier delivery (DoorDash Drive, Uber Direct, or a test courier) and order sources
(the store itself, or delivery apps once connected).

Revision ID: 0011
Revises: 0010
Create Date: 2026-12-02
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "0011"
down_revision: str | None = "0010"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    # Who delivers: the restaurant's own drivers, or a courier service it books per order.
    op.add_column("businesses", sa.Column("delivery_by", sa.String(10), nullable=False, server_default="own"))
    op.add_column("businesses", sa.Column("courier_provider", sa.String(10)))
    op.add_column("businesses", sa.Column("courier_auto", sa.Boolean, nullable=False, server_default=sa.true()))
    op.create_check_constraint("businesses_delivery_by_check", "businesses", "delivery_by IN ('own', 'courier')")
    op.create_check_constraint(
        "businesses_courier_provider_check", "businesses", "courier_provider IS NULL OR courier_provider IN ('test', 'doordash', 'uber')"
    )

    # Where the order came from, and the courier booked for it.
    op.add_column("food_orders", sa.Column("source", sa.String(20), nullable=False, server_default="online"))
    op.add_column("food_orders", sa.Column("external_id", sa.String(100)))  # the delivery app's own order id
    op.create_check_constraint("food_orders_source_check", "food_orders", "source IN ('online', 'uber_eats', 'doordash')")
    for name, column in [
        ("courier_provider", sa.Column("courier_provider", sa.String(10))),
        ("courier_ref", sa.Column("courier_ref", sa.String(100))),
        ("courier_status", sa.Column("courier_status", sa.String(20))),
        ("courier_fee_cents", sa.Column("courier_fee_cents", sa.Integer)),
        ("courier_tracking_url", sa.Column("courier_tracking_url", sa.String(2000))),
        ("courier_name", sa.Column("courier_name", sa.String(60))),
        ("courier_eta", sa.Column("courier_eta", sa.DateTime(timezone=True))),
        ("courier_requested_at", sa.Column("courier_requested_at", sa.DateTime(timezone=True))),
    ]:
        op.add_column("food_orders", column)
    op.create_check_constraint(
        "food_orders_courier_status_check",
        "food_orders",
        "courier_status IS NULL OR courier_status IN ('requested', 'assigned', 'picked_up', 'delivered', 'cancelled', 'failed')",
    )


def downgrade() -> None:
    op.drop_constraint("food_orders_courier_status_check", "food_orders", type_="check")
    for column in ["courier_requested_at", "courier_eta", "courier_name", "courier_tracking_url", "courier_fee_cents", "courier_status", "courier_ref", "courier_provider"]:
        op.drop_column("food_orders", column)
    op.drop_constraint("food_orders_source_check", "food_orders", type_="check")
    op.drop_column("food_orders", "external_id")
    op.drop_column("food_orders", "source")
    op.drop_constraint("businesses_courier_provider_check", "businesses", type_="check")
    op.drop_constraint("businesses_delivery_by_check", "businesses", type_="check")
    for column in ["courier_auto", "courier_provider", "delivery_by"]:
        op.drop_column("businesses", column)
