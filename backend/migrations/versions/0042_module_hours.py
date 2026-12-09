"""Hours & rules for every module: opening hours get a scope ("" = the business's shared hours,
or a module like "menu" that keeps its own), and each module's rules (notice, how far ahead,
cancellation, last orders, ticket sales cutoff) live in businesses.module_rules.

Revision ID: 0042
Revises: 0041
Create Date: 2026-12-08
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision: str = "0042"
down_revision: str | None = "0041"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.add_column("opening_hours", sa.Column("scope", sa.String(16), nullable=False, server_default=""))
    op.create_index("ix_opening_hours_scope", "opening_hours", ["business_id", "scope", "weekday"])
    # {"menu": {"own_hours": true, "last_order_minutes": 15}, "bookings": {"cancel_hours": 24}, ...}
    op.add_column("businesses", sa.Column("module_rules", postgresql.JSONB, nullable=False, server_default="{}"))


def downgrade() -> None:
    op.drop_column("businesses", "module_rules")
    op.execute("DELETE FROM opening_hours WHERE scope <> ''")
    op.drop_index("ix_opening_hours_scope", "opening_hours")
    op.drop_column("opening_hours", "scope")
