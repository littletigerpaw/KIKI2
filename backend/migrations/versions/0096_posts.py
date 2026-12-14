"""News and blog posts on businesses' sites (/news).

Revision ID: 0096
Revises: 0095
Create Date: 2026-12-13
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision: str = "0096"
down_revision: str | None = "0095"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

CURRENT_BUSINESS = "NULLIF(current_setting('app.business_id', true), '')::uuid"


def upgrade() -> None:
    op.create_table(
        "posts",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True),
        sa.Column("business_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("businesses.id", ondelete="CASCADE"), nullable=False),
        sa.Column("title", sa.String(140), nullable=False),
        sa.Column("slug", sa.String(80), nullable=False),
        sa.Column("excerpt", sa.String(300), nullable=False, server_default=""),
        sa.Column("body", sa.Text, nullable=False, server_default=""),
        sa.Column("cover_image", sa.String(1000)),
        sa.Column("cover_alt", sa.String(250), nullable=False, server_default=""),
        sa.Column("status", sa.String(12), nullable=False, server_default="draft"),
        sa.Column("published_at", sa.DateTime(timezone=True)),
        sa.Column("pinned", sa.Boolean, nullable=False, server_default=sa.false()),
        sa.Column("author", sa.String(80), nullable=False, server_default=""),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
        sa.UniqueConstraint("business_id", "slug", name="uq_posts_business_slug"),
    )
    op.create_index("ix_posts_business_published", "posts", ["business_id", "status", "published_at"])
    op.execute("ALTER TABLE posts ENABLE ROW LEVEL SECURITY")
    op.execute("ALTER TABLE posts FORCE ROW LEVEL SECURITY")
    op.execute(f"""
        CREATE POLICY posts_tenant ON posts
        USING (business_id = {CURRENT_BUSINESS})
        WITH CHECK (business_id = {CURRENT_BUSINESS})""")
    op.execute("GRANT SELECT, INSERT, UPDATE, DELETE ON posts TO kiki_app")


def downgrade() -> None:
    op.drop_table("posts")
