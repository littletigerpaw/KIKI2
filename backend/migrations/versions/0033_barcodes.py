"""SKUs and barcodes on products and their options, for scanning at the Register.
Each is unique within a business (when set).

Revision ID: 0033
Revises: 0032
Create Date: 2026-12-07
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "0033"
down_revision: str | None = "0032"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    for table in ("products", "product_variants"):
        op.add_column(table, sa.Column("sku", sa.String(64)))
        op.add_column(table, sa.Column("barcode", sa.String(64)))
        for column in ("sku", "barcode"):
            op.create_index(f"{table}_{column}_unique", table, ["business_id", column], unique=True, postgresql_where=sa.text(f"{column} IS NOT NULL"))


def downgrade() -> None:
    for table in ("products", "product_variants"):
        for column in ("sku", "barcode"):
            op.drop_index(f"{table}_{column}_unique", table_name=table)
            op.drop_column(table, column)
