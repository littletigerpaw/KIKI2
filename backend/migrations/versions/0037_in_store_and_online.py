"""In store vs online: each product can be sold online, in store, or both (one shared stock), and each
team member can be set to work in store, online, or both.

Revision ID: 0037
Revises: 0036
Create Date: 2026-12-07
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "0037"
down_revision: str | None = "0036"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.add_column("products", sa.Column("sell_online", sa.Boolean, nullable=False, server_default=sa.true()))
    op.add_column("products", sa.Column("sell_in_store", sa.Boolean, nullable=False, server_default=sa.true()))
    op.add_column("memberships", sa.Column("workspace", sa.String(8), nullable=False, server_default="both"))  # both | in_store | online
    op.create_check_constraint("memberships_workspace_check", "memberships", "workspace IN ('both', 'in_store', 'online')")


def downgrade() -> None:
    op.drop_constraint("memberships_workspace_check", "memberships", type_="check")
    op.drop_column("memberships", "workspace")
    op.drop_column("products", "sell_in_store")
    op.drop_column("products", "sell_online")
