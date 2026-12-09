"""Email newsletters: people who opted in to a business's emails (with an unsubscribe token), and
the newsletters it sends them.

Revision ID: 0047
Revises: 0046
Create Date: 2026-12-09
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision: str = "0047"
down_revision: str | None = "0046"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

CURRENT_BUSINESS = "NULLIF(current_setting('app.business_id', true), '')::uuid"
UUID = postgresql.UUID(as_uuid=True)


def _rls(table: str) -> None:
    op.execute(f"ALTER TABLE {table} ENABLE ROW LEVEL SECURITY")
    op.execute(f"ALTER TABLE {table} FORCE ROW LEVEL SECURITY")
    op.execute(f"""
        CREATE POLICY {table}_tenant ON {table}
        USING (business_id = {CURRENT_BUSINESS})
        WITH CHECK (business_id = {CURRENT_BUSINESS})""")
    op.execute(f"GRANT SELECT, INSERT, UPDATE, DELETE ON {table} TO kiki_app")


def upgrade() -> None:
    op.create_table(
        "email_subscribers",
        sa.Column("business_id", UUID, sa.ForeignKey("businesses.id", ondelete="CASCADE"), primary_key=True),
        sa.Column("email", sa.String(320), primary_key=True),
        sa.Column("name", sa.String(120)),
        sa.Column("status", sa.String(12), nullable=False, server_default="subscribed"),  # subscribed | unsubscribed
        sa.Column("source", sa.String(12), nullable=False),  # footer | account
        sa.Column("token", sa.String(40), nullable=False, unique=True),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.Column("unsubscribed_at", sa.DateTime(timezone=True)),
    )
    _rls("email_subscribers")
    op.create_table(
        "newsletters",
        sa.Column("id", UUID, primary_key=True),
        sa.Column("business_id", UUID, sa.ForeignKey("businesses.id", ondelete="CASCADE"), nullable=False, index=True),
        sa.Column("subject", sa.String(150), nullable=False),
        sa.Column("body", sa.Text, nullable=False),
        sa.Column("button_label", sa.String(40)),
        sa.Column("button_path", sa.String(200)),
        sa.Column("tag", sa.String(30)),  # only customers with this tag (customer book); empty = everyone subscribed
        sa.Column("status", sa.String(8), nullable=False, server_default="draft"),  # draft | sent
        sa.Column("recipients", sa.Integer, nullable=False, server_default="0"),
        sa.Column("sent_at", sa.DateTime(timezone=True)),
        sa.Column("sent_by", sa.String(320)),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
    )
    _rls("newsletters")


def downgrade() -> None:
    op.drop_table("newsletters")
    op.drop_table("email_subscribers")
