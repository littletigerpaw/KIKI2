# KIKI Platforms

One hosted platform for 100,000+ businesses (stores, restaurants, real estate, tours, services).
Each business gets a no-code website, its own domain, its own app, and the tools its industry needs.
See [PLAN.md](PLAN.md) for the full plan and milestones.

## Project layout

| Folder | What it is |
| --- | --- |
| `backend/` | Python FastAPI API and PostgreSQL migrations (the platform core) |
| `apps/web/` | Next.js web app: merchant dashboard and storefronts |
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

## Web app (from `apps/web/`)

Start the API first (above), then:

```bash
npm install
npm run dev        # dashboard at http://localhost:3000
```

| Address | What you see |
| --- | --- |
| http://localhost:3000 | KIKI home page, sign in, dashboard |
| http://`<slug>`.kiki.localhost:3000 | A business's published website |
| http://`<slug>`.kiki.localhost:3000/account | Customers sign in or create an account at that store |
| http://`<slug>`.kiki.localhost:3000/staff | Employees sign in, then use that store's dashboard |
| http://localhost:3000/sites/`<slug>` | The same pages (add `/account` or `/staff`), for browsers that can't open `*.localhost` |

Store pages: `/products`, `/products/<id>`, `/cart`, `/checkout`, `/account`, `/staff`.
Checkout runs in **test mode** locally (`PAYMENTS_MODE=test`): orders are marked paid without a card.
Test mode is refused when `APP_ENV=production`.

Emails (order confirmations, shipped/cancelled notices, new-order alerts) aren't sent locally:
they land in the **test inbox** at http://localhost:3000/dev/outbox.

Team members and customers are separate on purpose: team members sign in with `dev:<email>`, customers
with `dev-customer:<email>`, and neither token works in the other's place. A customer account belongs
to one store only.

Local sign-in uses `Authorization: Bearer dev:you@example.com` until Firebase is connected.
It is refused when `APP_ENV=production`.

## How businesses are kept apart

Every business-owned row has a `business_id`. The API checks membership on every request, and
PostgreSQL row-level security enforces the same rule inside the database. The app connects as
`kiki_app`, a role that cannot bypass those rules. `tests/test_platform_core.py` proves it.

## KIKI Studio

The site editor at `/studio/<businessId>` is the KIKI Studio editor, embedded. Its core (document format, renderer,
editor, templates) is copied into `apps/web/src/studio/` from the KIKI Studio project (its own repo, `kiki-studio`); that project stays the master copy.
After changing it, pull the changes in with:

```bash
./scripts/sync-studio.sh            # from ~/Desktop/KIKI-STUDIO or ~/Desktop/BSTUDIO (or pass its path)
```

Don't edit `apps/web/src/studio/` directly; the next sync replaces it. Stores draw published designs with the same
renderer (`components/site-renderer.tsx`), so what owners see in Studio is what customers see.
