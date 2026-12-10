"""The KIKI maintenance bot's work queue (investigate an error, propose a fix as a pull request),
and platform settings (the bot's switches, a notice shown on every dashboard).

Revision ID: 0064
Revises: 0063
Create Date: 2026-12-09
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision: str = "0064"
down_revision: str | None = "0063"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.create_table(
        "bot_tasks",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True),
        sa.Column("error_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("platform_errors.id", ondelete="CASCADE"), index=True),
        sa.Column("status", sa.String(10), nullable=False),  # queued | working | done | failed | cancelled
        sa.Column("instructions", sa.Text),  # extra notes from the admin who asked
        sa.Column("requested_by", sa.String(320), nullable=False),  # an admin's email, "key: <name>" or "auto"
        sa.Column("requested_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
        sa.Column("started_at", sa.DateTime(timezone=True)),
        sa.Column("finished_at", sa.DateTime(timezone=True)),
        sa.Column("session_id", sa.String(80)),  # the Claude session that did the work
        sa.Column("progress", sa.String(300)),  # the latest step, while it works
        sa.Column("diagnosis", sa.Text),  # what went wrong and why
        sa.Column("fix_summary", sa.Text),
        sa.Column("files_changed", postgresql.JSONB, nullable=False, server_default="[]"),
        sa.Column("tests", sa.Text),  # which tests ran and how they went
        sa.Column("confidence", sa.String(8)),  # low | medium | high
        sa.Column("branch", sa.String(120)),
        sa.Column("pr_url", sa.String(300)),
        sa.Column("cost_cents", sa.Integer),
        sa.Column("failure", sa.Text),
        sa.CheckConstraint("status IN ('queued', 'working', 'done', 'failed', 'cancelled')", name="bot_tasks_status_check"),
    )
    op.create_table(
        "platform_settings",
        sa.Column("key", sa.String(40), primary_key=True),
        sa.Column("value", postgresql.JSONB, nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
        sa.Column("updated_by", sa.String(320)),
    )


def downgrade() -> None:
    op.drop_table("platform_settings")
    op.drop_table("bot_tasks")
