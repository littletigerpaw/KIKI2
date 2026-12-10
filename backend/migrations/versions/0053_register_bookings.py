"""Checking out bookings at the KIKI Register: a sale's line can be a booking (what's left to pay
for it), and a booking remembers the sale that settled it.

Revision ID: 0053
Revises: 0052
Create Date: 2026-12-09
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision: str = "0053"
down_revision: str | None = "0052"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.add_column("order_items", sa.Column("booking_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("bookings.id", ondelete="SET NULL")))
    op.add_column("bookings", sa.Column("settled_order_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("orders.id", ondelete="SET NULL")))


def downgrade() -> None:
    op.drop_column("bookings", "settled_order_id")
    op.drop_column("order_items", "booking_id")
