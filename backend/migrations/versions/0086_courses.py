"""Term courses: an event can be a course, whose dates added together form a term; enrolling once
books every class of the term.

Revision ID: 0086
Revises: 0085
Create Date: 2026-12-11
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision: str = "0086"
down_revision: str | None = "0085"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.add_column("events", sa.Column("course", sa.Boolean, nullable=False, server_default="false"))
    op.add_column("sessions", sa.Column("term_id", postgresql.UUID(as_uuid=True)))  # dates added together for a course
    op.create_index("ix_sessions_term", "sessions", ["term_id"])


def downgrade() -> None:
    op.drop_index("ix_sessions_term", "sessions")
    op.drop_column("sessions", "term_id")
    op.drop_column("events", "course")
