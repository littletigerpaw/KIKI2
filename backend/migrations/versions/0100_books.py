"""Bookkeeping: the bookkeeper team role (sees only the books) and each month's records (an archive file of every
sale, refund and KIKI bill, whether the month is closed, whether tax was filed, notes).

Revision ID: 0100
Revises: 0099
Create Date: 2026-12-14
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision: str = "0100"
down_revision: str | None = "0099"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

CURRENT_BUSINESS = "NULLIF(current_setting('app.business_id', true), '')::uuid"


def upgrade() -> None:
    op.drop_constraint("memberships_role_check", "memberships", type_="check")
    op.create_check_constraint("memberships_role_check", "memberships", "role IN ('owner', 'admin', 'staff', 'bookkeeper')")
    op.create_table(
        "book_periods",
        sa.Column("business_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("businesses.id", ondelete="CASCADE"), primary_key=True),
        sa.Column("period", sa.String(7), primary_key=True),  # YYYY-MM
        sa.Column("file_key", sa.String(300)),
        sa.Column("size_bytes", sa.Integer),
        sa.Column("sha256", sa.String(64)),
        sa.Column("lines", sa.Integer),
        sa.Column("built_at", sa.DateTime(timezone=True)),
        sa.Column("built_by", sa.String(320)),
        sa.Column("closed_at", sa.DateTime(timezone=True)),
        sa.Column("closed_by", sa.String(320)),
        sa.Column("tax_filed_at", sa.Date),
        sa.Column("tax_filed_ref", sa.String(120)),
        sa.Column("notes", sa.Text, nullable=False, server_default=""),
    )
    op.execute("ALTER TABLE book_periods ENABLE ROW LEVEL SECURITY")
    op.execute("ALTER TABLE book_periods FORCE ROW LEVEL SECURITY")
    op.execute(f"""
        CREATE POLICY book_periods_tenant ON book_periods
        USING (business_id = {CURRENT_BUSINESS})
        WITH CHECK (business_id = {CURRENT_BUSINESS})""")
    op.execute("GRANT SELECT, INSERT, UPDATE, DELETE ON book_periods TO kiki_app")


def downgrade() -> None:
    op.drop_table("book_periods")
    op.execute("DELETE FROM memberships WHERE role = 'bookkeeper'")
    op.drop_constraint("memberships_role_check", "memberships", type_="check")
    op.create_check_constraint("memberships_role_check", "memberships", "role IN ('owner', 'admin', 'staff')")
