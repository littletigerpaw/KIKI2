"""Team comments on KIKI Studio designs: pinned to a page and block, with replies, resolved or open.

Revision ID: 0103
Revises: 0102
Create Date: 2026-12-15
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision: str = "0103"
down_revision: str | None = "0102"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

CURRENT_BUSINESS = "NULLIF(current_setting('app.business_id', true), '')::uuid"


def upgrade() -> None:
    op.create_table(
        "site_comments",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True),
        sa.Column("business_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("businesses.id", ondelete="CASCADE"), nullable=False, index=True),
        sa.Column("site_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("sites.id", ondelete="CASCADE"), nullable=False, index=True),
        sa.Column("parent_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("site_comments.id", ondelete="CASCADE")),
        sa.Column("page_id", sa.String(64), nullable=False),
        sa.Column("node_id", sa.String(64)),
        sa.Column("body", sa.Text, nullable=False),
        sa.Column("author", sa.String(320), nullable=False),
        sa.Column("resolved_at", sa.DateTime(timezone=True)),
        sa.Column("resolved_by", sa.String(320)),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
    )
    op.execute("ALTER TABLE site_comments ENABLE ROW LEVEL SECURITY")
    op.execute("ALTER TABLE site_comments FORCE ROW LEVEL SECURITY")
    op.execute(f"""
        CREATE POLICY site_comments_tenant ON site_comments
        USING (business_id = {CURRENT_BUSINESS})
        WITH CHECK (business_id = {CURRENT_BUSINESS})""")
    op.execute("GRANT SELECT, INSERT, UPDATE, DELETE ON site_comments TO kiki_app")


def downgrade() -> None:
    op.drop_table("site_comments")
