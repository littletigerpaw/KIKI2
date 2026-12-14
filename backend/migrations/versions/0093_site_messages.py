"""Messages from contact forms on businesses' KIKI Studio sites: the business's inbox (Customers → Messages).

Revision ID: 0093
Revises: 0092
Create Date: 2026-12-13
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision: str = "0093"
down_revision: str | None = "0092"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

CURRENT_BUSINESS = "NULLIF(current_setting('app.business_id', true), '')::uuid"


def upgrade() -> None:
    op.create_table(
        "site_messages",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True),
        sa.Column("business_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("businesses.id", ondelete="CASCADE"), nullable=False),
        sa.Column("name", sa.String(120), nullable=False, server_default=""),
        sa.Column("email", sa.String(320), nullable=False),
        sa.Column("phone", sa.String(40)),
        sa.Column("message", sa.String(5000), nullable=False, server_default=""),
        sa.Column("fields", postgresql.JSONB, nullable=False, server_default="[]"),  # [[label, value], ...] from the form
        sa.Column("form", sa.String(80), nullable=False, server_default=""),  # which form (its title)
        sa.Column("page", sa.String(200), nullable=False, server_default=""),
        sa.Column("status", sa.String(10), nullable=False, server_default="new"),  # new | done | archived
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
        sa.CheckConstraint("status IN ('new', 'done', 'archived')", name="site_messages_status_check"),
    )
    op.create_index("ix_site_messages_business", "site_messages", ["business_id", "created_at"])
    op.execute("ALTER TABLE site_messages ENABLE ROW LEVEL SECURITY")
    op.execute("ALTER TABLE site_messages FORCE ROW LEVEL SECURITY")
    op.execute(f"""
        CREATE POLICY site_messages_tenant ON site_messages
        USING (business_id = {CURRENT_BUSINESS})
        WITH CHECK (business_id = {CURRENT_BUSINESS})""")
    op.execute("GRANT SELECT, INSERT, UPDATE, DELETE ON site_messages TO kiki_app")


def downgrade() -> None:
    op.drop_table("site_messages")
