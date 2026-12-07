"""Customer screens for KIKI Register: a second device facing the customer, paired with a short code.
It shows the sale live, lets the customer pick a tip and sign; signatures are kept on the order.

Revision ID: 0034
Revises: 0033
Create Date: 2026-12-07
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision: str = "0034"
down_revision: str | None = "0033"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

CURRENT_BUSINESS = "NULLIF(current_setting('app.business_id', true), '')::uuid"
UUID = postgresql.UUID(as_uuid=True)


def upgrade() -> None:
    op.create_table(
        "pos_displays",
        sa.Column("id", UUID, primary_key=True),
        sa.Column("business_id", UUID, sa.ForeignKey("businesses.id", ondelete="CASCADE"), nullable=False, index=True),
        sa.Column("code", sa.String(6)),  # shown on the Register until the customer screen pairs
        sa.Column("code_expires_at", sa.DateTime(timezone=True)),
        sa.Column("token", sa.String(48), unique=True),  # the paired customer screen's key
        sa.Column("state", postgresql.JSONB, nullable=False, server_default="{}"),  # what the screen shows
        sa.Column("tip_cents", sa.Integer),  # the customer's answer (None = not asked/answered)
        sa.Column("signed", sa.Boolean, nullable=False, server_default=sa.false()),
        sa.Column("last_seen_at", sa.DateTime(timezone=True)),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
    )
    op.execute("ALTER TABLE pos_displays ENABLE ROW LEVEL SECURITY")
    op.execute("ALTER TABLE pos_displays FORCE ROW LEVEL SECURITY")
    op.execute(f"""
        CREATE POLICY pos_displays_tenant ON pos_displays
        USING (business_id = {CURRENT_BUSINESS})
        WITH CHECK (business_id = {CURRENT_BUSINESS})""")
    op.execute("GRANT SELECT, INSERT, UPDATE, DELETE ON pos_displays TO kiki_app")
    op.add_column("orders", sa.Column("signature_png", sa.Text))  # signed on the customer screen


def downgrade() -> None:
    op.drop_column("orders", "signature_png")
    op.drop_table("pos_displays")
