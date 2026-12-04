"""Gift cards: sold on the store (or issued by the team), spent at any checkout, with a ledger.
Orders, food orders and ticket orders remember how much a gift card paid.

Revision ID: 0026
Revises: 0025
Create Date: 2026-12-03
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision: str = "0026"
down_revision: str | None = "0025"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

CURRENT_BUSINESS = "NULLIF(current_setting('app.business_id', true), '')::uuid"
UUID = postgresql.UUID(as_uuid=True)
TABLES = ["gift_cards", "gift_card_entries"]
ORDER_TABLES = ["orders", "food_orders", "ticket_orders"]


def _business_id() -> sa.Column:
    return sa.Column("business_id", UUID, sa.ForeignKey("businesses.id", ondelete="CASCADE"), nullable=False, index=True)


def upgrade() -> None:
    op.create_table(
        "gift_cards",
        sa.Column("id", UUID, primary_key=True),
        _business_id(),
        sa.Column("code", sa.String(19), nullable=False),  # XXXX-XXXX-XXXX-XXXX
        sa.Column("initial_cents", sa.Integer, nullable=False),
        sa.Column("balance_cents", sa.Integer, nullable=False),
        sa.Column("status", sa.String(10), nullable=False, server_default="active"),  # active | disabled
        sa.Column("source", sa.String(8), nullable=False),  # sold | issued (by the team, e.g. a prize)
        sa.Column("purchaser_name", sa.String(120)),
        sa.Column("purchaser_email", sa.String(320)),
        sa.Column("recipient_name", sa.String(120)),
        sa.Column("recipient_email", sa.String(320)),
        sa.Column("message", sa.String(500)),
        sa.Column("payment_ref", sa.String(64), unique=True),
        sa.Column("note", sa.String(300)),  # team only
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.UniqueConstraint("business_id", "code"),
        sa.CheckConstraint("balance_cents >= 0 AND balance_cents <= initial_cents + 10000000", name="gift_cards_balance_check"),
    )
    op.create_table(
        "gift_card_entries",  # every change to a card's balance
        sa.Column("id", UUID, primary_key=True),
        _business_id(),
        sa.Column("card_id", UUID, sa.ForeignKey("gift_cards.id", ondelete="CASCADE"), nullable=False, index=True),
        sa.Column("amount_cents", sa.Integer, nullable=False),  # + added, - spent
        sa.Column("kind", sa.String(10), nullable=False),  # issue | redeem | refund | adjust
        sa.Column("ref", sa.String(80)),  # e.g. "order:1042", "food:118", "tickets:1003", "in person"
        sa.Column("balance_after", sa.Integer, nullable=False),
        sa.Column("by_email", sa.String(320)),  # team member, for manual changes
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
    for table in ORDER_TABLES:
        op.add_column(table, sa.Column("gift_card_id", UUID, sa.ForeignKey("gift_cards.id", ondelete="SET NULL")))
        op.add_column(table, sa.Column("gift_cents", sa.Integer, nullable=False, server_default="0"))


def downgrade() -> None:
    for table in ORDER_TABLES:
        op.drop_column(table, "gift_cents")
        op.drop_column(table, "gift_card_id")
    for table in reversed(TABLES):
        op.drop_table(table)
