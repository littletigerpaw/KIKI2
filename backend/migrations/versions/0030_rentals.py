"""Rentals: gear, vehicles and places rented by the hour, day or night, with stock (units),
turnover time between rentals, and a damage deposit charged only if needed (card kept on file).

Revision ID: 0030
Revises: 0029
Create Date: 2026-12-04
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision: str = "0030"
down_revision: str | None = "0029"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

CURRENT_BUSINESS = "NULLIF(current_setting('app.business_id', true), '')::uuid"
UUID = postgresql.UUID(as_uuid=True)
TABLES = ["rental_items", "rentals"]


def _business_id() -> sa.Column:
    return sa.Column("business_id", UUID, sa.ForeignKey("businesses.id", ondelete="CASCADE"), nullable=False, index=True)


def upgrade() -> None:
    op.create_table(
        "rental_items",
        sa.Column("id", UUID, primary_key=True),
        _business_id(),
        sa.Column("name", sa.String(160), nullable=False),
        sa.Column("category", sa.String(60)),
        sa.Column("description", sa.String(8000), nullable=False, server_default=""),
        sa.Column("images", postgresql.JSONB, nullable=False, server_default="[]"),
        sa.Column("rate_unit", sa.String(5), nullable=False),  # hour | day | night
        sa.Column("price_cents", sa.Integer, nullable=False),  # per hour/day/night
        sa.Column("units", sa.Integer, nullable=False),  # how many identical ones (6 kayaks)
        sa.Column("min_length", sa.Integer, nullable=False, server_default="1"),  # in hours/days/nights
        sa.Column("max_length", sa.Integer, nullable=False, server_default="14"),
        sa.Column("deposit_cents", sa.Integer, nullable=False, server_default="0"),  # charged only for damage
        sa.Column("pickup_time", sa.Time, nullable=False, server_default="09:00"),  # day: pick up / night: check in
        sa.Column("return_time", sa.Time, nullable=False, server_default="17:00"),  # day: return / night: check out
        sa.Column("buffer_minutes", sa.Integer, nullable=False, server_default="0"),  # cleaning/charging between rentals
        sa.Column("location", sa.String(300)),  # where to pick it up
        sa.Column("cancel_hours", sa.Integer, nullable=False, server_default="48"),
        sa.Column("active", sa.Boolean, nullable=False, server_default=sa.true()),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.CheckConstraint("rate_unit IN ('hour', 'day', 'night')", name="rental_items_unit_check"),
        sa.CheckConstraint("units >= 1 AND price_cents >= 0 AND deposit_cents >= 0", name="rental_items_numbers_check"),
    )
    op.create_table(
        "rentals",
        sa.Column("id", UUID, primary_key=True),
        _business_id(),
        sa.Column("number", sa.Integer, nullable=False),
        sa.Column("access_key", sa.String(40), nullable=False),
        sa.Column("item_id", UUID, sa.ForeignKey("rental_items.id", ondelete="RESTRICT"), nullable=False, index=True),
        sa.Column("item_name", sa.String(160), nullable=False),
        sa.Column("rate_unit", sa.String(5), nullable=False),
        sa.Column("quantity", sa.Integer, nullable=False),
        sa.Column("length", sa.Integer, nullable=False),  # hours/days/nights
        sa.Column("starts_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("ends_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("blocked_until", sa.DateTime(timezone=True), nullable=False),  # ends_at + turnover
        sa.Column("customer_id", UUID, sa.ForeignKey("customers.id", ondelete="SET NULL")),
        sa.Column("name", sa.String(120), nullable=False),
        sa.Column("email", sa.String(320), nullable=False),
        sa.Column("phone", sa.String(40)),
        sa.Column("notes", sa.String(1000)),
        sa.Column("total_cents", sa.Integer, nullable=False),
        sa.Column("deposit_cents", sa.Integer, nullable=False, server_default="0"),
        sa.Column("status", sa.String(9), nullable=False, server_default="confirmed"),  # confirmed | out | returned | cancelled
        sa.Column("payment_ref", sa.String(200)),
        sa.Column("gift_card_id", UUID, sa.ForeignKey("gift_cards.id", ondelete="SET NULL")),
        sa.Column("gift_cents", sa.Integer, nullable=False, server_default="0"),
        sa.Column("card_customer", sa.String(64)),  # the card kept on file (Stripe) for damage
        sa.Column("card_method", sa.String(64)),
        sa.Column("damage_cents", sa.Integer, nullable=False, server_default="0"),
        sa.Column("damage_note", sa.String(500)),
        sa.Column("picked_up_at", sa.DateTime(timezone=True)),
        sa.Column("returned_at", sa.DateTime(timezone=True)),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.UniqueConstraint("business_id", "number"),
        sa.Index("rentals_busy", "item_id", "starts_at", "blocked_until"),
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
