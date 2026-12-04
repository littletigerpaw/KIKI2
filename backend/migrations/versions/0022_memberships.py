"""Memberships: recurring plans a business sells to its own customers (gym, studio, club, wine club),
billed on the business's own Stripe account. Tables are member_plans and members, because
"memberships" is the team table.

Revision ID: 0022
Revises: 0021
Create Date: 2026-12-03
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision: str = "0022"
down_revision: str | None = "0021"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

CURRENT_BUSINESS = "NULLIF(current_setting('app.business_id', true), '')::uuid"
UUID = postgresql.UUID(as_uuid=True)
TABLES = ["member_plans", "members"]


def _business_id() -> sa.Column:
    return sa.Column("business_id", UUID, sa.ForeignKey("businesses.id", ondelete="CASCADE"), nullable=False, index=True)


def upgrade() -> None:
    op.create_table(
        "member_plans",
        sa.Column("id", UUID, primary_key=True),
        _business_id(),
        sa.Column("name", sa.String(120), nullable=False),
        sa.Column("description", sa.String(2000), nullable=False, server_default=""),
        sa.Column("perks", postgresql.ARRAY(sa.String(160)), nullable=False, server_default="{}"),
        sa.Column("price_cents", sa.Integer, nullable=False),
        sa.Column("interval", sa.String(5), nullable=False),  # month | year
        sa.Column("max_members", sa.Integer),  # None = no limit
        sa.Column("active", sa.Boolean, nullable=False, server_default=sa.true()),
        sa.Column("position", sa.Integer, nullable=False, server_default="0"),
        sa.Column("stripe_price_id", sa.String(64)),  # on the business's account; reset when the price changes
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.CheckConstraint("price_cents > 0", name="member_plans_price_check"),
        sa.CheckConstraint("interval IN ('month', 'year')", name="member_plans_interval_check"),
    )
    op.create_table(
        "members",
        sa.Column("id", UUID, primary_key=True),
        _business_id(),
        sa.Column("plan_id", UUID, sa.ForeignKey("member_plans.id", ondelete="RESTRICT"), nullable=False, index=True),
        sa.Column("customer_id", UUID, sa.ForeignKey("customers.id", ondelete="SET NULL")),
        sa.Column("number", sa.Integer, nullable=False),  # member #1001, shown on their card
        sa.Column("access_key", sa.String(40), nullable=False),  # the member's private link
        sa.Column("name", sa.String(120), nullable=False),
        sa.Column("email", sa.String(320), nullable=False),
        # pending (checkout not finished) | active | trialing | past_due | canceled | unpaid | test (local, no card)
        sa.Column("status", sa.String(12), nullable=False),
        sa.Column("price_cents", sa.Integer, nullable=False),
        sa.Column("interval", sa.String(5), nullable=False),
        sa.Column("renews_at", sa.DateTime(timezone=True)),
        sa.Column("cancel_at_period_end", sa.Boolean, nullable=False, server_default=sa.false()),
        sa.Column("stripe_customer_id", sa.String(64)),
        sa.Column("stripe_subscription_id", sa.String(64), unique=True),
        sa.Column("checkout_id", sa.String(80)),
        sa.Column("started_at", sa.DateTime(timezone=True)),
        sa.Column("ended_at", sa.DateTime(timezone=True)),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.UniqueConstraint("business_id", "number"),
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
