"""App settings, read from environment variables (or backend/.env)."""

from functools import lru_cache
from typing import Literal

from pydantic import model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

    app_env: Literal["development", "test", "production"] = "development"

    # The app connects as the limited kiki_app role, so row-level security always applies.
    database_url: str = "postgresql+psycopg://kiki_app:kiki_app_dev@localhost:5432/kiki2_dev"
    # Migrations connect as the database owner (your own user locally).
    migration_database_url: str = "postgresql+psycopg:///kiki2_dev"

    # "dev" = sign in with just an email (local only). "firebase" = real Firebase logins.
    auth_mode: Literal["dev", "firebase"] = "dev"

    # Every business gets <slug>.<platform_domain> as its free address.
    # *.localhost works in browsers without any DNS setup.
    platform_domain: str = "kiki.localhost"

    # "test" = checkout marks orders paid without charging a card (local only).
    # "stripe" = real payments through Stripe Connect (connected in a later step).
    payments_mode: Literal["test", "stripe"] = "test"

    # Stripe (Connect, direct charges): the platform's secret key, and KIKI's cut of each sale
    # until plan billing sets it per plan.
    stripe_secret_key: str = ""
    # Verifies Stripe's webhook calls (from `stripe listen` locally, or the dashboard in production).
    stripe_webhook_secret: str = ""
    # A second webhook endpoint for events from businesses' own accounts (Connect), if set up separately.
    stripe_connect_webhook_secret: str = ""
    # KIKI's cut of online sales for businesses without a plan yet (each plan sets its own).
    platform_fee_percent: float = 2.0
    trial_days: int = 14
    # The email businesses invite into App Store Connect (as App Manager) so KIKI can publish their iPhone app,
    # and the name of KIKI's Google Play developer account (APPS_EMAIL, PLAY_DEVELOPER_NAME in .env).
    apps_email: str = "apps@kiki.dev"
    # Encrypts businesses' app signing keys (APP_SECRETS_KEY in .env: a Fernet key; never share or commit it)
    app_secrets_key: str = ""
    # Where finished app files are kept (private: only the business's owners and managers download them)
    app_builds_dir: str = "builds"
    # The app builder (builder/ in the repo): node, and the Android build script
    app_builder_dir: str = "../builder"
    play_developer_name: str = "KIKI"
    studio_live: bool = False  # KIKI Studio's $100 access fee is only charged once Studio launches

    # Uploaded photos. "local": saved in upload_dir and served by the API at <public_api_url>/uploads/...
    # "s3": cloud storage (Cloudflare R2 recommended; Amazon S3 and Backblaze B2 also work).
    storage_mode: Literal["local", "s3"] = "local"
    upload_dir: str = "uploads"
    # Bookkeeping records (monthly archive files): kept privately, never served at a public address. "local": in
    # records_dir; "s3": in s3_records_bucket (a PRIVATE bucket; blank = the photos bucket, under records/).
    records_dir: str = "records"
    s3_records_bucket: str = ""
    s3_endpoint_url: str = ""  # R2: https://<account id>.r2.cloudflarestorage.com (empty for Amazon S3)
    s3_region: str = "auto"  # R2 uses "auto"; Amazon S3 e.g. "us-east-1"
    s3_bucket: str = ""
    s3_access_key_id: str = ""
    s3_secret_access_key: str = ""
    s3_public_url: str = ""  # where the bucket's files are served, e.g. https://media.yourkikidomain
    public_api_url: str = "http://localhost:8000"
    max_upload_bytes: int = 10_000_000
    max_audio_bytes: int = 20_000_000  # background music for KIKI Studio sites
    max_video_bytes: int = 30_000_000  # looping section background videos for KIKI Studio sites

    # "outbox" = emails are saved as files in outbox_dir and shown at /dev/outbox (local only).
    # A real email service is connected for production in a later step.
    email_mode: Literal["outbox"] = "outbox"
    outbox_dir: str = "outbox"
    # How links in emails reach a store: {host} is its address, e.g. luna.kiki.localhost.
    storefront_url: str = "http://{host}:3000"
    # Custom domains point here: www/subdomains with a CNAME, the bare domain with an A record.
    domains_cname: str = "domains.kiki.localhost"
    domains_ip: str = "127.0.0.1"
    max_custom_domains: int = 5
    # Vercel: serves the stores with HTTPS (also on domains businesses connect).
    vercel_token: str = ""
    vercel_team_id: str = ""
    vercel_project: str = ""  # the KIKI web app's project id or name
    dashboard_url: str = "http://localhost:3000"
    # Other addresses of KIKI's own web app allowed to call the API from a browser (comma-separated origins,
    # e.g. https://kiki.com,https://www.kiki.com). Store addresses and connected domains are allowed automatically.
    app_origins: str = ""

    # Text messages. "outbox" = saved next to the email outbox (local); "twilio" = really sent.
    sms_mode: Literal["outbox", "twilio"] = "outbox"
    twilio_account_sid: str = ""
    twilio_auth_token: str = ""
    twilio_messaging_service_sid: str = ""  # a Messaging Service (handles STOP replies and US A2P registration)

    # Scheduled jobs (e.g. sending review requests) must send this in the X-Cron-Secret header.
    cron_secret: str = ""

    # Where the visitor's IP comes from, for the firewall (app/firewall.py): "none" = the connection itself
    # (local), "cloudflare" = the CF-Connecting-IP header, "forwarded" = the first X-Forwarded-For address.
    # Only trust a header when the API can't be reached except through that proxy.
    firewall_trust: Literal["none", "cloudflare", "forwarded"] = "none"
    # Shared with the web app's server (KIKI_WEB_SECRET there): its page loads for every shopper come from one
    # address, so requests carrying this secret skip the overall per-IP limit. Same value on both; keep it secret.
    web_server_secret: str = ""

    # KIKI's own team: these sign-ins can open the platform admin (every business, plans, suspending).
    # Comma-separated emails. Locally (not production), admin@kiki.dev works when this is empty.
    kiki_admins: str = ""

    def admin_emails(self) -> set[str]:
        emails = {e.strip().lower() for e in self.kiki_admins.split(",") if e.strip()}
        if not emails and self.app_env != "production":
            emails = {"admin@kiki.dev"}
        return emails

    # AI writing help (KIKI Studio, News & blog, photo descriptions): Claude, through Anthropic's official API.
    # Off until ANTHROPIC_API_KEY is set in .env (never share or commit it). Growth, Pro and Premium plans.
    anthropic_api_key: str = ""
    ai_model: str = "claude-opus-5-5"
    ai_daily_limit: int = 100  # AI requests per business per day
    assistant_model: str = "claude-opus-5-5"  # the Studio Guide (claude-sonnet-5-5 is about half the cost)
    assistant_daily_limit: int = 200  # Studio Guide questions per business per day

    # Largest site design the API accepts, in bytes.
    max_design_bytes: int = 2_000_000

    @model_validator(mode="after")
    def _no_dev_login_in_production(self) -> "Settings":
        if self.app_env == "production" and self.auth_mode == "dev":
            raise ValueError("AUTH_MODE=dev is not allowed when APP_ENV=production")
        if self.app_env == "production" and self.email_mode == "outbox":
            raise ValueError("EMAIL_MODE=outbox is not allowed when APP_ENV=production")
        if self.app_env == "production" and self.storage_mode == "local":
            raise ValueError("STORAGE_MODE=local is not allowed when APP_ENV=production (photos would be lost on redeploy)")
        if self.storage_mode == "s3" and not (self.s3_bucket and self.s3_public_url and self.s3_access_key_id and self.s3_secret_access_key):
            raise ValueError("STORAGE_MODE=s3 needs S3_BUCKET, S3_PUBLIC_URL, S3_ACCESS_KEY_ID and S3_SECRET_ACCESS_KEY")
        if self.app_env == "production" and self.storage_mode == "s3" and not self.s3_records_bucket:
            raise ValueError("S3_RECORDS_BUCKET (a private bucket) is required in production: bookkeeping records must never sit in the public photos bucket")
        if self.app_env == "production" and self.payments_mode == "test":
            raise ValueError("PAYMENTS_MODE=test is not allowed when APP_ENV=production")
        return self


@lru_cache
def get_settings() -> Settings:
    return Settings()
