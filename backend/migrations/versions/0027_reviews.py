"""Reviews from real customers: requests emailed after a purchase, the reviews themselves, owner replies.

Revision ID: 0027
Revises: 0026
Create Date: 2026-12-03
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision: str = "0027"
down_revision: str | None = "0026"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

CURRENT_BUSINESS = "NULLIF(current_setting('app.business_id', true), '')::uuid"
UUID = postgresql.UUID(as_uuid=True)
TABLES = ["review_requests", "reviews"]


def _business_id() -> sa.Column:
    return sa.Column("business_id", UUID, sa.ForeignKey("businesses.id", ondelete="CASCADE"), nullable=False, index=True)


def upgrade() -> None:
    op.create_table(
        "review_requests",  # one per finished purchase: the emailed link to leave a review
        sa.Column("id", UUID, primary_key=True),
        _business_id(),
        sa.Column("source_kind", sa.String(8), nullable=False),  # order | food | tickets | booking
        sa.Column("source_id", UUID, nullable=False),
        sa.Column("token", sa.String(40), nullable=False, unique=True),
        sa.Column("name", sa.String(120), nullable=False),
        sa.Column("email", sa.String(320), nullable=False),
        sa.Column("subjects", postgresql.JSONB, nullable=False),  # [{"kind","id","name","image"}]
        sa.Column("used_at", sa.DateTime(timezone=True)),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.UniqueConstraint("business_id", "source_kind", "source_id"),
    )
    op.create_table(
        "reviews",
        sa.Column("id", UUID, primary_key=True),
        _business_id(),
        sa.Column("request_id", UUID, sa.ForeignKey("review_requests.id", ondelete="SET NULL")),
        sa.Column("subject_kind", sa.String(8), nullable=False),  # product | tour | event | service | business
        sa.Column("subject_id", UUID),
        sa.Column("subject_name", sa.String(200), nullable=False),
        sa.Column("rating", sa.SmallInteger, nullable=False),
        sa.Column("body", sa.String(2000), nullable=False, server_default=""),
        sa.Column("display_name", sa.String(60), nullable=False),  # "Kim L."
        sa.Column("email", sa.String(320), nullable=False),  # never shown publicly
        sa.Column("status", sa.String(9), nullable=False, server_default="published"),  # published | hidden
        sa.Column("hidden_reason", sa.String(20)),  # spam | abuse | private_info | off_topic
        sa.Column("reply", sa.String(2000)),
        sa.Column("replied_at", sa.DateTime(timezone=True)),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.CheckConstraint("rating BETWEEN 1 AND 5", name="reviews_rating_check"),
        sa.Index("reviews_subject", "business_id", "subject_kind", "subject_id"),
    )
    for table in TABLES:
        op.execute(f"ALTER TABLE {table} ENABLE ROW LEVEL SECURITY")
        op.execute(f"ALTER TABLE {table} FORCE ROW LEVEL SECURITY")
        op.execute(f"""
            CREATE POLICY {table}_tenant ON {table}
            USING (business_id = {CURRENT_BUSINESS})
            WITH CHECK (business_id = {CURRENT_BUSINESS})""")
        op.execute(f"GRANT SELECT, INSERT, UPDATE, DELETE ON {table} TO kiki_app")
    op.add_column("businesses", sa.Column("google_review_url", sa.String(500)))
    # The scheduled review job needs to know which businesses have Reviews switched on. Which tools
    # a business uses is public anyway (every storefront shows them), so anyone may read that list;
    # changing it still needs to be inside the business.
    op.execute("CREATE POLICY business_modules_directory ON business_modules FOR SELECT USING (true)")

def downgrade() -> None:
    op.execute("DROP POLICY IF EXISTS business_modules_directory ON business_modules")
    op.drop_column("businesses", "google_review_url")
    for table in reversed(TABLES):
        op.drop_table(table)
