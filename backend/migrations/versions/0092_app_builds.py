"""App builds: KIKI builds a business's store app (Android: a signed .aab to upload in its own Play Console),
and keeps the business's app signing key, encrypted, so every update is signed the same way.

Revision ID: 0092
Revises: 0091
Create Date: 2026-12-11
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision: str = "0092"
down_revision: str | None = "0091"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None
UUID = postgresql.UUID(as_uuid=True)


def upgrade() -> None:
    op.create_table(
        "app_signing_keys",
        sa.Column("business_id", UUID, sa.ForeignKey("businesses.id", ondelete="CASCADE"), primary_key=True),
        sa.Column("platform", sa.String(8), primary_key=True),  # android
        sa.Column("keystore", sa.Text, nullable=False),  # encrypted (app/secrets_box.py)
        sa.Column("password", sa.Text, nullable=False),  # encrypted
        sa.Column("alias", sa.String(40), nullable=False),
        sa.Column("sha256", sa.String(120)),  # the certificate fingerprint (public)
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
    )
    op.create_table(
        "app_builds",
        sa.Column("id", UUID, primary_key=True),
        sa.Column("business_id", UUID, sa.ForeignKey("businesses.id", ondelete="CASCADE"), nullable=False, index=True),
        sa.Column("platform", sa.String(8), nullable=False),  # android | ios
        sa.Column("status", sa.String(10), nullable=False, server_default="queued"),  # queued | building | ready | failed
        sa.Column("version_code", sa.Integer, nullable=False),
        sa.Column("version_name", sa.String(20), nullable=False),
        sa.Column("package", sa.String(150), nullable=False),
        sa.Column("file", sa.String(500)),  # in app_builds_dir (private)
        sa.Column("size_bytes", sa.Integer),
        sa.Column("error", sa.String(2000)),
        sa.Column("log_tail", sa.Text),  # for KIKI admin when a build fails
        sa.Column("requested_by", sa.String(320)),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
        sa.Column("started_at", sa.DateTime(timezone=True)),
        sa.Column("finished_at", sa.DateTime(timezone=True)),
        sa.CheckConstraint("platform IN ('android', 'ios')", name="app_builds_platform_check"),
        sa.CheckConstraint("status IN ('queued', 'building', 'ready', 'failed')", name="app_builds_status_check"),
    )


def downgrade() -> None:
    op.drop_table("app_builds")
    op.drop_table("app_signing_keys")
