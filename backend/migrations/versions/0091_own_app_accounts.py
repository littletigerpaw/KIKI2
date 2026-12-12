"""App listings are published by each business under its own Google Play and Apple accounts (they're the
developer of record); KIKI only guides them. Existing listings move to their own accounts.

Revision ID: 0091
Revises: 0090
Create Date: 2026-12-11
"""

from collections.abc import Sequence

from alembic import op

revision: str = "0091"
down_revision: str | None = "0090"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.execute("UPDATE app_listings SET android_account = 'own'")
    op.alter_column("app_listings", "android_account", server_default="own")


def downgrade() -> None:
    op.alter_column("app_listings", "android_account", server_default="kiki")
