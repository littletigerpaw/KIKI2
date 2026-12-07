"""Payment safety: every started card payment is tracked so abandoned holds get released; refunds can
be partial (with their history); and orders remember which card paid ("Visa •••• 4242").

Revision ID: 0035
Revises: 0034
Create Date: 2026-12-07
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision: str = "0035"
down_revision: str | None = "0034"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

CURRENT_BUSINESS = "NULLIF(current_setting('app.business_id', true), '')::uuid"
UUID = postgresql.UUID(as_uuid=True)
CARD_LABEL = ["orders", "food_orders", "ticket_orders", "rentals", "document_payments", "gift_cards"]


def _rls(table: str) -> None:
    op.execute(f"ALTER TABLE {table} ENABLE ROW LEVEL SECURITY")
    op.execute(f"ALTER TABLE {table} FORCE ROW LEVEL SECURITY")
    op.execute(f"""
        CREATE POLICY {table}_tenant ON {table}
        USING (business_id = {CURRENT_BUSINESS})
        WITH CHECK (business_id = {CURRENT_BUSINESS})""")
    op.execute(f"GRANT SELECT, INSERT, UPDATE, DELETE ON {table} TO kiki_app")


def upgrade() -> None:
    op.create_table(
        "payment_attempts",  # a card payment that was started; resolved once used or released
        sa.Column("id", UUID, primary_key=True),
        sa.Column("business_id", UUID, sa.ForeignKey("businesses.id", ondelete="CASCADE"), nullable=False, index=True),
        sa.Column("intent_id", sa.String(64), nullable=False, unique=True),
        sa.Column("kind", sa.String(12), nullable=False),
        sa.Column("amount_cents", sa.Integer, nullable=False),
        sa.Column("resolved_at", sa.DateTime(timezone=True)),
        sa.Column("outcome", sa.String(10)),  # used | released
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.Index("payment_attempts_open", "business_id", "created_at", postgresql_where=sa.text("resolved_at IS NULL")),
    )
    _rls("payment_attempts")
    op.create_table(
        "order_refunds",
        sa.Column("id", UUID, primary_key=True),
        sa.Column("business_id", UUID, sa.ForeignKey("businesses.id", ondelete="CASCADE"), nullable=False, index=True),
        sa.Column("order_id", UUID, sa.ForeignKey("orders.id", ondelete="CASCADE"), nullable=False, index=True),
        sa.Column("amount_cents", sa.Integer, nullable=False),
        sa.Column("to_card_cents", sa.Integer, nullable=False, server_default="0"),  # back to the card (Stripe)
        sa.Column("to_gift_cents", sa.Integer, nullable=False, server_default="0"),  # back on the gift card
        sa.Column("by_hand_cents", sa.Integer, nullable=False, server_default="0"),  # cash / other machine: given back at the counter
        sa.Column("reason", sa.String(300)),
        sa.Column("items", postgresql.JSONB, nullable=False, server_default="[]"),  # [{"name","quantity"}] put back in stock
        sa.Column("by_email", sa.String(320)),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.CheckConstraint("amount_cents > 0", name="order_refunds_amount_check"),
    )
    _rls("order_refunds")
    op.add_column("orders", sa.Column("refunded_cents", sa.Integer, nullable=False, server_default="0"))
    for table in CARD_LABEL:
        op.add_column(table, sa.Column("card_label", sa.String(40)))  # "Visa •••• 4242", "Apple Pay (Visa •••• 4242)"


def downgrade() -> None:
    for table in CARD_LABEL:
        op.drop_column(table, "card_label")
    op.drop_column("orders", "refunded_cents")
    op.drop_table("order_refunds")
    op.drop_table("payment_attempts")
