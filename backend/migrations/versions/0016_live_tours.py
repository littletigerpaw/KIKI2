"""Live partner tours: availability and booking come straight from the operator's system.

Revision ID: 0016
Revises: 0015
Create Date: 2026-12-03
"""

from collections.abc import Sequence

from alembic import op

revision: str = "0016"
down_revision: str | None = "0015"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.drop_constraint("tours_booking_mode_check", "tours", type_="check")
    op.create_check_constraint("tours_booking_mode_check", "tours", "booking_mode IN ('instant', 'request', 'live')")
    op.drop_constraint("tours_supplier_check", "tours", type_="check")
    op.create_check_constraint(
        "tours_supplier_check", "tours",
        "supplier IS NULL OR supplier IN ('fareharbor', 'viator', 'bokun', 'rezdy', 'peek', 'direct', 'test')",
    )
    # A live departure is saved locally the first time someone books it (for passenger lists).
    op.create_index("sessions_parent_start", "sessions", ["parent_id", "starts_at"])


def downgrade() -> None:
    op.drop_index("sessions_parent_start", "sessions")
    op.execute("UPDATE tours SET supplier = 'direct' WHERE supplier = 'test'")
    op.execute("UPDATE tours SET booking_mode = 'request' WHERE booking_mode = 'live'")
    op.drop_constraint("tours_supplier_check", "tours", type_="check")
    op.create_check_constraint("tours_supplier_check", "tours", "supplier IS NULL OR supplier IN ('fareharbor', 'viator', 'bokun', 'rezdy', 'peek', 'direct')")
    op.drop_constraint("tours_booking_mode_check", "tours", type_="check")
    op.create_check_constraint("tours_booking_mode_check", "tours", "booking_mode IN ('instant', 'request')")
