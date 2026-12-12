"""Client galleries (photographers): upload a shoot, send the client a private link; they heart their
favourites (up to a limit) and send their picks back; downloads optional; galleries can expire.

Revision ID: 0088
Revises: 0087
Create Date: 2026-12-11
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision: str = "0088"
down_revision: str | None = "0087"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

CURRENT_BUSINESS = "NULLIF(current_setting('app.business_id', true), '')::uuid"
UUID = postgresql.UUID(as_uuid=True)
JSONB = postgresql.JSONB


def upgrade() -> None:
    op.create_table(
        "galleries",
        sa.Column("id", UUID, primary_key=True),
        sa.Column("business_id", UUID, sa.ForeignKey("businesses.id", ondelete="CASCADE"), nullable=False),
        sa.Column("title", sa.String(160), nullable=False),
        sa.Column("client_name", sa.String(120), nullable=False),
        sa.Column("email", sa.String(320), nullable=False),
        sa.Column("booking_id", UUID, sa.ForeignKey("bookings.id", ondelete="SET NULL")),
        sa.Column("token", sa.String(40), nullable=False, unique=True),  # the client's private link
        sa.Column("photos", JSONB, nullable=False, server_default="[]"),  # [{url, caption}]
        sa.Column("picks", JSONB, nullable=False, server_default="[]"),  # the client's favourite urls
        sa.Column("max_picks", sa.Integer),  # e.g. "choose 30 to edit"
        sa.Column("allow_download", sa.Boolean, nullable=False, server_default="false"),
        sa.Column("message", sa.String(2000), nullable=False, server_default=""),
        sa.Column("expires_on", sa.Date),
        sa.Column("status", sa.String(10), nullable=False, server_default="draft"),  # draft | sent
        sa.Column("sent_at", sa.DateTime(timezone=True)),
        sa.Column("picks_sent_at", sa.DateTime(timezone=True)),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
    )
    op.create_index("ix_galleries_business", "galleries", ["business_id", "created_at"])
    op.execute("ALTER TABLE galleries ENABLE ROW LEVEL SECURITY")
    op.execute("ALTER TABLE galleries FORCE ROW LEVEL SECURITY")
    op.execute(f"""
        CREATE POLICY galleries_tenant ON galleries
        USING (business_id = {CURRENT_BUSINESS})
        WITH CHECK (business_id = {CURRENT_BUSINESS})""")
    op.execute("GRANT SELECT, INSERT, UPDATE, DELETE ON galleries TO kiki_app")
    # Photographers already on KIKI get the new tool switched on.
    op.execute("""INSERT INTO business_modules (business_id, module, enabled)
                  SELECT id, 'galleries', true FROM businesses WHERE industry = 'creative'
                  ON CONFLICT DO NOTHING""")


def downgrade() -> None:
    op.execute("DELETE FROM business_modules WHERE module = 'galleries'")
    op.drop_table("galleries")
