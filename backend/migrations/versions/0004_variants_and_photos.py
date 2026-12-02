"""Product options (size, color...) with a variant per combination, and several photos per product.

Revision ID: 0004
Revises: 0003
Create Date: 2026-12-01
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision: str = "0004"
down_revision: str | None = "0003"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

CURRENT_BUSINESS = "NULLIF(current_setting('app.business_id', true), '')::uuid"
UUID = postgresql.UUID(as_uuid=True)


def upgrade() -> None:
    # Photos: a list instead of one link. Existing links become the first photo.
    op.add_column("products", sa.Column("images", postgresql.JSONB, nullable=False, server_default="[]"))
    op.execute("UPDATE products SET images = jsonb_build_array(image_url) WHERE image_url IS NOT NULL")
    op.drop_column("products", "image_url")

    # Options, e.g. [{"name": "Size", "values": ["S", "M", "L"]}]
    op.add_column("products", sa.Column("options", postgresql.JSONB, nullable=False, server_default="[]"))

    op.create_table(
        "product_variants",
        sa.Column("id", UUID, primary_key=True),
        sa.Column("business_id", UUID, sa.ForeignKey("businesses.id", ondelete="CASCADE"), nullable=False, index=True),
        sa.Column("product_id", UUID, sa.ForeignKey("products.id", ondelete="CASCADE"), nullable=False, index=True),
        sa.Column("values", postgresql.JSONB, nullable=False),  # ["M", "Blue"], in the order of the options
        sa.Column("price_cents", sa.Integer),  # None = the product's price
        sa.Column("stock", sa.Integer),  # None = unlimited
        sa.Column("position", sa.Integer, nullable=False, server_default="0"),
        sa.CheckConstraint("price_cents IS NULL OR price_cents >= 0", name="variants_price_not_negative"),
        sa.CheckConstraint("stock IS NULL OR stock >= 0", name="variants_stock_not_negative"),
    )
    op.execute("ALTER TABLE product_variants ENABLE ROW LEVEL SECURITY")
    op.execute("ALTER TABLE product_variants FORCE ROW LEVEL SECURITY")
    op.execute(f"""
        CREATE POLICY product_variants_tenant ON product_variants
        USING (business_id = {CURRENT_BUSINESS})
        WITH CHECK (business_id = {CURRENT_BUSINESS})""")
    op.execute("GRANT SELECT, INSERT, UPDATE, DELETE ON product_variants TO kiki_app")

    op.add_column(
        "order_items", sa.Column("variant_id", UUID, sa.ForeignKey("product_variants.id", ondelete="SET NULL"))
    )
    op.add_column("order_items", sa.Column("variant_label", sa.String(200)))


def downgrade() -> None:
    op.drop_column("order_items", "variant_label")
    op.drop_column("order_items", "variant_id")
    op.drop_table("product_variants")
    op.drop_column("products", "options")
    op.add_column("products", sa.Column("image_url", sa.String(2000)))
    op.execute("UPDATE products SET image_url = images->>0")
    op.drop_column("products", "images")
