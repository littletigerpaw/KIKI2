# Launching KIKI

Everything that has to happen to take KIKI live, in order. ✅ = ready in the code, ⬜ = needs doing.
Secrets (keys, passwords) only ever go into the hosting provider's secret settings, never into the code or chat.

## 1. Decisions and accounts (you)

- ⬜ **KIKI's domain** (e.g. `kiki.shop`). Stores get `<name>.<domain>`, the app lives at `app.<domain>`.
- ⬜ **Email service**: Postmark, Resend or Amazon SES. **Blocks launch**: the API won't start in production
  without real email (it refuses the local outbox), and the code to send through the chosen service is written
  once it's picked.
- ⬜ **Firebase** project for sign-in. **Blocks launch**: production refuses the development sign-in, and the
  Firebase connection is written once the project exists.
- ⬜ **Google Cloud** project: Cloud Run (the API), Cloud SQL Postgres 17 (the database), Cloud Scheduler (jobs).
- ⬜ **Vercel** team and project for the web app (dashboards and stores, with HTTPS on connected domains).
- ⬜ **Cloudflare** account: the domain's DNS, the firewall in front of everything, R2 for photos, Turnstile.
- ⬜ **Stripe** live account (Connect for businesses' payments, Billing for KIKI plans). Roll the test secret key
  that was shared during development before going live.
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
  `CRON_SECRET`, `KIKI_ADMINS`, `FIREWALL_TRUST=cloudflare`, `WEB_SERVER_SECRET`.
- ⬜ Only accept traffic through Cloudflare (otherwise people could skip the firewall and fake their IP).
- ✅ Browsers may call the API from KIKI's app, every store address and every connected domain (`app/cors.py`).

## 4. The web app (Vercel)

- ⬜ Settings: `NEXT_PUBLIC_API_URL`, `NEXT_PUBLIC_PLATFORM_DOMAIN`, `NEXT_PUBLIC_APP_HOSTS`, `KIKI_WEB_SECRET`
  (same value as the API's `WEB_SERVER_SECRET`).
- ⬜ Wildcard domain `*.<domain>` and `app.<domain>` on the Vercel project.
- ✅ Security headers on every page (`next.config.ts`).

## 5. Scheduled jobs

- ⬜ Cloud Scheduler: `POST https://api.<domain>/cron/run` every 15 minutes with header `X-Cron-Secret`.
  (Reminders, review requests, waitlist offers, cart reminders, repeat invoices, the daily growth snapshot…)
- ✅ KIKI admin → Health & jobs shows when they last ran, and warns if they stop.

## 6. After the first deploy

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

Every store is already an installable app (free, no store needed). Store listings are on top of that.
Businesses request theirs in the dashboard (Online store → Your app); you work them in KIKI admin → App listings.
Store policies change: check Google's and Apple's current rules before opening the accounts.

**One-time setup**
- **Google Play:** open an *organization* developer account at play.google.com/console ($25 once). Organization
  accounts need a free D-U-N-S number but skip the "12 testers for 14 days" rule that new personal accounts have.
  All "Publish it for me" apps go here; the store shows your developer name (`PLAY_DEVELOPER_NAME` in backend/.env).
- **Apple:** each business uses its own Apple Developer account (Apple's rules for template-made apps) and invites
  your Apple ID as **App Manager**. Put that email in `APPS_EMAIL` in backend/.env so the dashboard shows it.

**Android, per business** (needs Node and a JDK; Bubblewrap downloads the Android SDK the first time)
1. `npm i -g @bubblewrap/cli`
2. In a new folder: `bubblewrap init --manifest https://<store>/manifest.webmanifest`, then replace the generated
   twa-manifest.json with the one from KIKI admin → App listings → "Show Android build settings".
3. `bubblewrap build` → upload the .aab in Play Console (new app, listing text from KIKI admin, the 512px icon).
4. After Play App Signing is set up, copy the SHA-256 fingerprint (Play Console → App integrity) into KIKI admin.
   The store's `/.well-known/assetlinks.json` then names the app, so it opens full screen without a browser bar.
5. When it's approved, set Google Play to "Live" with the store link: the business gets an email.

**iPhone, per business** (needs a Mac with Xcode)
1. Accept the business's App Store Connect invitation.
2. Build an iOS wrapper for their site (e.g. PWABuilder's iOS package from https://<store>), set the bundle ID and
   their Team ID (shown in KIKI admin), archive and upload with Xcode.
3. Apple reviews for "minimum functionality": point out booking, accounts, offline page and the business's own
   content. When it's approved, set the App Store to "Live" with the link.
