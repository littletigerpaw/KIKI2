"""Loyalty: stamps or points customers earn on what they buy and book, and rewards (store credit
issued as a gift card) when they reach the goal.

Revision ID: 0055
Revises: 0054
Create Date: 2026-12-09
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision: str = "0055"
down_revision: str | None = "0054"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

CURRENT_BUSINESS = "NULLIF(current_setting('app.business_id', true), '')::uuid"
UUID = postgresql.UUID(as_uuid=True)


def upgrade() -> None:
    op.create_table(
        "loyalty_entries",
        sa.Column("id", UUID, primary_key=True),
        sa.Column("business_id", UUID, sa.ForeignKey("businesses.id", ondelete="CASCADE"), nullable=False),
        sa.Column("email", sa.String(320), nullable=False),
        sa.Column("points", sa.Integer, nullable=False),  # + earned / adjusted, - turned into a reward
        sa.Column("kind", sa.String(8), nullable=False),  # earn | reward | adjust
        sa.Column("source_kind", sa.String(10)),  # order | booking | tickets | food | rental (earn only)
        sa.Column("source_id", UUID),
        sa.Column("label", sa.String(200), nullable=False),
        sa.Column("gift_card_id", UUID, sa.ForeignKey("gift_cards.id", ondelete="SET NULL")),
        sa.Column("created_by", sa.String(320)),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.UniqueConstraint("business_id", "source_kind", "source_id", name="loyalty_once_per_sale"),
    )
    op.create_index("ix_loyalty_customer", "loyalty_entries", ["business_id", "email"])
    op.execute("ALTER TABLE loyalty_entries ENABLE ROW LEVEL SECURITY")
    op.execute("ALTER TABLE loyalty_entries FORCE ROW LEVEL SECURITY")
    op.execute(f"""
        CREATE POLICY loyalty_entries_tenant ON loyalty_entries
        USING (business_id = {CURRENT_BUSINESS})
        WITH CHECK (business_id = {CURRENT_BUSINESS})""")
    op.execute("GRANT SELECT, INSERT, UPDATE, DELETE ON loyalty_entries TO kiki_app")


def downgrade() -> None:
    op.drop_table("loyalty_entries")
