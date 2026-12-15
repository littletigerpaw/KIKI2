"""Search engine verification codes a business adds to its store (Google Search Console, Bing Webmaster Tools).

Revision ID: 0101
Revises: 0100
Create Date: 2026-12-14
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "0101"
down_revision: str | None = "0100"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.add_column("businesses", sa.Column("google_verification", sa.String(100)))
    op.add_column("businesses", sa.Column("bing_verification", sa.String(100)))


def downgrade() -> None:
    op.drop_column("businesses", "bing_verification")
    op.drop_column("businesses", "google_verification")
