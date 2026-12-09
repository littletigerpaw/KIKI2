"""Store profile: logo, description, contact details, address and social links, shown on the
store, in link previews and in search engines' structured data.

Revision ID: 0045
Revises: 0044
Create Date: 2026-12-09
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision: str = "0045"
down_revision: str | None = "0044"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    # {"description", "logo_url", "phone", "email", "address": {...}, "show_address", "socials": {"instagram": url, ...}}
    op.add_column("businesses", sa.Column("profile", postgresql.JSONB, nullable=False, server_default="{}"))


def downgrade() -> None:
    op.drop_column("businesses", "profile")
