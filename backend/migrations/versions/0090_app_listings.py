"""App store listings: each business can have its own app in Google Play (under KIKI's developer account by
default, or the business's own) and the Apple App Store (the business's own account, with KIKI invited as
App Manager). The owner fills in the listing and requests it; KIKI builds, submits and tracks it.

Revision ID: 0090
Revises: 0089
Create Date: 2026-12-11
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision: str = "0090"
down_revision: str | None = "0089"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

STATUSES = "('draft', 'requested', 'building', 'in_review', 'needs_info', 'live')"


def upgrade() -> None:
    op.create_table(
        "app_listings",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True),
        sa.Column("business_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("businesses.id", ondelete="CASCADE"), nullable=False, unique=True),
        sa.Column("business_name", sa.String(120), nullable=False),
        sa.Column("details", postgresql.JSONB, nullable=False, server_default="{}"),  # title, descriptions, category, support email, privacy link
        sa.Column("android_account", sa.String(4), nullable=False, server_default="kiki"),  # kiki | own
        sa.Column("android_package", sa.String(150)),  # e.g. com.kiki.app.glowbeauty
        sa.Column("android_status", sa.String(12), nullable=False, server_default="draft"),
        sa.Column("android_url", sa.String(500)),
        sa.Column("android_sha256", sa.String(1000)),  # the app's signing certificate fingerprints (for the site's assetlinks.json)
        sa.Column("ios_status", sa.String(12), nullable=False, server_default="draft"),
        sa.Column("ios_team_id", sa.String(20)),
        sa.Column("ios_invited", sa.Boolean, nullable=False, server_default="false"),  # they added KIKI as App Manager
        sa.Column("ios_url", sa.String(500)),
        sa.Column("internal_notes", sa.Text),  # KIKI only
        sa.Column("requested_at", sa.DateTime(timezone=True)),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
        sa.CheckConstraint("android_account IN ('kiki', 'own')", name="app_listings_account_check"),
        sa.CheckConstraint(f"android_status IN {STATUSES}", name="app_listings_android_status_check"),
        sa.CheckConstraint(f"ios_status IN {STATUSES}", name="app_listings_ios_status_check"),
    )


def downgrade() -> None:
    op.drop_table("app_listings")
