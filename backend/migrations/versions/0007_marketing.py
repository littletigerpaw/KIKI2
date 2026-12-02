"""Marketing: ad tracking IDs per store, campaigns, visit counts, and where each order came from.

Revision ID: 0007
Revises: 0006
Create Date: 2026-12-02
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision: str = "0007"
down_revision: str | None = "0006"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

CURRENT_BUSINESS = "NULLIF(current_setting('app.business_id', true), '')::uuid"
UUID = postgresql.UUID(as_uuid=True)


def _protect(table: str) -> None:
    op.execute(f"ALTER TABLE {table} ENABLE ROW LEVEL SECURITY")
    op.execute(f"ALTER TABLE {table} FORCE ROW LEVEL SECURITY")
    op.execute(f"""
        CREATE POLICY {table}_tenant ON {table}
        USING (business_id = {CURRENT_BUSINESS})
        WITH CHECK (business_id = {CURRENT_BUSINESS})""")
    op.execute(f"GRANT SELECT, INSERT, UPDATE, DELETE ON {table} TO kiki_app")


def upgrade() -> None:
    # Ad platform tracking IDs (checked against strict patterns: they end up in the store's pages).
    op.add_column("businesses", sa.Column("meta_pixel_id", sa.String(20)))
    op.add_column("businesses", sa.Column("google_tag_id", sa.String(20)))
    op.add_column("businesses", sa.Column("tiktok_pixel_id", sa.String(30)))

    op.create_table(
        "campaigns",
        sa.Column("id", UUID, primary_key=True),
        sa.Column("business_id", UUID, sa.ForeignKey("businesses.id", ondelete="CASCADE"), nullable=False, index=True),
        sa.Column("name", sa.String(120), nullable=False),
        sa.Column("platform", sa.String(20), nullable=False),
        sa.Column("code", sa.String(60), nullable=False),  # utm_campaign
        sa.Column("landing_path", sa.String(200), nullable=False, server_default="/"),
        sa.Column("spend_cents", sa.Integer),  # what the owner spent, entered by hand for now
        sa.Column("starts_on", sa.Date),
        sa.Column("ends_on", sa.Date),
        sa.Column("notes", sa.String(1000)),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.UniqueConstraint("business_id", "code"),
        sa.CheckConstraint("spend_cents IS NULL OR spend_cents >= 0", name="campaigns_spend_check"),
    )
    _protect("campaigns")

    # Visits counted per day, source and campaign (a counter, not a row per visitor).
    op.create_table(
        "marketing_visits",
        sa.Column("business_id", UUID, sa.ForeignKey("businesses.id", ondelete="CASCADE"), primary_key=True),
        sa.Column("day", sa.Date, primary_key=True),
        sa.Column("source", sa.String(40), primary_key=True),
        sa.Column("campaign", sa.String(60), primary_key=True),
        sa.Column("visits", sa.Integer, nullable=False, server_default="0"),
    )
    _protect("marketing_visits")

    op.add_column("orders", sa.Column("utm_source", sa.String(40)))
    op.add_column("orders", sa.Column("utm_campaign", sa.String(60)))


def downgrade() -> None:
    op.drop_column("orders", "utm_campaign")
    op.drop_column("orders", "utm_source")
    op.drop_table("marketing_visits")
    op.drop_table("campaigns")
    for column in ["tiktok_pixel_id", "google_tag_id", "meta_pixel_id"]:
        op.drop_column("businesses", column)
