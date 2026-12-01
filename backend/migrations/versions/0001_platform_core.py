"""Platform core: users, businesses, memberships, modules, sites, domains + row-level security.

Revision ID: 0001
Revises:
Create Date: 2026-12-01
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision: str = "0001"
down_revision: str | None = None
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

# The values the API sets for each request (see app/db.py). Empty means "not set".
CURRENT_USER = "NULLIF(current_setting('app.user_id', true), '')::uuid"
CURRENT_BUSINESS = "NULLIF(current_setting('app.business_id', true), '')::uuid"

BUSINESS_OWNED = ["memberships", "business_modules", "sites", "domains"]


def _uuid_pk() -> sa.Column:
    return sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True)


def _created_at() -> sa.Column:
    return sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False)


def _business_id(primary_key: bool = False) -> sa.Column:
    return sa.Column(
        "business_id",
        postgresql.UUID(as_uuid=True),
        sa.ForeignKey("businesses.id", ondelete="CASCADE"),
        nullable=False,
        primary_key=primary_key,
        index=not primary_key,
    )


def upgrade() -> None:
    # ---------- Tables ----------
    op.create_table(
        "users",
        _uuid_pk(),
        sa.Column("email", sa.String(320), nullable=False, unique=True),
        sa.Column("firebase_uid", sa.String(128), unique=True),
        sa.Column("display_name", sa.String(120)),
        _created_at(),
    )
    op.create_table(
        "businesses",
        _uuid_pk(),
        sa.Column("name", sa.String(120), nullable=False),
        sa.Column("slug", sa.String(40), nullable=False, unique=True),
        sa.Column("industry", sa.String(30), nullable=False),
        sa.Column("plan", sa.String(20), nullable=False, server_default="starter"),
        sa.Column("status", sa.String(20), nullable=False, server_default="active"),
        _created_at(),
    )
    op.create_table(
        "memberships",
        _uuid_pk(),
        _business_id(),
        sa.Column("user_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True),
        sa.Column("role", sa.String(20), nullable=False),
        _created_at(),
        sa.UniqueConstraint("business_id", "user_id"),
        sa.CheckConstraint("role IN ('owner', 'admin', 'staff')", name="memberships_role_check"),
    )
    op.create_table(
        "business_modules",
        _business_id(primary_key=True),
        sa.Column("module", sa.String(30), primary_key=True),
        sa.Column("enabled", sa.Boolean, nullable=False, server_default=sa.true()),
    )
    op.create_table(
        "sites",
        _uuid_pk(),
        _business_id(),
        sa.Column("name", sa.String(120), nullable=False),
        sa.Column("design", postgresql.JSONB, nullable=False),
        sa.Column("published_design", postgresql.JSONB),
        sa.Column("published_at", sa.DateTime(timezone=True)),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
    )
    op.create_table(
        "domains",
        _uuid_pk(),
        _business_id(),
        sa.Column("hostname", sa.String(253), nullable=False, unique=True),
        sa.Column("kind", sa.String(20), nullable=False),
        sa.Column("verified", sa.Boolean, nullable=False, server_default=sa.false()),
        sa.Column("is_primary", sa.Boolean, nullable=False, server_default=sa.false()),
        _created_at(),
        sa.CheckConstraint("kind IN ('subdomain', 'custom')", name="domains_kind_check"),
        sa.CheckConstraint("hostname = lower(hostname)", name="domains_hostname_lowercase"),
    )

    # ---------- Row-level security ----------
    # FORCE makes the rules apply to the table owner too; only superusers skip them,
    # and the app never connects as a superuser.
    for table in ["businesses", *BUSINESS_OWNED]:
        op.execute(f"ALTER TABLE {table} ENABLE ROW LEVEL SECURITY")
        op.execute(f"ALTER TABLE {table} FORCE ROW LEVEL SECURITY")

    # Businesses: visible to the request's current business, or to its members.
    op.execute(f"""
        CREATE POLICY business_read ON businesses FOR SELECT USING (
            id = {CURRENT_BUSINESS}
            OR EXISTS (SELECT 1 FROM memberships m WHERE m.business_id = businesses.id AND m.user_id = {CURRENT_USER})
        )""")
    # A new business is created with its own id set as the current business (see app/api/businesses.py).
    op.execute(f"CREATE POLICY business_insert ON businesses FOR INSERT WITH CHECK (id = {CURRENT_BUSINESS})")
    op.execute(f"CREATE POLICY business_update ON businesses FOR UPDATE USING (id = {CURRENT_BUSINESS})")

    # Memberships: a user can see their own memberships (to list their businesses);
    # everything else only inside the current business.
    op.execute(f"""
        CREATE POLICY membership_read ON memberships FOR SELECT
        USING (business_id = {CURRENT_BUSINESS} OR user_id = {CURRENT_USER})""")
    for command in ["INSERT", "UPDATE", "DELETE"]:
        clause = "WITH CHECK" if command == "INSERT" else "USING"
        op.execute(f"CREATE POLICY membership_{command.lower()} ON memberships FOR {command} {clause} (business_id = {CURRENT_BUSINESS})")

    # Modules and sites: only inside the current business.
    for table in ["business_modules", "sites"]:
        op.execute(f"""
            CREATE POLICY {table}_tenant ON {table}
            USING (business_id = {CURRENT_BUSINESS})
            WITH CHECK (business_id = {CURRENT_BUSINESS})""")

    # Domains: anyone may LOOK UP a hostname (storefronts need it to know which business to show);
    # only the business itself may add, change or remove its domains.
    op.execute("CREATE POLICY domain_lookup ON domains FOR SELECT USING (true)")
    for command in ["INSERT", "UPDATE", "DELETE"]:
        clause = "WITH CHECK" if command == "INSERT" else "USING"
        op.execute(f"CREATE POLICY domain_{command.lower()} ON domains FOR {command} {clause} (business_id = {CURRENT_BUSINESS})")

    # ---------- Permissions for the app's limited role ----------
    op.execute("GRANT USAGE ON SCHEMA public TO kiki_app")
    op.execute("GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO kiki_app")
    op.execute("REVOKE ALL ON alembic_version FROM kiki_app")
    # Tables created by later migrations get the same permissions automatically.
    op.execute("ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO kiki_app")


def downgrade() -> None:
    op.execute("ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE SELECT, INSERT, UPDATE, DELETE ON TABLES FROM kiki_app")
    # This rule on businesses looks inside memberships, so it must go before memberships can be dropped.
    op.execute("DROP POLICY IF EXISTS business_read ON businesses")
    for table in ["domains", "sites", "business_modules", "memberships", "businesses", "users"]:
        op.drop_table(table)
