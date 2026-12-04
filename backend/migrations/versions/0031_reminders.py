"""Reminders before appointments, reservations, tours, events and rental pickups: by email, and by
text for customers who opted in. Each reminder is logged so it's sent once.

Revision ID: 0031
Revises: 0030
Create Date: 2026-12-04
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision: str = "0031"
down_revision: str | None = "0030"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

CURRENT_BUSINESS = "NULLIF(current_setting('app.business_id', true), '')::uuid"
UUID = postgresql.UUID(as_uuid=True)
OPT_IN = ["bookings", "ticket_orders", "rentals"]


def upgrade() -> None:
    op.create_table(
        "reminder_log",
        sa.Column("id", UUID, primary_key=True),
        sa.Column("business_id", UUID, sa.ForeignKey("businesses.id", ondelete="CASCADE"), nullable=False, index=True),
        sa.Column("source_kind", sa.String(8), nullable=False),  # booking | tickets | rental
        sa.Column("source_id", UUID, nullable=False),
        sa.Column("channel", sa.String(5), nullable=False),  # email | sms
        sa.Column("lead_hours", sa.Integer, nullable=False),
        sa.Column("sent_to", sa.String(320), nullable=False),
        sa.Column("label", sa.String(200), nullable=False),
        sa.Column("sent_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.UniqueConstraint("business_id", "source_kind", "source_id", "channel", "lead_hours"),
    )
    op.execute("ALTER TABLE reminder_log ENABLE ROW LEVEL SECURITY")
    op.execute("ALTER TABLE reminder_log FORCE ROW LEVEL SECURITY")
    op.execute(f"""
        CREATE POLICY reminder_log_tenant ON reminder_log
        USING (business_id = {CURRENT_BUSINESS})
        WITH CHECK (business_id = {CURRENT_BUSINESS})""")
    op.execute("GRANT SELECT, INSERT, UPDATE, DELETE ON reminder_log TO kiki_app")
    # The customer agreed to text reminders (US law requires opt-in for automated texts).
    for table in OPT_IN:
        op.add_column(table, sa.Column("sms_ok", sa.Boolean, nullable=False, server_default=sa.false()))
    # {"email_hours": [24], "sms_hours": [2]}
    op.add_column("businesses", sa.Column("reminder_settings", postgresql.JSONB, nullable=False, server_default='{"email_hours": [24], "sms_hours": [2]}'))


def downgrade() -> None:
    op.drop_column("businesses", "reminder_settings")
    for table in OPT_IN:
        op.drop_column(table, "sms_ok")
    op.drop_table("reminder_log")
