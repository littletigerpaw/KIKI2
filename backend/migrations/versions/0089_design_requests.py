"""Design requests (tattoo studios, and anyone who makes custom work): the customer sends their idea,
placement, size and reference photos; the team invites them to a consultation, sends a deposit (a quote
paid online) and books the session.

Revision ID: 0089
Revises: 0088
Create Date: 2026-12-11
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision: str = "0089"
down_revision: str | None = "0088"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

CURRENT_BUSINESS = "NULLIF(current_setting('app.business_id', true), '')::uuid"
UUID = postgresql.UUID(as_uuid=True)


def upgrade() -> None:
    op.create_table(
        "design_requests",
        sa.Column("id", UUID, primary_key=True),
        sa.Column("business_id", UUID, sa.ForeignKey("businesses.id", ondelete="CASCADE"), nullable=False),
        sa.Column("number", sa.Integer, nullable=False),
        sa.Column("name", sa.String(120), nullable=False),
        sa.Column("email", sa.String(320), nullable=False),
        sa.Column("phone", sa.String(40)),
        sa.Column("idea", sa.String(4000), nullable=False),
        sa.Column("placement", sa.String(80), nullable=False, server_default=""),
        sa.Column("size", sa.String(40), nullable=False, server_default=""),
        sa.Column("color", sa.String(20), nullable=False, server_default=""),  # black_grey | color | not_sure
        sa.Column("artist", sa.String(80), nullable=False, server_default=""),  # who they'd like, if anyone
        sa.Column("budget", sa.String(60), nullable=False, server_default=""),
        sa.Column("photos", postgresql.JSONB, nullable=False, server_default="[]"),  # reference image urls
        sa.Column("status", sa.String(12), nullable=False, server_default="new"),  # new | consult | quoted | booked | declined | done
        sa.Column("quote_id", UUID, sa.ForeignKey("documents.id", ondelete="SET NULL")),
        sa.Column("notes", sa.String(4000)),  # the team's own
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.UniqueConstraint("business_id", "number"),
    )
    op.execute("ALTER TABLE design_requests ENABLE ROW LEVEL SECURITY")
    op.execute("ALTER TABLE design_requests FORCE ROW LEVEL SECURITY")
    op.execute(f"""
        CREATE POLICY design_requests_tenant ON design_requests
        USING (business_id = {CURRENT_BUSINESS})
        WITH CHECK (business_id = {CURRENT_BUSINESS})""")
    op.execute("GRANT SELECT, INSERT, UPDATE, DELETE ON design_requests TO kiki_app")
    op.execute("""INSERT INTO business_modules (business_id, module, enabled)
                  SELECT id, 'requests', true FROM businesses WHERE industry = 'tattoo'
                  ON CONFLICT DO NOTHING""")


def downgrade() -> None:
    op.execute("DELETE FROM business_modules WHERE module = 'requests'")
    op.drop_table("design_requests")
