"""Rental kinds (equipment, boarding, lodging) for the right words ("drop off / pick up", "check in /
check out"), and the pet a boarding stay is for.

Revision ID: 0081
Revises: 0080
Create Date: 2026-12-10
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision: str = "0081"
down_revision: str | None = "0080"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.add_column("rental_items", sa.Column("kind", sa.String(10), nullable=False, server_default="equipment"))
    op.create_check_constraint("rental_items_kind_check", "rental_items", "kind IN ('equipment', 'boarding', 'lodging')")
    op.add_column("rentals", sa.Column("profile_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("profiles.id", ondelete="SET NULL")))


def downgrade() -> None:
    op.drop_column("rentals", "profile_id")
    op.drop_constraint("rental_items_kind_check", "rental_items")
    op.drop_column("rental_items", "kind")
