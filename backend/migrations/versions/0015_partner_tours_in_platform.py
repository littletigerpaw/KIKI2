"""Partner-operated tours booked inside KIKI: who operates a tour, how its seats are
secured (instant allotment, or on request), and requests the agency confirms or declines.

Revision ID: 0015
Revises: 0014
Create Date: 2026-12-03
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "0015"
down_revision: str | None = "0014"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.add_column("tours", sa.Column("operator_name", sa.String(120)))  # None = run by the business itself
    op.add_column("tours", sa.Column("supplier", sa.String(12)))  # where the agency books it: fareharbor, viator, bokun...
    op.add_column("tours", sa.Column("supplier_ref", sa.String(500)))  # the operator's product link or id (team only)
    op.add_column("tours", sa.Column("commission_percent", sa.Numeric(5, 2)))
    op.add_column("tours", sa.Column("booking_mode", sa.String(10), nullable=False, server_default="instant"))
    op.add_column("tours", sa.Column("confirm_hours", sa.Integer, nullable=False, server_default="24"))
    op.create_check_constraint("tours_booking_mode_check", "tours", "booking_mode IN ('instant', 'request')")
    op.create_check_constraint(
        "tours_supplier_check", "tours", "supplier IS NULL OR supplier IN ('fareharbor', 'viator', 'bokun', 'rezdy', 'peek', 'direct')"
    )

    op.drop_constraint("ticket_orders_status_check", "ticket_orders", type_="check")
    op.create_check_constraint(
        "ticket_orders_status_check", "ticket_orders", "status IN ('requested', 'confirmed', 'declined', 'cancelled')"
    )
    op.add_column("ticket_orders", sa.Column("confirm_by", sa.DateTime(timezone=True)))  # requests only
    op.add_column("ticket_orders", sa.Column("supplier_confirmation", sa.String(100)))  # the operator's confirmation #
    op.add_column("ticket_orders", sa.Column("decided_at", sa.DateTime(timezone=True)))
    op.add_column("ticket_orders", sa.Column("decline_reason", sa.String(300)))


def downgrade() -> None:
    for column in ["decline_reason", "decided_at", "supplier_confirmation", "confirm_by"]:
        op.drop_column("ticket_orders", column)
    op.execute("UPDATE ticket_orders SET status = 'cancelled' WHERE status IN ('requested', 'declined')")
    op.drop_constraint("ticket_orders_status_check", "ticket_orders", type_="check")
    op.create_check_constraint("ticket_orders_status_check", "ticket_orders", "status IN ('confirmed', 'cancelled')")
    op.drop_constraint("tours_supplier_check", "tours", type_="check")
    op.drop_constraint("tours_booking_mode_check", "tours", type_="check")
    for column in ["confirm_hours", "booking_mode", "commission_percent", "supplier_ref", "supplier", "operator_name"]:
        op.drop_column("tours", column)
