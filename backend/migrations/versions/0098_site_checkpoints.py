"""KIKI Studio history: named checkpoints (saved by the owner) alongside published versions.

Revision ID: 0098
Revises: 0097
Create Date: 2026-12-14
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "0098"
down_revision: str | None = "0097"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.add_column("site_versions", sa.Column("kind", sa.String(20), nullable=False, server_default="publish"))
    op.add_column("site_versions", sa.Column("label", sa.String(80)))


def downgrade() -> None:
    op.drop_column("site_versions", "label")
    op.drop_column("site_versions", "kind")
