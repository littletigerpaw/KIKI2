"""Design orders: the Quick-start ($300) and custom ($2,000) design packages KIKI's designers deliver.
The owner sends a brief, KIKI works on it, shares a preview, the owner approves or asks for changes.

Platform tables (KIKI's own work queue, read across businesses in KIKI admin), so no row-level
security: every owner-side query filters by the business the member was checked against.

Revision ID: 0067
Revises: 0066
Create Date: 2026-12-09
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision: str = "0067"
down_revision: str | None = "0066"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.create_table(
        "design_orders",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True),
        sa.Column("business_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("businesses.id", ondelete="CASCADE"), nullable=False, index=True),
        sa.Column("business_name", sa.String(120), nullable=False),  # at the time of the order (shown in KIKI admin)
        sa.Column("kind", sa.String(10), nullable=False),  # quick | custom
        sa.Column("status", sa.String(12), nullable=False),  # paid | in_progress | review | delivered | cancelled
        sa.Column("paid_cents", sa.Integer, nullable=False),  # 0 when a plan includes it (Premium) or KIKI gave it
        sa.Column("brief", postgresql.JSONB, nullable=False, server_default="{}"),
        sa.Column("brief_at", sa.DateTime(timezone=True)),
        sa.Column("assigned_to", sa.String(320)),  # the KIKI designer
        sa.Column("due_on", sa.Date),
        sa.Column("preview_url", sa.String(500)),
        sa.Column("revisions", sa.Integer, nullable=False, server_default="0"),
        sa.Column("internal_notes", sa.Text),  # KIKI only
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
        sa.Column("delivered_at", sa.DateTime(timezone=True)),
        sa.CheckConstraint("kind IN ('quick', 'custom')", name="design_orders_kind_check"),
        sa.CheckConstraint("status IN ('paid', 'in_progress', 'review', 'delivered', 'cancelled')", name="design_orders_status_check"),
    )
    op.create_table(
        "design_messages",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True),
        sa.Column("order_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("design_orders.id", ondelete="CASCADE"), nullable=False, index=True),
        sa.Column("side", sa.String(6), nullable=False),  # owner | kiki
        sa.Column("author", sa.String(320), nullable=False),
        sa.Column("body", sa.Text, nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
        sa.CheckConstraint("side IN ('owner', 'kiki')", name="design_messages_side_check"),
    )


def downgrade() -> None:
    op.drop_table("design_messages")
    op.drop_table("design_orders")
