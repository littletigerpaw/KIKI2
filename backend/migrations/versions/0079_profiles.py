"""Customer profiles: the pet, vehicle, child or student a booking is for. Saved per customer email at
each business, chosen when booking, shown to the team.

Revision ID: 0079
Revises: 0078
Create Date: 2026-12-10
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision: str = "0079"
down_revision: str | None = "0078"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

CURRENT_BUSINESS = "NULLIF(current_setting('app.business_id', true), '')::uuid"
UUID = postgresql.UUID(as_uuid=True)


def upgrade() -> None:
    op.create_table(
        "profiles",
        sa.Column("id", UUID, primary_key=True),
        sa.Column("business_id", UUID, sa.ForeignKey("businesses.id", ondelete="CASCADE"), nullable=False),
        sa.Column("email", sa.String(320), nullable=False),  # the customer's (lowercase)
        sa.Column("kind", sa.String(10), nullable=False),  # pet | vehicle | child | student
        sa.Column("name", sa.String(120), nullable=False),  # "Buddy", "2019 Honda Civic", "Mia"
        sa.Column("details", postgresql.JSONB, nullable=False, server_default="{}"),
        sa.Column("archived", sa.Boolean, nullable=False, server_default="false"),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.CheckConstraint("kind IN ('pet', 'vehicle', 'child', 'student')", name="profiles_kind_check"),
    )
    op.create_index("ix_profiles_owner", "profiles", ["business_id", "email"])
    op.execute("ALTER TABLE profiles ENABLE ROW LEVEL SECURITY")
    op.execute("ALTER TABLE profiles FORCE ROW LEVEL SECURITY")
    op.execute(f"""
        CREATE POLICY profiles_tenant ON profiles
        USING (business_id = {CURRENT_BUSINESS})
        WITH CHECK (business_id = {CURRENT_BUSINESS})""")
    op.execute("GRANT SELECT, INSERT, UPDATE, DELETE ON profiles TO kiki_app")
    op.add_column("bookings", sa.Column("profile_id", UUID, sa.ForeignKey("profiles.id", ondelete="SET NULL")))


def downgrade() -> None:
    op.drop_column("bookings", "profile_id")
    op.drop_table("profiles")
