"""Back-in-stock alerts: shoppers who asked to be emailed when a sold-out product (or size/color)
is available again.

Revision ID: 0058
Revises: 0057
Create Date: 2026-12-09
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision: str = "0058"
down_revision: str | None = "0057"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

CURRENT_BUSINESS = "NULLIF(current_setting('app.business_id', true), '')::uuid"
UUID = postgresql.UUID(as_uuid=True)


def upgrade() -> None:
    op.create_table(
        "stock_alerts",
        sa.Column("id", UUID, primary_key=True),
        sa.Column("business_id", UUID, sa.ForeignKey("businesses.id", ondelete="CASCADE"), nullable=False),
        sa.Column("product_id", UUID, sa.ForeignKey("products.id", ondelete="CASCADE"), nullable=False),
        sa.Column("variant_id", UUID, sa.ForeignKey("product_variants.id", ondelete="CASCADE")),
        sa.Column("email", sa.String(320), nullable=False),
        sa.Column("notified_at", sa.DateTime(timezone=True)),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
    )
    op.create_index("ix_stock_alerts_waiting", "stock_alerts", ["business_id", "product_id", "notified_at"])
    op.execute("ALTER TABLE stock_alerts ENABLE ROW LEVEL SECURITY")
    op.execute("ALTER TABLE stock_alerts FORCE ROW LEVEL SECURITY")
    op.execute(f"""
        CREATE POLICY stock_alerts_tenant ON stock_alerts
        USING (business_id = {CURRENT_BUSINESS})
        WITH CHECK (business_id = {CURRENT_BUSINESS})""")
    op.execute("GRANT SELECT, INSERT, UPDATE, DELETE ON stock_alerts TO kiki_app")


def downgrade() -> None:
    op.drop_table("stock_alerts")
