"""Test setup: every run rebuilds the kiki2_test database from the migrations,
and every test starts with empty tables."""

import os
import tempfile
from pathlib import Path

# Point the app at the TEST database before any app code is imported.
os.environ["APP_ENV"] = "test"
os.environ["AUTH_MODE"] = "dev"
os.environ["DATABASE_URL"] = "postgresql+psycopg://kiki_app:kiki_app_dev@localhost:5432/kiki2_test"
os.environ["MIGRATION_DATABASE_URL"] = "postgresql+psycopg:///kiki2_test"
os.environ["UPLOAD_DIR"] = tempfile.mkdtemp(prefix="kiki-test-uploads-")
os.environ["RECORDS_DIR"] = tempfile.mkdtemp(prefix="kiki-test-records-")
os.environ["STRIPE_SECRET_KEY"] = ""  # tests never call the real Stripe; payment tests use a fake
os.environ["OUTBOX_DIR"] = tempfile.mkdtemp(prefix="kiki-test-outbox-")

import pytest  # noqa: E402
from alembic import command  # noqa: E402
from alembic.config import Config  # noqa: E402
from fastapi.testclient import TestClient  # noqa: E402
from sqlalchemy import create_engine, text  # noqa: E402

from app.main import app  # noqa: E402

ALEMBIC_INI = Path(__file__).resolve().parent.parent / "alembic.ini"
owner_engine = create_engine(os.environ["MIGRATION_DATABASE_URL"])


@pytest.fixture(scope="session", autouse=True)
def migrated_database() -> None:
    """Runs every migration down and up again, so the migrations themselves are tested too."""
    config = Config(str(ALEMBIC_INI))
    command.downgrade(config, "base")
    command.upgrade(config, "head")


@pytest.fixture(autouse=True)
def empty_tables(migrated_database: None) -> None:
    with owner_engine.begin() as conn:
        conn.execute(text("TRUNCATE users, businesses RESTART IDENTITY CASCADE"))
        conn.execute(text("TRUNCATE platform_errors, job_runs, admin_keys, admin_actions, bot_tasks, platform_settings, support_grants, firewall_blocks, firewall_events, design_orders, business_notes, platform_snapshots, support_tickets, announcements, store_protection, admin_members, app_listings, app_builds, app_signing_keys CASCADE"))
    from app.emails import clear_outbox

    clear_outbox()


@pytest.fixture
def client() -> TestClient:
    return TestClient(app)


def auth(email: str) -> dict[str, str]:
    """Headers for a dev sign-in as this email."""
    return {"Authorization": f"Bearer dev:{email}"}
