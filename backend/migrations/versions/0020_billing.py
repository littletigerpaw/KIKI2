"""KIKI subscriptions (Stripe Billing on KIKI's own account) and the design choice.

Revision ID: 0020
Revises: 0019
Create Date: 2026-12-03
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "0020"
down_revision: str | None = "0019"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

COLUMNS = [
    sa.Column("billing_customer_id", sa.String(64), unique=True),  # the business as KIKI's customer
    sa.Column("subscription_id", sa.String(64), unique=True),
    # none | trialing | active | past_due | unpaid | canceled | incomplete ...
    sa.Column("subscription_status", sa.String(24), nullable=False, server_default="none"),
    sa.Column("billing_interval", sa.String(8)),  # month | year
    sa.Column("renews_at", sa.DateTime(timezone=True)),
    sa.Column("trial_ends_at", sa.DateTime(timezone=True)),
    sa.Column("cancel_at_period_end", sa.Boolean, nullable=False, server_default=sa.false()),
    sa.Column("had_trial", sa.Boolean, nullable=False, server_default=sa.false()),
    # How the site gets designed: studio (owner builds it) | quick | custom (KIKI designs it)
    sa.Column("design_choice", sa.String(10), nullable=False, server_default="studio"),
    # none | paid (waiting for the brief) | in_progress | delivered
    sa.Column("design_status", sa.String(12), nullable=False, server_default="none"),
]


def upgrade() -> None:
    for column in COLUMNS:
        op.add_column("businesses", column)


def downgrade() -> None:
    for column in reversed(COLUMNS):
        op.drop_column("businesses", column.name)
