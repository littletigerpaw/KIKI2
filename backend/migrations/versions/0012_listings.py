"""Real estate: property listings, inquiries (leads) and customers' saved homes.

Revision ID: 0012
Revises: 0011
Create Date: 2026-12-03
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision: str = "0012"
down_revision: str | None = "0011"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

CURRENT_BUSINESS = "NULLIF(current_setting('app.business_id', true), '')::uuid"
UUID = postgresql.UUID(as_uuid=True)
TABLES = ["properties", "inquiries", "saved_properties"]


def _business_id(primary_key: bool = False) -> sa.Column:
    return sa.Column(
        "business_id", UUID, sa.ForeignKey("businesses.id", ondelete="CASCADE"), nullable=False,
        index=not primary_key, primary_key=primary_key,
    )


def upgrade() -> None:
    op.create_table(
        "properties",
        sa.Column("id", UUID, primary_key=True),
        _business_id(),
        sa.Column("title", sa.String(160), nullable=False),
        sa.Column("listing_type", sa.String(10), nullable=False),  # sale | rent
        sa.Column("status", sa.String(12), nullable=False),  # draft | active | pending | sold | rented | off_market
        sa.Column("property_type", sa.String(20), nullable=False),
        sa.Column("price_cents", sa.BigInteger, nullable=False),  # sale price, or rent per month
        sa.Column("address", postgresql.JSONB, nullable=False),
        sa.Column("show_address", sa.Boolean, nullable=False, server_default=sa.true()),
        sa.Column("city", sa.String(100), nullable=False, index=True),  # copied from the address, for search
        sa.Column("bedrooms", sa.Integer),
        sa.Column("bathrooms", sa.Numeric(3, 1)),
        sa.Column("area_sqft", sa.Integer),
        sa.Column("lot_sqft", sa.Integer),
        sa.Column("year_built", sa.Integer),
        sa.Column("parking", sa.Integer),
        sa.Column("features", postgresql.ARRAY(sa.String(40)), nullable=False, server_default="{}"),
        sa.Column("description", sa.String(8000), nullable=False, server_default=""),
        sa.Column("images", postgresql.JSONB, nullable=False, server_default="[]"),
        sa.Column("tour_url", sa.String(2000)),
        sa.Column("open_houses", postgresql.JSONB, nullable=False, server_default="[]"),  # [{"starts_at","ends_at"}]
        sa.Column("agent_id", UUID, sa.ForeignKey("users.id", ondelete="SET NULL")),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.CheckConstraint("listing_type IN ('sale', 'rent')", name="properties_listing_type_check"),
        sa.CheckConstraint("status IN ('draft', 'active', 'pending', 'sold', 'rented', 'off_market')", name="properties_status_check"),
        sa.CheckConstraint("price_cents >= 0", name="properties_price_check"),
    )
    op.create_table(
        "inquiries",
        sa.Column("id", UUID, primary_key=True),
        _business_id(),
        sa.Column("property_id", UUID, sa.ForeignKey("properties.id", ondelete="SET NULL"), index=True),
        sa.Column("property_title", sa.String(160)),  # copied, so the lead survives the listing
        sa.Column("customer_id", UUID, sa.ForeignKey("customers.id", ondelete="SET NULL"), index=True),
        sa.Column("kind", sa.String(10), nullable=False),  # question | showing
        sa.Column("name", sa.String(120), nullable=False),
        sa.Column("email", sa.String(320), nullable=False),
        sa.Column("phone", sa.String(40)),
        sa.Column("message", sa.String(2000), nullable=False, server_default=""),
        sa.Column("preferred_times", sa.String(300)),
        sa.Column("status", sa.String(12), nullable=False, server_default="new"),
        sa.Column("agent_id", UUID, sa.ForeignKey("users.id", ondelete="SET NULL")),
        sa.Column("notes", sa.String(2000)),  # the team's private notes
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.CheckConstraint("kind IN ('question', 'showing')", name="inquiries_kind_check"),
        sa.CheckConstraint("status IN ('new', 'contacted', 'showing', 'closed')", name="inquiries_status_check"),
    )
    op.create_table(
        "saved_properties",
        _business_id(primary_key=True),
        sa.Column("customer_id", UUID, sa.ForeignKey("customers.id", ondelete="CASCADE"), primary_key=True),
        sa.Column("property_id", UUID, sa.ForeignKey("properties.id", ondelete="CASCADE"), primary_key=True),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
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
