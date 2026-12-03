"""Restaurants: menu sections and items, online food orders, ordering settings, table reservations.

Revision ID: 0010
Revises: 0009
Create Date: 2026-12-02
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision: str = "0010"
down_revision: str | None = "0009"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

CURRENT_BUSINESS = "NULLIF(current_setting('app.business_id', true), '')::uuid"
UUID = postgresql.UUID(as_uuid=True)
TABLES = ["menu_sections", "menu_items", "food_orders", "food_order_items"]


def _business_id() -> sa.Column:
    return sa.Column("business_id", UUID, sa.ForeignKey("businesses.id", ondelete="CASCADE"), nullable=False, index=True)


def upgrade() -> None:
    # Ordering settings for restaurants.
    for name, column in [
        ("ordering_paused", sa.Column("ordering_paused", sa.Boolean, nullable=False, server_default=sa.false())),
        ("pickup_enabled", sa.Column("pickup_enabled", sa.Boolean, nullable=False, server_default=sa.true())),
        ("delivery_enabled", sa.Column("delivery_enabled", sa.Boolean, nullable=False, server_default=sa.false())),
        ("delivery_fee_cents", sa.Column("delivery_fee_cents", sa.Integer, nullable=False, server_default="0")),
        ("delivery_min_cents", sa.Column("delivery_min_cents", sa.Integer, nullable=False, server_default="0")),
        ("delivery_area", sa.Column("delivery_area", sa.String(200))),
        ("prep_minutes", sa.Column("prep_minutes", sa.Integer, nullable=False, server_default="20")),
    ]:
        op.add_column("businesses", column)

    # Table reservations reuse bookings: a "table" service holds the reservation rules.
    op.add_column("services", sa.Column("kind", sa.String(10), nullable=False, server_default="service"))
    op.add_column("services", sa.Column("max_party", sa.Integer))
    op.create_check_constraint("services_kind_check", "services", "kind IN ('service', 'table')")

    op.create_table(
        "menu_sections",
        sa.Column("id", UUID, primary_key=True),
        _business_id(),
        sa.Column("name", sa.String(80), nullable=False),
        sa.Column("description", sa.String(300)),
        sa.Column("position", sa.Integer, nullable=False, server_default="0"),
    )
    op.create_table(
        "menu_items",
        sa.Column("id", UUID, primary_key=True),
        _business_id(),
        sa.Column("section_id", UUID, sa.ForeignKey("menu_sections.id", ondelete="CASCADE"), nullable=False, index=True),
        sa.Column("name", sa.String(120), nullable=False),
        sa.Column("description", sa.String(1000), nullable=False, server_default=""),
        sa.Column("price_cents", sa.Integer, nullable=False),
        sa.Column("image_url", sa.String(2000)),
        sa.Column("tags", postgresql.ARRAY(sa.String(20)), nullable=False, server_default="{}"),
        # e.g. [{"name": "Size", "min": 1, "max": 1, "options": [{"name": "Large", "price_cents": 300}]}]
        sa.Column("choices", postgresql.JSONB, nullable=False, server_default="[]"),
        sa.Column("sold_out", sa.Boolean, nullable=False, server_default=sa.false()),
        sa.Column("position", sa.Integer, nullable=False, server_default="0"),
        sa.CheckConstraint("price_cents >= 0", name="menu_items_price_check"),
    )
    op.create_table(
        "food_orders",
        sa.Column("id", UUID, primary_key=True),
        _business_id(),
        sa.Column("number", sa.Integer, nullable=False),
        sa.Column("access_key", sa.String(40), nullable=False),  # lets a guest follow their order
        sa.Column("customer_id", UUID, sa.ForeignKey("customers.id", ondelete="SET NULL"), index=True),
        sa.Column("kind", sa.String(10), nullable=False),  # pickup | delivery
        sa.Column("name", sa.String(120), nullable=False),
        sa.Column("email", sa.String(320), nullable=False),
        sa.Column("phone", sa.String(40), nullable=False),
        sa.Column("address", postgresql.JSONB),
        sa.Column("notes", sa.String(500)),
        sa.Column("scheduled_for", sa.DateTime(timezone=True)),  # None = as soon as possible
        sa.Column("status", sa.String(20), nullable=False),
        sa.Column("subtotal_cents", sa.Integer, nullable=False),
        sa.Column("delivery_fee_cents", sa.Integer, nullable=False, server_default="0"),
        sa.Column("tip_cents", sa.Integer, nullable=False, server_default="0"),
        sa.Column("total_cents", sa.Integer, nullable=False),
        sa.Column("payment_ref", sa.String(200)),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.UniqueConstraint("business_id", "number"),
        sa.CheckConstraint("kind IN ('pickup', 'delivery')", name="food_orders_kind_check"),
        sa.CheckConstraint(
            "status IN ('new', 'preparing', 'ready', 'out_for_delivery', 'completed', 'cancelled')", name="food_orders_status_check"
        ),
    )
    op.create_table(
        "food_order_items",
        sa.Column("id", UUID, primary_key=True),
        _business_id(),
        sa.Column("order_id", UUID, sa.ForeignKey("food_orders.id", ondelete="CASCADE"), nullable=False, index=True),
        sa.Column("item_id", UUID, sa.ForeignKey("menu_items.id", ondelete="SET NULL")),
        sa.Column("name", sa.String(120), nullable=False),
        sa.Column("choices", postgresql.JSONB, nullable=False, server_default="[]"),  # what was chosen, with prices
        sa.Column("notes", sa.String(200)),
        sa.Column("unit_price_cents", sa.Integer, nullable=False),
        sa.Column("quantity", sa.Integer, nullable=False),
        sa.CheckConstraint("quantity > 0", name="food_order_items_quantity_check"),
    )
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
    op.drop_constraint("services_kind_check", "services", type_="check")
    op.drop_column("services", "max_party")
    op.drop_column("services", "kind")
    for column in ["prep_minutes", "delivery_area", "delivery_min_cents", "delivery_fee_cents", "delivery_enabled", "pickup_enabled", "ordering_paused"]:
        op.drop_column("businesses", column)
