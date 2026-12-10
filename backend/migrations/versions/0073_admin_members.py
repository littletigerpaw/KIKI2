"""KIKI's own team with roles (super admin, support, designer, read-only). Everyone in KIKI_ADMINS is a
super admin; others are added here from KIKI admin -> Team.

Revision ID: 0073
Revises: 0072
Create Date: 2026-12-10
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "0073"
down_revision: str | None = "0072"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.create_table(
        "admin_members",
        sa.Column("email", sa.String(320), primary_key=True),  # lowercase
        sa.Column("role", sa.String(10), nullable=False),
        sa.Column("added_by", sa.String(320), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
        sa.CheckConstraint("role IN ('super', 'support', 'designer', 'viewer')", name="admin_members_role_check"),
    )


def downgrade() -> None:
    op.drop_table("admin_members")
