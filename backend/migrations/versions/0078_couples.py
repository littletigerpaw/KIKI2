"""Side-by-side appointments (a couples massage): a service can need several team members at the
same time; the booking is for that many people and keeps who else is working on it.

Revision ID: 0078
Revises: 0077
Create Date: 2026-12-10
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision: str = "0078"
down_revision: str | None = "0077"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.add_column("services", sa.Column("staff_needed", sa.Integer, nullable=False, server_default="1"))  # 2 = a couples treatment
    op.add_column("bookings", sa.Column("extra_staff_ids", postgresql.ARRAY(postgresql.UUID(as_uuid=True)), nullable=False, server_default="{}"))


def downgrade() -> None:
    op.drop_column("bookings", "extra_staff_ids")
    op.drop_column("services", "staff_needed")
