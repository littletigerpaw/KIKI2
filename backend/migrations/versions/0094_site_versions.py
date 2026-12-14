"""Version history for KIKI Studio sites: every publish is kept (the last 50), so an owner can bring an earlier
version back into the editor. Sites already published start with their live version.

Revision ID: 0094
Revises: 0093
Create Date: 2026-12-13
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision: str = "0094"
down_revision: str | None = "0093"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

CURRENT_BUSINESS = "NULLIF(current_setting('app.business_id', true), '')::uuid"


def upgrade() -> None:
    op.create_table(
        "site_versions",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True),
        sa.Column("business_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("businesses.id", ondelete="CASCADE"), nullable=False),
        sa.Column("site_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("sites.id", ondelete="CASCADE"), nullable=False),
        sa.Column("design", postgresql.JSONB, nullable=False),
        sa.Column("published_by", sa.String(320)),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
    )
    op.create_index("ix_site_versions_site", "site_versions", ["site_id", "created_at"])
    op.execute("ALTER TABLE site_versions ENABLE ROW LEVEL SECURITY")
    op.execute("ALTER TABLE site_versions FORCE ROW LEVEL SECURITY")
    op.execute(f"""
        CREATE POLICY site_versions_tenant ON site_versions
        USING (business_id = {CURRENT_BUSINESS})
        WITH CHECK (business_id = {CURRENT_BUSINESS})""")
    op.execute("GRANT SELECT, INSERT, UPDATE, DELETE ON site_versions TO kiki_app")
    op.execute("""INSERT INTO site_versions (id, business_id, site_id, design, created_at)
                  SELECT gen_random_uuid(), business_id, id, published_design, COALESCE(published_at, now())
                  FROM sites WHERE published_design IS NOT NULL""")


def downgrade() -> None:
    op.drop_table("site_versions")
