"""Waivers & forms: liability waivers and intake forms, e-signed before people arrive.

Templates say which tours, events, services or membership plans they're for. Each purchase that
needs one gets a signing link shared by its whole group; every participant signs (a guardian for
minors). Each signature keeps a copy of exactly what was agreed to, plus when, from where and on
what device.

Revision ID: 0029
Revises: 0028
Create Date: 2026-12-04
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision: str = "0029"
down_revision: str | None = "0028"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

CURRENT_BUSINESS = "NULLIF(current_setting('app.business_id', true), '')::uuid"
UUID = postgresql.UUID(as_uuid=True)
TABLES = ["waiver_templates", "waiver_links", "waiver_signatures"]


def _business_id() -> sa.Column:
    return sa.Column("business_id", UUID, sa.ForeignKey("businesses.id", ondelete="CASCADE"), nullable=False, index=True)


def _created() -> sa.Column:
    return sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False)


def upgrade() -> None:
    op.create_table(
        "waiver_templates",
        sa.Column("id", UUID, primary_key=True),
        _business_id(),
        sa.Column("name", sa.String(120), nullable=False),
        sa.Column("kind", sa.String(7), nullable=False, server_default="waiver"),  # waiver | intake
        sa.Column("body", sa.Text, nullable=False, server_default=""),  # the agreement text
        sa.Column("questions", postgresql.JSONB, nullable=False, server_default="[]"),  # [{"id","label","type","required","options"}]
        sa.Column("ask_age", sa.Boolean, nullable=False, server_default=sa.true()),  # under 18: a guardian signs
        sa.Column("applies_to", postgresql.JSONB, nullable=False, server_default="[]"),  # [{"kind": tour|event|service|plan, "id": uuid|null}]
        sa.Column("active", sa.Boolean, nullable=False, server_default=sa.true()),
        sa.Column("version", sa.Integer, nullable=False, server_default="1"),
        _created(),
    )
    op.create_table(
        "waiver_links",  # one per purchase that needs signatures (a group signs the same link)
        sa.Column("id", UUID, primary_key=True),
        _business_id(),
        sa.Column("source_kind", sa.String(8), nullable=False),  # tickets | booking | member
        sa.Column("source_id", UUID, nullable=False),
        sa.Column("subject_kind", sa.String(8), nullable=False),  # tour | event | service | plan
        sa.Column("subject_id", UUID),
        sa.Column("label", sa.String(200), nullable=False),  # "Sunset kayak tour, Fri Dec 5, 6:00 PM"
        sa.Column("starts_at", sa.DateTime(timezone=True)),
        sa.Column("needed", sa.Integer, nullable=False),  # how many people must sign
        sa.Column("name", sa.String(120), nullable=False),
        sa.Column("email", sa.String(320), nullable=False),
        sa.Column("token", sa.String(40), nullable=False, unique=True),
        _created(),
        sa.UniqueConstraint("business_id", "source_kind", "source_id"),
    )
    op.create_table(
        "waiver_signatures",
        sa.Column("id", UUID, primary_key=True),
        _business_id(),
        sa.Column("template_id", UUID, sa.ForeignKey("waiver_templates.id", ondelete="SET NULL")),
        sa.Column("link_id", UUID, sa.ForeignKey("waiver_links.id", ondelete="SET NULL"), index=True),
        sa.Column("person_id", UUID, nullable=False),  # one participant's signatures across forms share this
        sa.Column("template_name", sa.String(120), nullable=False),
        sa.Column("template_version", sa.Integer, nullable=False),
        sa.Column("body", sa.Text, nullable=False),  # exactly what they agreed to
        sa.Column("answers", postgresql.JSONB, nullable=False),  # [{"label","answer"}]
        sa.Column("participant_name", sa.String(120), nullable=False),
        sa.Column("participant_email", sa.String(320)),
        sa.Column("participant_dob", sa.Date),
        sa.Column("guardian_name", sa.String(120)),  # signed on behalf of a minor
        sa.Column("signed_name", sa.String(120), nullable=False),  # typed by whoever signed
        sa.Column("signature_png", sa.Text, nullable=False),  # the drawn signature (data URL)
        sa.Column("ip_address", sa.String(64)),
        sa.Column("user_agent", sa.String(400)),
        sa.Column("signed_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
    )
    for table in TABLES:
        op.execute(f"ALTER TABLE {table} ENABLE ROW LEVEL SECURITY")
        op.execute(f"ALTER TABLE {table} FORCE ROW LEVEL SECURITY")
        op.execute(f"""
            CREATE POLICY {table}_tenant ON {table}
            USING (business_id = {CURRENT_BUSINESS})
            WITH CHECK (business_id = {CURRENT_BUSINESS})""")
        op.execute(f"GRANT SELECT, INSERT, UPDATE, DELETE ON {table} TO kiki_app")


def downgrade() -> None:
    for table in reversed(TABLES):
        op.drop_table(table)
