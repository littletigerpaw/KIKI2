"""Advanced protection (Pro and Premium): a store's own firewall rules, set by its owner. Read by the
API's firewall on every store request, so it's a platform table (no row-level security); only the
business's managers can change it (app/api/protection.py).

Revision ID: 0072
Revises: 0071
Create Date: 2026-12-10
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision: str = "0072"
down_revision: str | None = "0071"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.create_table(
        "store_protection",
        sa.Column("business_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("businesses.id", ondelete="CASCADE"), primary_key=True),
        sa.Column("enabled", sa.Boolean, nullable=False, server_default="true"),
        sa.Column("blocked_ips", postgresql.JSONB, nullable=False, server_default="[]"),  # IPs and ranges
        sa.Column("countries_mode", sa.String(10), nullable=False, server_default="off"),  # off | block | allow_only
        sa.Column("countries", postgresql.JSONB, nullable=False, server_default="[]"),  # two-letter codes, e.g. ["US", "CA"]
        sa.Column("strict_checkout", sa.Boolean, nullable=False, server_default="false"),  # tighter limits on payments and forms
        sa.Column("updated_by", sa.String(320)),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
        sa.CheckConstraint("countries_mode IN ('off', 'block', 'allow_only')", name="store_protection_mode_check"),
    )
    op.add_column("firewall_events", sa.Column("business_id", postgresql.UUID(as_uuid=True), index=True))  # a store's own rule stopped it


def downgrade() -> None:
    op.drop_column("firewall_events", "business_id")
    op.drop_table("store_protection")
