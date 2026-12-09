"""A team member's commission on the services they do (for the team report and payroll).

Revision ID: 0052
Revises: 0051
Create Date: 2026-12-09
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "0052"
down_revision: str | None = "0051"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.add_column("memberships", sa.Column("commission_percent", sa.Numeric(5, 2)))


def downgrade() -> None:
    op.drop_column("memberships", "commission_percent")
