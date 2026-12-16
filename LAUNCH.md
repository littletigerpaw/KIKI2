# Launching KIKI

Everything that has to happen to take KIKI live, in order. ✅ = ready in the code, ⬜ = needs doing.
Secrets (keys, passwords) only ever go into the hosting provider's secret settings, never into the code or chat.

## 1. Decisions and accounts (you)

- ⬜ **KIKI's domain** (e.g. `kiki.shop`). Stores get `<name>.<domain>`, the app lives at `app.<domain>`.
- ⬜ **Email service**: Postmark, Resend or Amazon SES. **Blocks launch**: the API won't start in production
  without real email (it refuses the local outbox), and the code to send through the chosen service is written
  once it's picked.
- ⬜ **Firebase** project for sign-in. **Blocks launch**: production refuses the development sign-in, and the
  Firebase connection is written once the project exists. It's ready to drop in: on the web, `authToken()` in
  `apps/web/src/lib/api.ts` is the only place that builds the sign-in token (every API call, upload, download and
  KIKI Studio live editing use it); on the API, `get_current_user` in `app/auth.py` checks it for requests and for
  Studio's live-editing connection alike.
- ⬜ **Google Cloud** project: Cloud Run (the API), Cloud SQL Postgres 17 (the database), Cloud Scheduler (jobs).
- ⬜ **Vercel** team and project for the web app (dashboards and stores, with HTTPS on connected domains).
- ⬜ **Cloudflare** account: the domain's DNS, the firewall in front of everything, R2 for photos, Turnstile.
- ⬜ **Stripe** live account (Connect for businesses' payments, Billing for KIKI plans). Roll the test secret key
  that was shared during development before going live.
- ⬜ **Anthropic API key** for AI writing help (KIKI Studio, News & blog, photo descriptions; Growth plan and up).
  Create it at console.anthropic.com, set a monthly spend limit there, and put it in `backend/.env` as
  `ANTHROPIC_API_KEY=...` (never in chat or git). Until then the ✨ buttons stay hidden. Then try each one once
  for real: a headline, an About section, a blog draft and a photo description (only tested with a stand-in so far).
  Optional: `AI_MODEL` (default `claude-opus-5-5`; `claude-haiku-5-5` is much cheaper) and `AI_DAILY_LIMIT` (100).
- ⬜ **Twilio** Messaging Service, registered for US A2P 10DLC (text reminders).
- ⬜ **Terms of Service and Privacy Policy**, including: KIKI support may view a business's dashboard (read-only,
  logged) to help fix problems; how customer data is deleted on request.

## 2. The database (Cloud SQL)

- ⬜ Create the database, then the two roles as in `backend/scripts/setup_db.sh`: the owner (runs migrations)
  and `kiki_app` (what the API uses; it can't bypass row-level security).
- ✅ Migrations: `alembic upgrade head` (in the API container: `docker run … kiki-api alembic upgrade head`).
  Run before every release.

## 3. The API (Cloud Run)

- ✅ `backend/Dockerfile` builds it (runs as a non-root user, listens on `$PORT`). Not test-built yet: no Docker
  on the development Mac.
- ⬜ Settings (see `backend/.env.example` for each one):
  `APP_ENV=production`, `DATABASE_URL`, `MIGRATION_DATABASE_URL`, `PLATFORM_DOMAIN`, `DASHBOARD_URL`,
  `APP_ORIGINS`, `PUBLIC_API_URL`, `STOREFRONT_URL`, `AUTH_MODE=firebase`, `PAYMENTS_MODE=stripe` + the three
  Stripe secrets, `STORAGE_MODE=s3` + the R2 values, `SMS_MODE=twilio` + Twilio values, Vercel values,
  `S3_RECORDS_BUCKET`, `CRON_SECRET`, `KIKI_ADMINS`, `FIREWALL_TRUST=cloudflare`, `WEB_SERVER_SECRET`, `ANTHROPIC_API_KEY`, `APP_SECRETS_KEY`.
- ⬜ Only accept traffic through Cloudflare (otherwise people could skip the firewall and fake their IP).
- ✅ KIKI Studio live editing (WebSockets) needs Cloud Run **session affinity** and a 60-minute timeout: both are built
  into `scripts/deploy-api.sh` (deploy with `GCP_PROJECT=… GCP_REGION=… ./scripts/deploy-api.sh`; it prints the two
  settings back to confirm). If KIKI ever runs many instances under heavy load, move the rooms to a shared message bus
  (e.g. Redis pub/sub) in `app/api/studio_live.py`.
- ⬜ Records storage for bookkeeping archives: create a **private** R2 bucket (no public access) and set
  `S3_RECORDS_BUCKET` to it. Production refuses to start without it, so records can never land in the public photos bucket.
- ✅ Browsers may call the API from KIKI's app, every store address and every connected domain (`app/cors.py`).

## 4. The web app (Vercel)

- ⬜ Settings: `NEXT_PUBLIC_API_URL`, `NEXT_PUBLIC_PLATFORM_DOMAIN`, `NEXT_PUBLIC_APP_HOSTS`, `KIKI_WEB_SECRET`
- ⬜ `NEXT_PUBLIC_MEDIA_URL` = the photos bucket's public address (the same as the API's `S3_PUBLIC_URL`), set at build time: KIKI sites then send phones small copies of uploaded photos (Next's image optimizer, `/_next/image`, which only accepts KIKI's own uploads and the template stock photos). Without it, uploaded photos are sent full size.
- ⬜ The 🧭 Studio Guide works for every client with no AI and no cost: a built-in manual of Studio (`apps/web/src/studio/editor/guide/`, from BSTUDIO). After adding or renaming Studio controls, run `node scripts/scan-guide.mjs` in BSTUDIO and add how-to topics in `guide/topics.ts`. Optional: with `ANTHROPIC_API_KEY` set, Growth+ clients also get "✨ Ask AI instead" for questions the manual can't answer (`ASSISTANT_MODEL`, default `claude-opus-5-5`; `claude-haiku-5-5` costs about 1/30th; `ASSISTANT_DAILY_LIMIT` 200; its knowledge is `backend/app/studio_guide.md`).
  (same value as the API's `WEB_SERVER_SECRET`).
- ⬜ Wildcard domain `*.<domain>` and `app.<domain>` on the Vercel project.
- ✅ Security headers on every page (`next.config.ts`).

## 5. Scheduled jobs

- ⬜ Cloud Scheduler: `POST https://api.<domain>/cron/run` every 15 minutes with header `X-Cron-Secret`.
  (Reminders, review requests, waitlist offers, cart reminders, repeat invoices, the daily growth snapshot…)
- ✅ KIKI admin → Health & jobs shows when they last ran, and warns if they stop.

## 6. After the first deploy

- ⬜ **Google Search Console** for KIKI's own domain: add it as a **Domain** property (verified once with a DNS TXT
  record). That covers every store on a KIKI address (luna.yourkikidomain.com…); then submit
  `https://<store>.yourkikidomain.com/sitemap.xml` for your first stores (or all of them via the Search Console API).
  Businesses with their own domain verify it themselves in Store settings → Google & search engines.
- ⬜ Optional: the same in **Bing Webmaster Tools** (it can import from Search Console).

- ⬜ Sign in with an email from `KIKI_ADMINS` and open KIKI admin → **Health & jobs**: every check should be green.
- ⬜ Send a **test error** (Errors tab) and a **test announcement** to yourself.
- ⬜ Stripe: register the two webhook endpoints, then make a real small purchase and refund it.
- ⬜ Turn on GitHub **secret scanning** (repo Settings → Code security). Dependabot is set up (`.github/dependabot.yml`).
- ⬜ The maintenance bot: `bot/README.md` (keys, then `kiki-bot setup`, then run `kiki-bot watch` next to the API).
- ⬜ Outside **security test** (penetration test) before opening to the public; then publish a security contact
  (`/.well-known/security.txt`).

## Always on

- ✅ **Checks on GitHub** (`.github/workflows/ci.yml`): API tests against Postgres, web type check and lint, bot
  tests, on every push and pull request.
- ✅ KIKI's firewall in the API, Advanced protection for Pro/Premium stores, errors caught and shown in KIKI admin.

## App stores (each business's own app listing)

Every store is already an installable app (free, no store needed). Store listings are on top of that, and each
business publishes under **its own** Google Play and Apple developer accounts (so it is the developer of record,
not KIKI). The dashboard (Online store → Your app) gives them copy-ready listing text, a suggested app ID, the
steps (the free PWABuilder tool makes the app files from their store address), their store's assetlinks.json (from
the fingerprint they paste in), and Google Play / App Store badges on their "Get our app" page once live.
KIKI builds the apps: Android as a signed file they upload, iPhone uploaded straight into their App Store Connect
with the API key they connect. The builder runs on a Mac (see builder/README.md); for launch, an always-on Mac
(a Mac mini or a cloud Mac) with the same APP_SECRETS_KEY as the API. Keep a copy of APP_SECRETS_KEY off that machine.
KIKI admin → App listings is an overview for support. Store rules change: check Google's and Apple's current pages.
