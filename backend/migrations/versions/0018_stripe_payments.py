"""Stripe payments: each business's Stripe account (direct charges, Stripe carries the risk),
and the payment behind each ticket order.

Revision ID: 0018
Revises: 0017
Create Date: 2026-12-03
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "0018"
down_revision: str | None = "0017"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.add_column("businesses", sa.Column("stripe_account_id", sa.String(64), unique=True))
    op.add_column("ticket_orders", sa.Column("payment_intent_id", sa.String(64), unique=True))
    # test (no card) | authorized (held) | captured (charged) | canceled (hold released) | refunded
    op.add_column("ticket_orders", sa.Column("payment_status", sa.String(12), nullable=False, server_default="test"))
    op.add_column("ticket_orders", sa.Column("platform_fee_cents", sa.Integer, nullable=False, server_default="0"))


def downgrade() -> None:
    for column in ["platform_fee_cents", "payment_status", "payment_intent_id"]:
        op.drop_column("ticket_orders", column)
    op.drop_column("businesses", "stripe_account_id")
