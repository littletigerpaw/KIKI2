"""KIKI's emails to business owners: service notices (everyone) and news (opt-out per person).

Revision ID: 0071
Revises: 0070
Create Date: 2026-12-10
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision: str = "0071"
down_revision: str | None = "0070"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.add_column("users", sa.Column("kiki_news", sa.Boolean, nullable=False, server_default="true"))  # wants KIKI's news emails
    op.add_column("users", sa.Column("news_token", sa.String(40), unique=True))  # for the unsubscribe link
    op.create_table(
        "announcements",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True),
        sa.Column("kind", sa.String(8), nullable=False),  # service | news
        sa.Column("subject", sa.String(200), nullable=False),
        sa.Column("body", sa.Text, nullable=False),
        sa.Column("audience", postgresql.JSONB, nullable=False),
        sa.Column("businesses", sa.Integer, nullable=False),
        sa.Column("recipients", sa.Integer, nullable=False),
        sa.Column("sent_by", sa.String(320), nullable=False),
        sa.Column("sent_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
        sa.CheckConstraint("kind IN ('service', 'news')", name="announcements_kind_check"),
    )


def downgrade() -> None:
    op.drop_table("announcements")
    op.drop_column("users", "news_token")
    op.drop_column("users", "kiki_news")
