"""Events & tickets: concerts, classes, workshops, festivals... on the same ticket engine as tours
(their dates are `sessions` with kind 'event'; orders are `ticket_orders` with kind 'event').

Revision ID: 0021
Revises: 0020
Create Date: 2026-12-03
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision: str = "0021"
down_revision: str | None = "0020"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

CURRENT_BUSINESS = "NULLIF(current_setting('app.business_id', true), '')::uuid"
UUID = postgresql.UUID(as_uuid=True)
CATEGORIES = ("music", "class", "workshop", "food", "sports", "festival", "nightlife", "community", "other")


def upgrade() -> None:
    op.create_table(
        "events",
        sa.Column("id", UUID, primary_key=True),
        sa.Column("business_id", UUID, sa.ForeignKey("businesses.id", ondelete="CASCADE"), nullable=False, index=True),
        sa.Column("name", sa.String(160), nullable=False),
        sa.Column("summary", sa.String(300), nullable=False, server_default=""),
        sa.Column("description", sa.String(8000), nullable=False, server_default=""),
        sa.Column("category", sa.String(12), nullable=False, server_default="other"),
        sa.Column("duration_minutes", sa.Integer, nullable=False),
        sa.Column("venue_name", sa.String(160)),
        sa.Column("venue_address", sa.String(300)),
        sa.Column("online_url", sa.String(500)),  # online events: shown only on confirmed tickets
        sa.Column("lineup", postgresql.ARRAY(sa.String(120)), nullable=False, server_default="{}"),  # performers, hosts, teachers
        sa.Column("min_age", sa.Integer),
        sa.Column("images", postgresql.JSONB, nullable=False, server_default="[]"),
        sa.Column("ticket_types", postgresql.JSONB, nullable=False),  # [{"name","price_cents","capacity"?}]
        sa.Column("max_per_order", sa.Integer, nullable=False, server_default="10"),
        sa.Column("cancel_hours", sa.Integer, nullable=False, server_default="48"),  # -1 = no customer cancellations
        sa.Column("active", sa.Boolean, nullable=False, server_default=sa.true()),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.CheckConstraint("duration_minutes > 0", name="events_duration_check"),
        sa.CheckConstraint(f"category IN {CATEGORIES}", name="events_category_check"),
    )
    op.execute("ALTER TABLE events ENABLE ROW LEVEL SECURITY")
    op.execute("ALTER TABLE events FORCE ROW LEVEL SECURITY")
    op.execute(f"""
        CREATE POLICY events_tenant ON events
        USING (business_id = {CURRENT_BUSINESS})
        WITH CHECK (business_id = {CURRENT_BUSINESS})""")
    op.execute("GRANT SELECT, INSERT, UPDATE, DELETE ON events TO kiki_app")


def downgrade() -> None:
    op.drop_table("events")
