"""Travel agency: partner tours resold from other operators (FareHarbor, Viator, others),
click counts, a commission log, and the agency's accreditation numbers.

Revision ID: 0014
Revises: 0013
Create Date: 2026-12-03
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision: str = "0014"
down_revision: str | None = "0013"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

CURRENT_BUSINESS = "NULLIF(current_setting('app.business_id', true), '')::uuid"
UUID = postgresql.UUID(as_uuid=True)
TABLES = ["partner_tours", "partner_clicks", "partner_bookings"]


def upgrade() -> None:
    # IATA / IATAN / CLIA numbers, Seller of Travel registrations, affiliate ids.
    op.add_column("businesses", sa.Column("travel_profile", postgresql.JSONB, nullable=False, server_default="{}"))

    op.create_table(
        "partner_tours",
        sa.Column("id", UUID, primary_key=True),
        sa.Column("business_id", UUID, sa.ForeignKey("businesses.id", ondelete="CASCADE"), nullable=False, index=True),
        sa.Column("provider", sa.String(12), nullable=False),  # fareharbor | viator | other
        sa.Column("operator_name", sa.String(120), nullable=False),
        sa.Column("name", sa.String(160), nullable=False),
        sa.Column("summary", sa.String(300), nullable=False, server_default=""),
        sa.Column("location", sa.String(120)),
        sa.Column("image_url", sa.String(2000)),
        sa.Column("price_from_cents", sa.Integer),
        sa.Column("duration_minutes", sa.Integer),
        sa.Column("booking_url", sa.String(2000), nullable=False),
        sa.Column("commission_percent", sa.Numeric(5, 2)),
        sa.Column("active", sa.Boolean, nullable=False, server_default=sa.true()),
        sa.Column("position", sa.Integer, nullable=False, server_default="0"),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.CheckConstraint("provider IN ('fareharbor', 'viator', 'other')", name="partner_tours_provider_check"),
    )
    # "Book" clicks counted per day (a counter, not a row per visitor).
    op.create_table(
        "partner_clicks",
        sa.Column("business_id", UUID, sa.ForeignKey("businesses.id", ondelete="CASCADE"), primary_key=True),
        sa.Column("partner_tour_id", UUID, sa.ForeignKey("partner_tours.id", ondelete="CASCADE"), primary_key=True),
        sa.Column("day", sa.Date, primary_key=True),
        sa.Column("clicks", sa.Integer, nullable=False, server_default="0"),
    )
    # Bookings the agency was credited for, to reconcile commission payouts.
    op.create_table(
        "partner_bookings",
        sa.Column("id", UUID, primary_key=True),
        sa.Column("business_id", UUID, sa.ForeignKey("businesses.id", ondelete="CASCADE"), nullable=False, index=True),
        sa.Column("partner_tour_id", UUID, sa.ForeignKey("partner_tours.id", ondelete="SET NULL")),
        sa.Column("tour_name", sa.String(160), nullable=False),  # copied
        sa.Column("operator_name", sa.String(120), nullable=False),  # copied
        sa.Column("provider", sa.String(12), nullable=False),
        sa.Column("reference", sa.String(100)),  # the operator's booking number
        sa.Column("customer_name", sa.String(120)),
        sa.Column("travel_date", sa.Date),
        sa.Column("travelers", sa.Integer),
        sa.Column("gross_cents", sa.Integer, nullable=False),
        sa.Column("commission_cents", sa.Integer, nullable=False),
        sa.Column("status", sa.String(10), nullable=False, server_default="pending"),
        sa.Column("notes", sa.String(1000)),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.CheckConstraint("status IN ('pending', 'paid', 'cancelled')", name="partner_bookings_status_check"),
        sa.CheckConstraint("gross_cents >= 0 AND commission_cents >= 0", name="partner_bookings_money_check"),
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
    op.drop_column("businesses", "travel_profile")
