"""Quotes & invoices: a business quotes a job, the customer accepts (and pays a deposit) online,
then the business invoices the rest. Payments are kept per document (card, cash, check...).

Revision ID: 0028
Revises: 0027
Create Date: 2026-12-03
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision: str = "0028"
down_revision: str | None = "0027"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

CURRENT_BUSINESS = "NULLIF(current_setting('app.business_id', true), '')::uuid"
UUID = postgresql.UUID(as_uuid=True)
TABLES = ["documents", "document_payments"]


def _business_id() -> sa.Column:
    return sa.Column("business_id", UUID, sa.ForeignKey("businesses.id", ondelete="CASCADE"), nullable=False, index=True)


def upgrade() -> None:
    op.create_table(
        "documents",
        sa.Column("id", UUID, primary_key=True),
        _business_id(),
        sa.Column("kind", sa.String(7), nullable=False),  # quote | invoice
        sa.Column("number", sa.Integer, nullable=False),  # Q-1001 / INV-1001, counted per kind
        sa.Column("access_key", sa.String(40), nullable=False),  # the customer's private link
        # quote: draft | sent | accepted | declined | invoiced     invoice: draft | sent | paid | void
        sa.Column("status", sa.String(9), nullable=False, server_default="draft"),
        sa.Column("customer_id", UUID, sa.ForeignKey("customers.id", ondelete="SET NULL")),
        sa.Column("customer_name", sa.String(120), nullable=False),
        sa.Column("customer_email", sa.String(320), nullable=False),
        sa.Column("customer_phone", sa.String(40)),
        sa.Column("customer_address", sa.String(300)),
        sa.Column("title", sa.String(160), nullable=False, server_default=""),
        sa.Column("lines", postgresql.JSONB, nullable=False),  # [{"description","quantity","unit_cents"}]
        sa.Column("discount_cents", sa.Integer, nullable=False, server_default="0"),
        sa.Column("tax_percent", sa.Numeric(5, 3), nullable=False, server_default="0"),
        sa.Column("subtotal_cents", sa.Integer, nullable=False),
        sa.Column("tax_cents", sa.Integer, nullable=False),
        sa.Column("total_cents", sa.Integer, nullable=False),
        sa.Column("paid_cents", sa.Integer, nullable=False, server_default="0"),
        sa.Column("deposit_percent", sa.Integer, nullable=False, server_default="0"),  # quotes: paid when accepted
        sa.Column("notes", sa.String(4000), nullable=False, server_default=""),  # terms, what's included...
        sa.Column("valid_until", sa.Date),  # quotes
        sa.Column("due_date", sa.Date),  # invoices
        sa.Column("from_quote_id", UUID, sa.ForeignKey("documents.id", ondelete="SET NULL")),
        sa.Column("signed_name", sa.String(120)),  # the customer typed their name to accept
        sa.Column("decline_reason", sa.String(500)),
        sa.Column("sent_at", sa.DateTime(timezone=True)),
        sa.Column("viewed_at", sa.DateTime(timezone=True)),
        sa.Column("accepted_at", sa.DateTime(timezone=True)),
        sa.Column("paid_at", sa.DateTime(timezone=True)),
        sa.Column("reminded_at", sa.DateTime(timezone=True)),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.UniqueConstraint("business_id", "kind", "number"),
        sa.CheckConstraint("kind IN ('quote', 'invoice')", name="documents_kind_check"),
    )
    op.create_table(
        "document_payments",
        sa.Column("id", UUID, primary_key=True),
        _business_id(),
        sa.Column("document_id", UUID, sa.ForeignKey("documents.id", ondelete="CASCADE"), nullable=False, index=True),
        sa.Column("amount_cents", sa.Integer, nullable=False),
        sa.Column("method", sa.String(8), nullable=False),  # card | cash | check | transfer | other | deposit (carried from the quote)
        sa.Column("ref", sa.String(120)),  # card payment id, check number, "Deposit on Q-1001"...
        sa.Column("by_email", sa.String(320)),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.CheckConstraint("amount_cents > 0", name="document_payments_amount_check"),
    )
    for table in TABLES:
        op.execute(f"ALTER TABLE {table} ENABLE ROW LEVEL SECURITY")
        op.execute(f"ALTER TABLE {table} FORCE ROW LEVEL SECURITY")
        op.execute(f"""
            CREATE POLICY {table}_tenant ON {table}
            USING (business_id = {CURRENT_BUSINESS})
            WITH CHECK (business_id = {CURRENT_BUSINESS})""")
        op.execute(f"GRANT SELECT, INSERT, UPDATE, DELETE ON {table} TO kiki_app")
    op.create_index("document_payments_ref", "document_payments", ["ref"], unique=True, postgresql_where=sa.text("method = 'card'"))


def downgrade() -> None:
    for table in reversed(TABLES):
        op.drop_table(table)
