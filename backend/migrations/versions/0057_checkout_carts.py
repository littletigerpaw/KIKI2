"""Abandoned cart reminders: carts saved once a shopper enters their email at checkout, the one
reminder sent if they don't order, and the order it recovered.

Revision ID: 0057
Revises: 0056
Create Date: 2026-12-09
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision: str = "0057"
down_revision: str | None = "0056"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

CURRENT_BUSINESS = "NULLIF(current_setting('app.business_id', true), '')::uuid"
UUID = postgresql.UUID(as_uuid=True)


def upgrade() -> None:
    op.create_table(
        "checkout_carts",
        sa.Column("id", UUID, primary_key=True),
        sa.Column("business_id", UUID, sa.ForeignKey("businesses.id", ondelete="CASCADE"), nullable=False),
        sa.Column("email", sa.String(320), nullable=False),
        sa.Column("name", sa.String(120)),
        sa.Column("items", postgresql.JSONB, nullable=False),
        sa.Column("code", sa.String(40)),
        sa.Column("total_cents", sa.Integer, nullable=False, server_default="0"),
        sa.Column("token", sa.String(40), nullable=False, unique=True),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.Column("reminded_at", sa.DateTime(timezone=True)),
        sa.Column("order_id", UUID, sa.ForeignKey("orders.id", ondelete="SET NULL")),  # the order that followed
        sa.Column("recovered", sa.Boolean, nullable=False, server_default=sa.false()),  # ordered after the reminder
        sa.Column("opted_out", sa.Boolean, nullable=False, server_default=sa.false()),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
    )
    op.create_index("ix_checkout_carts_email", "checkout_carts", ["business_id", "email"])
    op.execute("ALTER TABLE checkout_carts ENABLE ROW LEVEL SECURITY")
    op.execute("ALTER TABLE checkout_carts FORCE ROW LEVEL SECURITY")
    op.execute(f"""
        CREATE POLICY checkout_carts_tenant ON checkout_carts
        USING (business_id = {CURRENT_BUSINESS})
        WITH CHECK (business_id = {CURRENT_BUSINESS})""")
    op.execute("GRANT SELECT, INSERT, UPDATE, DELETE ON checkout_carts TO kiki_app")


def downgrade() -> None:
    op.drop_table("checkout_carts")
