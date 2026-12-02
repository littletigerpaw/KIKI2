"""Customers: shopper accounts that belong to one business each.

Revision ID: 0002
Revises: 0001
Create Date: 2026-12-01
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision: str = "0002"
down_revision: str | None = "0001"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

CURRENT_BUSINESS = "NULLIF(current_setting('app.business_id', true), '')::uuid"


def upgrade() -> None:
    op.create_table(
        "customers",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True),
        sa.Column(
            "business_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("businesses.id", ondelete="CASCADE"),
            nullable=False,
            index=True,
        ),
        sa.Column("email", sa.String(320), nullable=False),
        sa.Column("firebase_uid", sa.String(128)),
        sa.Column("display_name", sa.String(120), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.UniqueConstraint("business_id", "email"),
        sa.CheckConstraint("email = lower(email)", name="customers_email_lowercase"),
    )
    # A business only ever sees, adds or changes its own customers.
    op.execute("ALTER TABLE customers ENABLE ROW LEVEL SECURITY")
    op.execute("ALTER TABLE customers FORCE ROW LEVEL SECURITY")
    op.execute(f"""
        CREATE POLICY customers_tenant ON customers
        USING (business_id = {CURRENT_BUSINESS})
        WITH CHECK (business_id = {CURRENT_BUSINESS})""")
    op.execute("GRANT SELECT, INSERT, UPDATE, DELETE ON customers TO kiki_app")


def downgrade() -> None:
    op.drop_table("customers")
