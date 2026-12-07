"""Point of sale: in-person sales become orders (source 'pos'), paid by card reader, by the customer's
phone (QR code), cash or gift card. Card-reader and phone payments wait as 'pending' orders (holding
their stock) until paid or cancelled.

Revision ID: 0032
Revises: 0031
Create Date: 2026-12-04
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "0032"
down_revision: str | None = "0031"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.add_column("businesses", sa.Column("terminal_location_id", sa.String(64)))  # Stripe Terminal location (card readers)
    op.add_column("orders", sa.Column("source", sa.String(6), nullable=False, server_default="online"))  # online | pos
    op.add_column("orders", sa.Column("pay_method", sa.String(8)))  # card | reader | phone | cash | gift
    op.add_column("orders", sa.Column("tip_cents", sa.Integer, nullable=False, server_default="0"))
    op.add_column("orders", sa.Column("sold_by", sa.String(320)))  # the team member at the counter
    op.add_column("orders", sa.Column("pay_key", sa.String(40)))  # the customer's pay-on-your-phone link
    op.add_column("orders", sa.Column("reader_id", sa.String(64)))  # the card reader a pending sale is on
    # pending: an in-person sale waiting for the card reader or the customer's phone
    op.drop_constraint("orders_status_check", "orders", type_="check")
    op.create_check_constraint("orders_status_check", "orders", "status IN ('pending', 'paid', 'fulfilled', 'delivered', 'cancelled')")


def downgrade() -> None:
    op.execute("UPDATE orders SET status = 'cancelled' WHERE status = 'pending'")
    op.drop_constraint("orders_status_check", "orders", type_="check")
    op.create_check_constraint("orders_status_check", "orders", "status IN ('paid', 'fulfilled', 'delivered', 'cancelled')")
    for column in ["reader_id", "pay_key", "sold_by", "tip_cents", "pay_method", "source"]:
        op.drop_column("orders", column)
    op.drop_column("businesses", "terminal_location_id")
