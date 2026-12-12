"""Party packages: a price that includes a number of guests, a price per extra guest, and the most
guests; a booking records how many are coming.

Revision ID: 0085
Revises: 0084
Create Date: 2026-12-11
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "0085"
down_revision: str | None = "0084"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.add_column("services", sa.Column("included_guests", sa.Integer))  # a party for up to this many at the price; null = not a party
    op.add_column("services", sa.Column("extra_guest_cents", sa.Integer, nullable=False, server_default="0"))
    op.add_column("services", sa.Column("max_guests", sa.Integer))
    op.add_column("bookings", sa.Column("guests", sa.Integer))  # parties: how many are coming


def downgrade() -> None:
    op.drop_column("bookings", "guests")
    for col in ("max_guests", "extra_guest_cents", "included_guests"):
        op.drop_column("services", col)
