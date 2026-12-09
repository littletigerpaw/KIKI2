"""Customer notes and tags: the team's private notes about a customer (by email, so guests count
too) and tags like "VIP" or "Allergic to nuts".

Revision ID: 0046
Revises: 0045
Create Date: 2026-12-09
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision: str = "0046"
down_revision: str | None = "0045"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

CURRENT_BUSINESS = "NULLIF(current_setting('app.business_id', true), '')::uuid"


def upgrade() -> None:
    op.create_table(
        "customer_notes",
        sa.Column("business_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("businesses.id", ondelete="CASCADE"), primary_key=True),
        sa.Column("email", sa.String(320), primary_key=True),
        sa.Column("notes", sa.Text, nullable=False, server_default=""),
        sa.Column("tags", postgresql.ARRAY(sa.String(30)), nullable=False, server_default="{}"),
        sa.Column("updated_by", sa.String(320)),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
    )
    op.execute("ALTER TABLE customer_notes ENABLE ROW LEVEL SECURITY")
    op.execute("ALTER TABLE customer_notes FORCE ROW LEVEL SECURITY")
    op.execute(f"""
        CREATE POLICY customer_notes_tenant ON customer_notes
        USING (business_id = {CURRENT_BUSINESS})
        WITH CHECK (business_id = {CURRENT_BUSINESS})""")
    op.execute("GRANT SELECT, INSERT, UPDATE, DELETE ON customer_notes TO kiki_app")


def downgrade() -> None:
    op.drop_table("customer_notes")
