"""Custom domains: each business can connect its own web address (proven with a DNS TXT record).

Revision ID: 0023
Revises: 0022
Create Date: 2026-12-03
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "0023"
down_revision: str | None = "0022"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.add_column("domains", sa.Column("verify_token", sa.String(40)))  # value of the _kiki-verify TXT record
    op.add_column("domains", sa.Column("checked_at", sa.DateTime(timezone=True)))
    op.add_column("domains", sa.Column("problem", sa.String(300)))  # what the last DNS check found missing
    op.add_column("domains", sa.Column("verified_at", sa.DateTime(timezone=True)))


def downgrade() -> None:
    for column in ["verified_at", "problem", "checked_at", "verify_token"]:
        op.drop_column("domains", column)
