"""KIKI doesn't buy domains for businesses after all (their main address is the free KIKI one;
they can still connect a domain they own). Drops the purchase columns from 0024.

Revision ID: 0025
Revises: 0024
Create Date: 2026-12-03
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "0025"
down_revision: str | None = "0024"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

DROPPED = ["renewal_cents", "price_cents", "purchase_status", "order_id", "source"]


def upgrade() -> None:
    for column in DROPPED:
        op.drop_column("domains", column)


def downgrade() -> None:
    op.add_column("domains", sa.Column("source", sa.String(5), nullable=False, server_default="own"))
    op.add_column("domains", sa.Column("order_id", sa.String(80)))
    op.add_column("domains", sa.Column("purchase_status", sa.String(8)))
    op.add_column("domains", sa.Column("price_cents", sa.Integer))
    op.add_column("domains", sa.Column("renewal_cents", sa.Integer))
