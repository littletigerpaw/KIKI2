"""Products, sales and orders (milestone 4: products & checkout).

Revision ID: 0003
Revises: 0002
Create Date: 2026-12-01
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision: str = "0003"
down_revision: str | None = "0002"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

CURRENT_BUSINESS = "NULLIF(current_setting('app.business_id', true), '')::uuid"
TABLES = ["products", "sales", "orders", "order_items"]
UUID = postgresql.UUID(as_uuid=True)


def _business_id() -> sa.Column:
    return sa.Column("business_id", UUID, sa.ForeignKey("businesses.id", ondelete="CASCADE"), nullable=False, index=True)


def _created_at() -> sa.Column:
    return sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False)


def upgrade() -> None:
    op.create_table(
        "products",
        sa.Column("id", UUID, primary_key=True),
        _business_id(),
        sa.Column("name", sa.String(200), nullable=False),
        sa.Column("description", sa.String(5000), nullable=False, server_default=""),
        sa.Column("price_cents", sa.Integer, nullable=False),
        sa.Column("image_url", sa.String(2000)),
        sa.Column("category", sa.String(80)),
        sa.Column("stock", sa.Integer),
        sa.Column("status", sa.String(20), nullable=False, server_default="active"),
        _created_at(),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.CheckConstraint("price_cents >= 0", name="products_price_not_negative"),
        sa.CheckConstraint("stock IS NULL OR stock >= 0", name="products_stock_not_negative"),
        sa.CheckConstraint("status IN ('active', 'draft')", name="products_status_check"),
    )
    op.create_table(
        "sales",
        sa.Column("id", UUID, primary_key=True),
        _business_id(),
        sa.Column("name", sa.String(120), nullable=False),
        sa.Column("percent_off", sa.Integer, nullable=False),
        sa.Column("code", sa.String(40)),
        sa.Column("product_ids", postgresql.ARRAY(UUID)),
        sa.Column("starts_at", sa.DateTime(timezone=True)),
        sa.Column("ends_at", sa.DateTime(timezone=True)),
        sa.Column("active", sa.Boolean, nullable=False, server_default=sa.true()),
        _created_at(),
        sa.CheckConstraint("percent_off BETWEEN 1 AND 100", name="sales_percent_range"),
        sa.CheckConstraint("code = upper(code)", name="sales_code_uppercase"),
    )
    # A discount code can only be used once per store.
    op.create_index("sales_business_code", "sales", ["business_id", "code"], unique=True, postgresql_where=sa.text("code IS NOT NULL"))
    op.create_table(
        "orders",
        sa.Column("id", UUID, primary_key=True),
        _business_id(),
        sa.Column("number", sa.Integer, nullable=False),
        sa.Column("customer_id", UUID, sa.ForeignKey("customers.id", ondelete="SET NULL"), index=True),
        sa.Column("email", sa.String(320), nullable=False),
        sa.Column("name", sa.String(120), nullable=False),
        sa.Column("shipping_address", postgresql.JSONB, nullable=False),
        sa.Column("status", sa.String(20), nullable=False),
        sa.Column("subtotal_cents", sa.Integer, nullable=False),
        sa.Column("discount_cents", sa.Integer, nullable=False, server_default="0"),
        sa.Column("total_cents", sa.Integer, nullable=False),
        sa.Column("discount_code", sa.String(40)),
        sa.Column("payment_ref", sa.String(200)),
        _created_at(),
        sa.UniqueConstraint("business_id", "number"),
        sa.CheckConstraint("status IN ('paid', 'fulfilled', 'cancelled')", name="orders_status_check"),
    )
    op.create_table(
        "order_items",
        sa.Column("id", UUID, primary_key=True),
        _business_id(),
        sa.Column("order_id", UUID, sa.ForeignKey("orders.id", ondelete="CASCADE"), nullable=False, index=True),
        sa.Column("product_id", UUID, sa.ForeignKey("products.id", ondelete="SET NULL")),
        sa.Column("name", sa.String(200), nullable=False),
        sa.Column("unit_price_cents", sa.Integer, nullable=False),
        sa.Column("quantity", sa.Integer, nullable=False),
        sa.CheckConstraint("quantity > 0", name="order_items_quantity_positive"),
    )

    # Each store only ever sees and changes its own products, sales and orders.
    for table in TABLES:
        op.execute(f"ALTER TABLE {table} ENABLE ROW LEVEL SECURITY")
        op.execute(f"ALTER TABLE {table} FORCE ROW LEVEL SECURITY")
        op.execute(f"""
            CREATE POLICY {table}_tenant ON {table}
            USING (business_id = {CURRENT_BUSINESS})
            WITH CHECK (business_id = {CURRENT_BUSINESS})""")
        op.execute(f"GRANT SELECT, INSERT, UPDATE, DELETE ON {table} TO kiki_app")


def downgrade() -> None:
    for table in reversed(TABLES):
        op.drop_table(table)
