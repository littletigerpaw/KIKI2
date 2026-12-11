"""Rooms (treatment rooms, studios, bays): a service can need one, so two bookings never share a room
at the same time even when two team members are free. Each booking gets the room it uses.

Revision ID: 0077
Revises: 0076
Create Date: 2026-12-10
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision: str = "0077"
down_revision: str | None = "0076"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

CURRENT_BUSINESS = "NULLIF(current_setting('app.business_id', true), '')::uuid"
UUID = postgresql.UUID(as_uuid=True)


def upgrade() -> None:
    op.create_table(
        "rooms",
        sa.Column("id", UUID, primary_key=True),
        sa.Column("business_id", UUID, sa.ForeignKey("businesses.id", ondelete="CASCADE"), nullable=False, index=True),
        sa.Column("name", sa.String(60), nullable=False),
        sa.Column("active", sa.Boolean, nullable=False, server_default="true"),
        sa.Column("position", sa.Integer, nullable=False, server_default="0"),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.UniqueConstraint("business_id", "name", name="rooms_unique_name"),
    )
    op.execute("ALTER TABLE rooms ENABLE ROW LEVEL SECURITY")
    op.execute("ALTER TABLE rooms FORCE ROW LEVEL SECURITY")
    op.execute(f"""
        CREATE POLICY rooms_tenant ON rooms
        USING (business_id = {CURRENT_BUSINESS})
        WITH CHECK (business_id = {CURRENT_BUSINESS})""")
    op.execute("GRANT SELECT, INSERT, UPDATE, DELETE ON rooms TO kiki_app")
    op.add_column("services", sa.Column("room_ids", postgresql.ARRAY(UUID)))  # any one of these; null = needs no room
    op.add_column("bookings", sa.Column("room_id", UUID, sa.ForeignKey("rooms.id", ondelete="SET NULL")))


def downgrade() -> None:
    op.drop_column("bookings", "room_id")
    op.drop_column("services", "room_ids")
    op.drop_table("rooms")
