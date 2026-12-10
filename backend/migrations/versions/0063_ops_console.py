"""KIKI ops console: errors caught in the API and the browser, scheduled job runs, and API keys
for KIKI's own tools (e.g. a maintenance bot). Platform-wide tables, only read through /admin.

Revision ID: 0063
Revises: 0062
Create Date: 2026-12-09
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision: str = "0063"
down_revision: str | None = "0062"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def _id() -> sa.Column:
    return sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True)


def upgrade() -> None:
    op.create_table(
        "platform_errors",
        _id(),
        sa.Column("fingerprint", sa.String(64), nullable=False, index=True),  # the same error groups together
        sa.Column("source", sa.String(8), nullable=False),  # api | web
        sa.Column("kind", sa.String(120), nullable=False),  # e.g. KeyError, TypeError
        sa.Column("message", sa.Text, nullable=False),
        sa.Column("where", sa.String(300), nullable=False),  # "GET /businesses/{business_id}/orders" or a page URL
        sa.Column("traceback", sa.Text),
        sa.Column("business_id", postgresql.UUID(as_uuid=True)),
        sa.Column("user_email", sa.String(320)),
        sa.Column("user_agent", sa.String(300)),
        sa.Column("count", sa.Integer, nullable=False, server_default="1"),
        sa.Column("first_seen", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
        sa.Column("last_seen", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
        sa.Column("resolved_at", sa.DateTime(timezone=True)),
        sa.Column("resolved_by", sa.String(320)),
        sa.Column("note", sa.Text),  # what was done about it
        sa.CheckConstraint("source IN ('api', 'web')", name="platform_errors_source_check"),
    )
    op.create_index("platform_errors_open", "platform_errors", ["last_seen"], postgresql_where=sa.text("resolved_at IS NULL"))
    op.create_table(
        "job_runs",
        _id(),
        sa.Column("trigger", sa.String(10), nullable=False),  # schedule | admin
        sa.Column("started_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
        sa.Column("finished_at", sa.DateTime(timezone=True)),
        sa.Column("results", postgresql.JSONB, nullable=False, server_default="{}"),  # job -> how many it did
        sa.Column("failed", postgresql.JSONB, nullable=False, server_default="{}"),  # job -> error message
    )
    op.create_index("job_runs_started", "job_runs", ["started_at"])
    op.create_table(
        "admin_keys",
        _id(),
        sa.Column("name", sa.String(80), nullable=False),
        sa.Column("prefix", sa.String(16), nullable=False),  # shown so you can tell keys apart
        sa.Column("key_hash", sa.String(64), nullable=False, unique=True),  # sha256; the key itself is shown once
        sa.Column("scope", sa.String(8), nullable=False),  # read | write
        sa.Column("created_by", sa.String(320), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
        sa.Column("last_used_at", sa.DateTime(timezone=True)),
        sa.Column("revoked_at", sa.DateTime(timezone=True)),
        sa.CheckConstraint("scope IN ('read', 'write')", name="admin_keys_scope_check"),
    )
    op.create_table(
        "admin_actions",  # what KIKI admins and their tools changed
        _id(),
        sa.Column("at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now(), index=True),
        sa.Column("who", sa.String(320), nullable=False),  # an admin's email, or "key: <name>"
        sa.Column("action", sa.String(40), nullable=False),  # e.g. business.suspend, error.resolve, jobs.run
        sa.Column("target", sa.String(200)),
        sa.Column("detail", sa.Text),
    )


def downgrade() -> None:
    op.drop_table("admin_actions")
    op.drop_table("admin_keys")
    op.drop_table("job_runs")
    op.drop_table("platform_errors")
