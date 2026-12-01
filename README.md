# KIKI Platforms

One hosted platform for 100,000+ businesses (stores, restaurants, real estate, tours, services).
Each business gets a no-code website, its own domain, its own app, and the tools its industry needs.
See [PLAN.md](PLAN.md) for the full plan and milestones.

## Project layout

| Folder | What it is |
| --- | --- |
| `backend/` | Python FastAPI API and PostgreSQL migrations (the platform core) |
| `apps/` | Next.js web app: merchant dashboard and storefronts (milestone 2) |
| `packages/` | KIKI Studio and shared code (milestone 3) |

## First-time setup (macOS)

```bash
brew install uv postgresql@17
brew services start postgresql@17
cd backend
./scripts/setup_db.sh          # creates kiki2_dev, kiki2_test and the limited kiki_app role
uv sync                        # installs Python 3.13 + packages into backend/.venv
uv run alembic upgrade head    # creates the tables and security rules
```

## Everyday commands (from `backend/`)

| Command | What it does |
| --- | --- |
| `uv run uvicorn app.main:app --reload` | Runs the API at http://localhost:8000 (docs at /docs) |
| `uv run pytest` | Runs the tests (uses the separate kiki2_test database) |
| `uv run alembic upgrade head` | Applies new database migrations |
| `uv run alembic revision -m "what changed"` | Starts a new migration |

Local sign-in uses `Authorization: Bearer dev:you@example.com` until Firebase is connected.
It is refused when `APP_ENV=production`.

## How businesses are kept apart

Every business-owned row has a `business_id`. The API checks membership on every request, and
PostgreSQL row-level security enforces the same rule inside the database. The app connects as
`kiki_app`, a role that cannot bypass those rules. `tests/test_platform_core.py` proves it.
