"""Domains bought through KIKI (Vercel Registrar): one is included with every plan.

Revision ID: 0024
Revises: 0023
Create Date: 2026-12-03
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "0024"
down_revision: str | None = "0023"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    # own (the business already had it) | kiki (KIKI bought it for them)
    op.add_column("domains", sa.Column("source", sa.String(5), nullable=False, server_default="own"))
    op.add_column("domains", sa.Column("order_id", sa.String(80)))  # the registrar order
    op.add_column("domains", sa.Column("purchase_status", sa.String(8)))  # pending | active | failed | test
    op.add_column("domains", sa.Column("price_cents", sa.Integer))  # first year
    op.add_column("domains", sa.Column("renewal_cents", sa.Integer))
    op.add_column("domains", sa.Column("verification", sa.JSON))  # Vercel's ownership records for own domains


def downgrade() -> None:
    for column in ["verification", "renewal_cents", "price_cents", "purchase_status", "order_id", "source"]:
        op.drop_column("domains", column)
