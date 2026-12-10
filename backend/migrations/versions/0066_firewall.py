"""KIKI's own firewall: blocked IPs/ranges (by an admin, or automatically for repeated abuse) and a log
of requests it limited or blocked.

Revision ID: 0066
Revises: 0065
Create Date: 2026-12-09
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision: str = "0066"
down_revision: str | None = "0065"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.create_table(
        "firewall_blocks",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True),
        sa.Column("network", postgresql.CIDR, nullable=False),  # one IP (/32, /128) or a range
        sa.Column("reason", sa.String(300), nullable=False),
        sa.Column("created_by", sa.String(320), nullable=False),  # an admin, or "auto"
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
        sa.Column("expires_at", sa.DateTime(timezone=True)),  # null = until removed
        sa.Column("removed_at", sa.DateTime(timezone=True)),
    )
    op.create_table(
        "firewall_events",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True),
        sa.Column("ip", postgresql.INET, nullable=False),
        sa.Column("rule", sa.String(40), nullable=False),  # which limit, or "blocked"
        sa.Column("path", sa.String(300), nullable=False),  # the last request it stopped
        sa.Column("count", sa.Integer, nullable=False, server_default="1"),
        sa.Column("first_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
        sa.Column("last_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now(), index=True),
    )
    op.create_index("firewall_events_ip_rule", "firewall_events", ["ip", "rule", "last_at"])


def downgrade() -> None:
    op.drop_table("firewall_events")
    op.drop_table("firewall_blocks")
