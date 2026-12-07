"""Class packs: a business sells "10 classes for $150"; a customer's pack keeps its credits,
spent on classes/services, events or tours (one per person or ticket) with a ledger.
Bookings and ticket orders remember the pack and credits they used.

Revision ID: 0039
Revises: 0038
Create Date: 2026-12-07
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision: str = "0039"
down_revision: str | None = "0038"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

CURRENT_BUSINESS = "NULLIF(current_setting('app.business_id', true), '')::uuid"
UUID = postgresql.UUID(as_uuid=True)
TABLES = ["pack_plans", "packs", "pack_entries"]
USERS = ["bookings", "ticket_orders"]


def _business_id() -> sa.Column:
    return sa.Column("business_id", UUID, sa.ForeignKey("businesses.id", ondelete="CASCADE"), nullable=False, index=True)


def upgrade() -> None:
    op.create_table(
        "pack_plans",
        sa.Column("id", UUID, primary_key=True),
        _business_id(),
        sa.Column("name", sa.String(120), nullable=False),
        sa.Column("description", sa.String(1000), nullable=False, server_default=""),
        sa.Column("credits", sa.Integer, nullable=False),
        sa.Column("price_cents", sa.Integer, nullable=False),
        sa.Column("expires_days", sa.Integer),  # null = never expires
        # [{"kind": "service" | "event" | "tour", "id": null (all of them) | "<uuid>"}]
        sa.Column("applies_to", postgresql.JSONB, nullable=False, server_default='[{"kind": "service", "id": null}]'),
        sa.Column("active", sa.Boolean, nullable=False, server_default=sa.true()),
        sa.Column("position", sa.Integer, nullable=False, server_default="0"),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.CheckConstraint("credits > 0 AND price_cents >= 0", name="pack_plans_amounts_check"),
    )
    op.create_table(
        "packs",  # one customer's pack
        sa.Column("id", UUID, primary_key=True),
        _business_id(),
        sa.Column("plan_id", UUID, sa.ForeignKey("pack_plans.id", ondelete="SET NULL")),
        sa.Column("name", sa.String(120), nullable=False),  # the plan's name when bought
        sa.Column("customer_id", UUID, sa.ForeignKey("customers.id", ondelete="SET NULL"), index=True),
        sa.Column("holder_name", sa.String(120), nullable=False),
        sa.Column("holder_email", sa.String(320), nullable=False),
        sa.Column("credits_total", sa.Integer, nullable=False),
        sa.Column("credits_left", sa.Integer, nullable=False),
        sa.Column("applies_to", postgresql.JSONB, nullable=False),  # copied from the plan, so later plan edits don't change it
        sa.Column("expires_at", sa.DateTime(timezone=True)),
        sa.Column("price_cents", sa.Integer, nullable=False),
        sa.Column("source", sa.String(8), nullable=False),  # sold | issued (by the team)
        sa.Column("status", sa.String(10), nullable=False, server_default="active"),  # active | disabled
        sa.Column("payment_ref", sa.String(64), unique=True),
        sa.Column("card_label", sa.String(40)),
        sa.Column("platform_fee_cents", sa.Integer, nullable=False, server_default="0"),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.CheckConstraint("credits_left >= 0", name="packs_credits_check"),
    )
    op.create_table(
        "pack_entries",  # every change to a pack's credits
        sa.Column("id", UUID, primary_key=True),
        _business_id(),
        sa.Column("pack_id", UUID, sa.ForeignKey("packs.id", ondelete="CASCADE"), nullable=False, index=True),
        sa.Column("credits", sa.Integer, nullable=False),  # + added, - used
        sa.Column("kind", sa.String(8), nullable=False),  # issue | use | return | adjust
        sa.Column("ref", sa.String(80)),  # e.g. "booking:<id>", "tickets:<id>", "In person"
        sa.Column("label", sa.String(200)),  # what it was for, e.g. "Vinyasa Flow, Tue Dec 8, 6:00 PM"
        sa.Column("credits_after", sa.Integer, nullable=False),
        sa.Column("by_email", sa.String(320)),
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
    for table in USERS:
        op.add_column(table, sa.Column("pack_id", UUID, sa.ForeignKey("packs.id", ondelete="SET NULL")))
        op.add_column(table, sa.Column("pack_credits", sa.Integer, nullable=False, server_default="0"))


def downgrade() -> None:
    for table in USERS:
        op.drop_column(table, "pack_credits")
        op.drop_column(table, "pack_id")
    for table in reversed(TABLES):
        op.drop_table(table)
