"""Bookings: services, opening hours, closed days and booked appointments.

Revision ID: 0008
Revises: 0007
Create Date: 2026-12-02
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision: str = "0008"
down_revision: str | None = "0007"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

CURRENT_BUSINESS = "NULLIF(current_setting('app.business_id', true), '')::uuid"
UUID = postgresql.UUID(as_uuid=True)
TABLES = ["services", "opening_hours", "closures", "bookings"]


def _business_id(primary_key: bool = False) -> sa.Column:
    return sa.Column(
        "business_id", UUID, sa.ForeignKey("businesses.id", ondelete="CASCADE"), nullable=False,
        index=not primary_key, primary_key=primary_key,
    )


def upgrade() -> None:
    # Bookings happen in the business's own time zone, plus a few booking rules.
    op.add_column("businesses", sa.Column("timezone", sa.String(64), nullable=False, server_default="America/Chicago"))
    op.add_column("businesses", sa.Column("slot_minutes", sa.Integer, nullable=False, server_default="30"))
    op.add_column("businesses", sa.Column("min_notice_minutes", sa.Integer, nullable=False, server_default="60"))
    op.add_column("businesses", sa.Column("max_days_ahead", sa.Integer, nullable=False, server_default="60"))

    op.create_table(
        "services",
        sa.Column("id", UUID, primary_key=True),
        _business_id(),
        sa.Column("name", sa.String(120), nullable=False),
        sa.Column("description", sa.String(2000), nullable=False, server_default=""),
        sa.Column("duration_minutes", sa.Integer, nullable=False),
        sa.Column("buffer_minutes", sa.Integer, nullable=False, server_default="0"),  # cleanup time after
        sa.Column("price_cents", sa.Integer, nullable=False),
        sa.Column("capacity", sa.Integer, nullable=False, server_default="1"),  # >1 = tour or class
        sa.Column("staff_ids", postgresql.ARRAY(UUID)),  # who can do it; None = the business as one
        sa.Column("active", sa.Boolean, nullable=False, server_default=sa.true()),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.CheckConstraint("duration_minutes BETWEEN 5 AND 1440", name="services_duration_check"),
        sa.CheckConstraint("buffer_minutes BETWEEN 0 AND 240", name="services_buffer_check"),
        sa.CheckConstraint("price_cents >= 0", name="services_price_check"),
        sa.CheckConstraint("capacity BETWEEN 1 AND 500", name="services_capacity_check"),
    )
    op.create_table(
        "opening_hours",
        sa.Column("id", UUID, primary_key=True),
        _business_id(),
        sa.Column("weekday", sa.Integer, nullable=False),  # 0 = Monday
        sa.Column("opens", sa.Time, nullable=False),
        sa.Column("closes", sa.Time, nullable=False),
        sa.CheckConstraint("weekday BETWEEN 0 AND 6", name="opening_hours_weekday_check"),
        sa.CheckConstraint("closes > opens", name="opening_hours_order_check"),
    )
    op.create_table(
        "closures",
        _business_id(primary_key=True),
        sa.Column("day", sa.Date, primary_key=True),
        sa.Column("reason", sa.String(120)),
    )
    op.create_table(
        "bookings",
        sa.Column("id", UUID, primary_key=True),
        _business_id(),
        sa.Column("service_id", UUID, sa.ForeignKey("services.id", ondelete="SET NULL"), index=True),
        sa.Column("service_name", sa.String(120), nullable=False),  # copied, like order items
        sa.Column("staff_user_id", UUID, sa.ForeignKey("users.id", ondelete="SET NULL"), index=True),
        sa.Column("customer_id", UUID, sa.ForeignKey("customers.id", ondelete="SET NULL"), index=True),
        sa.Column("name", sa.String(120), nullable=False),
        sa.Column("email", sa.String(320), nullable=False),
        sa.Column("phone", sa.String(40)),
        sa.Column("notes", sa.String(1000)),
        sa.Column("party_size", sa.Integer, nullable=False, server_default="1"),
        sa.Column("starts_at", sa.DateTime(timezone=True), nullable=False, index=True),
        sa.Column("ends_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("blocked_until", sa.DateTime(timezone=True), nullable=False),  # ends_at + cleanup time
        sa.Column("price_cents", sa.Integer, nullable=False),
        sa.Column("status", sa.String(20), nullable=False, server_default="confirmed"),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.CheckConstraint("ends_at > starts_at AND blocked_until >= ends_at", name="bookings_times_check"),
        sa.CheckConstraint("party_size BETWEEN 1 AND 500", name="bookings_party_check"),
        sa.CheckConstraint("status IN ('confirmed', 'completed', 'no_show', 'cancelled')", name="bookings_status_check"),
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
    for column in ["max_days_ahead", "min_notice_minutes", "slot_minutes", "timezone"]:
        op.drop_column("businesses", column)
