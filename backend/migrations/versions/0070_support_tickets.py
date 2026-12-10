"""Support requests from businesses to KIKI: a ticket per question, with a conversation.
Platform tables (KIKI's inbox, read across businesses in KIKI admin), so no row-level security:
the owner-side endpoints filter by the business the member was checked against.

Revision ID: 0070
Revises: 0069
Create Date: 2026-12-10
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision: str = "0070"
down_revision: str | None = "0069"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.create_table(
        "support_tickets",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True),
        sa.Column("number", sa.Integer, sa.Identity(start=1001), nullable=False, unique=True),  # "#1001" in emails
        sa.Column("business_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("businesses.id", ondelete="CASCADE"), nullable=False, index=True),
        sa.Column("business_name", sa.String(120), nullable=False),
        sa.Column("requester", sa.String(320), nullable=False),  # the team member who asked
        sa.Column("topic", sa.String(12), nullable=False),  # question | problem | billing | idea
        sa.Column("subject", sa.String(200), nullable=False),
        sa.Column("page", sa.String(500)),  # where they were in the dashboard
        sa.Column("status", sa.String(10), nullable=False),  # open | waiting (on the business) | closed
        sa.Column("assigned_to", sa.String(320)),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
        sa.Column("closed_at", sa.DateTime(timezone=True)),
        sa.CheckConstraint("topic IN ('question', 'problem', 'billing', 'idea')", name="support_tickets_topic_check"),
        sa.CheckConstraint("status IN ('open', 'waiting', 'closed')", name="support_tickets_status_check"),
    )
    op.create_table(
        "support_messages",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True),
        sa.Column("ticket_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("support_tickets.id", ondelete="CASCADE"), nullable=False, index=True),
        sa.Column("side", sa.String(8), nullable=False),  # business | kiki
        sa.Column("author", sa.String(320), nullable=False),
        sa.Column("body", sa.Text, nullable=False),
        sa.Column("internal", sa.Boolean, nullable=False, server_default="false"),  # KIKI-only note, never shown to the business
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
    )


def downgrade() -> None:
    op.drop_table("support_messages")
    op.drop_table("support_tickets")
