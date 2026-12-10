"""KIKI platform admin: why and when a business was suspended.

Revision ID: 0062
Revises: 0061
Create Date: 2026-12-09
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "0062"
down_revision: str | None = "0061"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.add_column("businesses", sa.Column("suspended_reason", sa.String(500)))
    op.add_column("businesses", sa.Column("suspended_at", sa.DateTime(timezone=True)))


def downgrade() -> None:
    op.drop_column("businesses", "suspended_at")
    op.drop_column("businesses", "suspended_reason")
