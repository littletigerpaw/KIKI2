"""Home services: services done at the customer's address (with a service area by ZIP code), and
photos the team adds to a booking (before / after).

Revision ID: 0084
Revises: 0083
Create Date: 2026-12-11
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision: str = "0084"
down_revision: str | None = "0083"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.add_column("services", sa.Column("at_customer", sa.Boolean, nullable=False, server_default="false"))  # we come to you
    op.add_column("bookings", sa.Column("address", sa.String(300)))  # where the visit is
    op.add_column("bookings", sa.Column("zip", sa.String(10)))
    op.add_column("bookings", sa.Column("photos", postgresql.JSONB, nullable=False, server_default="[]"))  # [{url, caption, at}]


def downgrade() -> None:
    for col in ("photos", "zip", "address"):
        op.drop_column("bookings", col)
    op.drop_column("services", "at_customer")
