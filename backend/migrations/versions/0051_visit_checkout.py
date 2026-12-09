"""Checking out a booking at the visit: what was taken there (cash, a card machine...), the tip,
and when. Reports count this instead of assuming the listed price was paid.

Revision ID: 0051
Revises: 0050
Create Date: 2026-12-09
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "0051"
down_revision: str | None = "0050"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.add_column("bookings", sa.Column("visit_paid_cents", sa.Integer, nullable=False, server_default="0"))
    op.add_column("bookings", sa.Column("tip_cents", sa.Integer, nullable=False, server_default="0"))
    op.add_column("bookings", sa.Column("visit_method", sa.String(8)))  # cash | card | other
    op.add_column("bookings", sa.Column("visit_ref", sa.String(60)))  # a card machine's receipt number
    op.add_column("bookings", sa.Column("checked_out_at", sa.DateTime(timezone=True)))
    op.add_column("bookings", sa.Column("checked_out_by", sa.String(320)))


def downgrade() -> None:
    for col in ("checked_out_by", "checked_out_at", "visit_ref", "visit_method", "tip_cents", "visit_paid_cents"):
        op.drop_column("bookings", col)
