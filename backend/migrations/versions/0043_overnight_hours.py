"""Opening hours can run past midnight: a period that closes at or before it opens ends the next
day (Friday 9pm to 2am). Only opening and closing at the same time is ruled out.

Revision ID: 0043
Revises: 0042
Create Date: 2026-12-08
"""

from collections.abc import Sequence

from alembic import op

revision: str = "0043"
down_revision: str | None = "0042"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.drop_constraint("opening_hours_order_check", "opening_hours", type_="check")
    op.create_check_constraint("opening_hours_not_empty", "opening_hours", "closes <> opens")


def downgrade() -> None:
    op.execute("DELETE FROM opening_hours WHERE closes <= opens")
    op.drop_constraint("opening_hours_not_empty", "opening_hours", type_="check")
    op.create_check_constraint("opening_hours_order_check", "opening_hours", "closes > opens")
