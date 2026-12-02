"""Public profiles for team members customers can book (stylists, guides, therapists...).

Revision ID: 0009
Revises: 0008
Create Date: 2026-12-02
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision: str = "0009"
down_revision: str | None = "0008"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

CURRENT_BUSINESS = "NULLIF(current_setting('app.business_id', true), '')::uuid"
UUID = postgresql.UUID(as_uuid=True)


def upgrade() -> None:
    op.create_table(
        "staff_profiles",
        sa.Column("business_id", UUID, sa.ForeignKey("businesses.id", ondelete="CASCADE"), primary_key=True),
        sa.Column("user_id", UUID, sa.ForeignKey("users.id", ondelete="CASCADE"), primary_key=True),
        sa.Column("public_name", sa.String(60)),  # what customers see; empty = first name
        sa.Column("title", sa.String(80)),  # e.g. "Senior stylist"
        sa.Column("bio", sa.String(1500), nullable=False, server_default=""),
        sa.Column("photo_url", sa.String(2000)),
        sa.Column("specialties", postgresql.ARRAY(sa.String(40)), nullable=False, server_default="{}"),
        sa.Column("visible", sa.Boolean, nullable=False, server_default=sa.true()),
        sa.Column("position", sa.Integer, nullable=False, server_default="0"),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
    )
    op.execute("ALTER TABLE staff_profiles ENABLE ROW LEVEL SECURITY")
    op.execute("ALTER TABLE staff_profiles FORCE ROW LEVEL SECURITY")
    op.execute(f"""
        CREATE POLICY staff_profiles_tenant ON staff_profiles
        USING (business_id = {CURRENT_BUSINESS})
        WITH CHECK (business_id = {CURRENT_BUSINESS})""")
    op.execute("GRANT SELECT, INSERT, UPDATE, DELETE ON staff_profiles TO kiki_app")


def downgrade() -> None:
    op.drop_table("staff_profiles")
