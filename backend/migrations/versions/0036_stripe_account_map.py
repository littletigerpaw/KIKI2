"""Which business owns each connected Stripe account, readable without being inside that business,
so Stripe's notifications (e.g. a customer disputing a charge) and the scheduled payment cleanup can
find the right business. Only the two ids are stored.

Revision ID: 0036
Revises: 0035
Create Date: 2026-12-07
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision: str = "0036"
down_revision: str | None = "0035"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.create_table(
        "stripe_accounts",
        sa.Column("account_id", sa.String(64), primary_key=True),
        sa.Column("business_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("businesses.id", ondelete="CASCADE"), nullable=False, unique=True),
    )
    op.execute("GRANT SELECT, INSERT, UPDATE, DELETE ON stripe_accounts TO kiki_app")
    op.execute("INSERT INTO stripe_accounts (account_id, business_id) SELECT stripe_account_id, id FROM businesses WHERE stripe_account_id IS NOT NULL")


def downgrade() -> None:
    op.drop_table("stripe_accounts")
