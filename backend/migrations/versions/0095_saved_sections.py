"""Saved sections: sections a business designed in KIKI Studio and saved to reuse on any page.

Revision ID: 0095
Revises: 0094
Create Date: 2026-12-13
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision: str = "0095"
down_revision: str | None = "0094"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

CURRENT_BUSINESS = "NULLIF(current_setting('app.business_id', true), '')::uuid"


def upgrade() -> None:
    op.create_table(
        "saved_sections",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True),
        sa.Column("business_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("businesses.id", ondelete="CASCADE"), nullable=False),
        sa.Column("name", sa.String(60), nullable=False),
        sa.Column("fragment", postgresql.JSONB, nullable=False),  # {rootId, nodes}: the section and what's inside it
        sa.Column("created_by", sa.String(320)),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
    )
    op.create_index("ix_saved_sections_business", "saved_sections", ["business_id", "created_at"])
    op.execute("ALTER TABLE saved_sections ENABLE ROW LEVEL SECURITY")
    op.execute("ALTER TABLE saved_sections FORCE ROW LEVEL SECURITY")
    op.execute(f"""
        CREATE POLICY saved_sections_tenant ON saved_sections
        USING (business_id = {CURRENT_BUSINESS})
        WITH CHECK (business_id = {CURRENT_BUSINESS})""")
    op.execute("GRANT SELECT, INSERT, UPDATE, DELETE ON saved_sections TO kiki_app")


def downgrade() -> None:
    op.drop_table("saved_sections")
