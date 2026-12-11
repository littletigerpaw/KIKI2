"""Guest lists for event dates (clubs, bars, venues): lists with a perk ("free before 11pm"), guests who
sign up on the store or are added by a promoter's link or the team, and check-in at the door.

Revision ID: 0074
Revises: 0073
Create Date: 2026-12-10
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision: str = "0074"
down_revision: str | None = "0073"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

CURRENT_BUSINESS = "NULLIF(current_setting('app.business_id', true), '')::uuid"
UUID = postgresql.UUID(as_uuid=True)


def upgrade() -> None:
    op.create_table(
        "guest_lists",
        sa.Column("id", UUID, primary_key=True),
        sa.Column("business_id", UUID, sa.ForeignKey("businesses.id", ondelete="CASCADE"), nullable=False),
        sa.Column("session_id", UUID, sa.ForeignKey("sessions.id", ondelete="CASCADE"), nullable=False),
        sa.Column("name", sa.String(80), nullable=False),  # "Guest list", "DJ Mike's list", "Birthday: Ana"
        sa.Column("promoter", sa.String(120)),  # who it's for, shown on the door screen
        sa.Column("perk", sa.String(200)),  # "Free entry before 11pm"
        sa.Column("capacity", sa.Integer),  # most people (guests + their plus-ones); None = no limit
        sa.Column("max_plus", sa.Integer, nullable=False, server_default="1"),  # plus-ones one guest may bring
        sa.Column("closes_at", sa.DateTime(timezone=True)),  # sign-ups close (default: when doors open)
        sa.Column("public", sa.Boolean, nullable=False, server_default="true"),  # anyone can join on the store
        sa.Column("share_token", sa.String(40), nullable=False, unique=True),  # the promoter's link to add names
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
    )
    op.create_index("ix_guest_lists_session", "guest_lists", ["business_id", "session_id"])
    op.create_table(
        "guest_entries",
        sa.Column("id", UUID, primary_key=True),
        sa.Column("business_id", UUID, sa.ForeignKey("businesses.id", ondelete="CASCADE"), nullable=False),
        sa.Column("list_id", UUID, sa.ForeignKey("guest_lists.id", ondelete="CASCADE"), nullable=False),
        sa.Column("name", sa.String(120), nullable=False),
        sa.Column("email", sa.String(320)),
        sa.Column("phone", sa.String(40)),
        sa.Column("plus", sa.Integer, nullable=False, server_default="0"),  # guests they bring
        sa.Column("added_by", sa.String(320), nullable=False),  # "store", "promoter", or a team member's email
        sa.Column("status", sa.String(10), nullable=False, server_default="on_list"),  # on_list | cancelled
        sa.Column("arrived", sa.Integer, nullable=False, server_default="0"),  # how many of the party came in
        sa.Column("arrived_at", sa.DateTime(timezone=True)),
        sa.Column("cancel_token", sa.String(40), nullable=False, unique=True),  # the guest's own link
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.CheckConstraint("status IN ('on_list', 'cancelled')", name="guest_entries_status_check"),
    )
    op.create_index("ix_guest_entries_list", "guest_entries", ["business_id", "list_id"])
    for table in ("guest_lists", "guest_entries"):
        op.execute(f"ALTER TABLE {table} ENABLE ROW LEVEL SECURITY")
        op.execute(f"ALTER TABLE {table} FORCE ROW LEVEL SECURITY")
        op.execute(f"""
            CREATE POLICY {table}_tenant ON {table}
            USING (business_id = {CURRENT_BUSINESS})
            WITH CHECK (business_id = {CURRENT_BUSINESS})""")
        op.execute(f"GRANT SELECT, INSERT, UPDATE, DELETE ON {table} TO kiki_app")


def downgrade() -> None:
    op.drop_table("guest_entries")
    op.drop_table("guest_lists")
