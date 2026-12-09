"""Paying for appointments and classes online: each service is paid at the visit (as before), with
a deposit online, or in full online. Bookings record what was paid and refunded.

Revision ID: 0048
Revises: 0047
Create Date: 2026-12-09
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "0048"
down_revision: str | None = "0047"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.add_column("services", sa.Column("pay_mode", sa.String(8), nullable=False, server_default="visit"))  # visit | deposit | full
    op.add_column("services", sa.Column("deposit_cents", sa.Integer, nullable=False, server_default="0"))  # per person
    op.add_column("bookings", sa.Column("paid_cents", sa.Integer, nullable=False, server_default="0"))
    op.add_column("bookings", sa.Column("refunded_cents", sa.Integer, nullable=False, server_default="0"))
    op.add_column("bookings", sa.Column("payment_ref", sa.String(200)))
    op.add_column("bookings", sa.Column("card_label", sa.String(40)))


def downgrade() -> None:
    for col in ("card_label", "payment_ref", "refunded_cents", "paid_cents"):
        op.drop_column("bookings", col)
    op.drop_column("services", "deposit_cents")
    op.drop_column("services", "pay_mode")
