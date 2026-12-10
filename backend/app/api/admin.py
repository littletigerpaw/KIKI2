"""The KIKI platform admin, for KIKI's own team (settings.kiki_admins): every business on the
platform, its plan and sales, and pausing (suspending) one that breaks the rules or doesn't pay.

Each business's rows are protected by row-level security, so this switches to each business in turn
(like the scheduled jobs do) rather than reading across businesses in one query."""

import hashlib
import secrets
import subprocess
import uuid
from datetime import UTC, date, datetime, timedelta
from pathlib import Path
from typing import Annotated, Literal

from alembic.config import Config
from alembic.script import ScriptDirectory
from fastapi import APIRouter, BackgroundTasks, Depends, Header, HTTPException, Request, status
from pydantic import BaseModel, ConfigDict, Field
from sqlalchemy import func, select, text
from sqlalchemy.orm import Session

from app import admins, billing, emails, ops, stripe_pay
from app.api.reminders import JOBS
from app.platform_stats import AdminBusiness, AdminOverview, _row, overview
from app.auth import get_current_user, optional_customer_email
from app.config import get_settings
from app.db import get_session, use_tenant
from app.models import AdminAction, AdminKey, AdminMember, BusinessNote, DesignOrder, PlatformSnapshot, SupportGrant, Business, BusinessModule, Domain, JobRun, Membership, PlatformError, User

router = APIRouter(prefix="/admin", tags=["platform admin"])
SessionDep = Annotated[Session, Depends(get_session)]


KEY_PREFIX = "kiki_adm_"


class Admin(BaseModel):
    who: str  # the admin's email, or "key: <name>" for a tool using an admin key
    via_key: bool
    role: str = "super"  # super | support | designer | viewer, or key:write / key:read (app/admins.py)


def _hash(key: str) -> str:
    return hashlib.sha256(key.encode()).hexdigest()


def require_admin(request: Request, session: SessionDep, authorization: Annotated[str | None, Header()] = None) -> Admin:
    """A KIKI admin signed in (KIKI_ADMINS, or on the Team tab), or a tool using an admin key, allowed to do
    this by their role (app/admins.py). Everyone else gets 404, so nobody learns this exists."""
    route = getattr(request.scope.get("route"), "path", request.url.path)
    need = admins.need_for(request.method, route)
    if authorization and authorization.startswith(f"Bearer {KEY_PREFIX}"):
        key = session.scalar(select(AdminKey).where(AdminKey.key_hash == _hash(authorization.removeprefix("Bearer ").strip()),
                                                    AdminKey.revoked_at.is_(None)))
        if key is None:
            raise HTTPException(status.HTTP_401_UNAUTHORIZED, "That admin key isn't valid (or was revoked)")
        role = f"key:{key.scope}"
        if not admins.can(role, need):
            raise HTTPException(status.HTTP_403_FORBIDDEN, "This key can only read" if key.scope == "read" else "Admin keys can't do this")
        key.last_used_at = datetime.now(UTC)
        name = key.name
        session.commit()
        return Admin(who=f"key: {name}", via_key=True, role=role)
    user = get_current_user(session, authorization)
    role = admins.role_of(session, user.email)
    if role is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Not found")
    if not admins.can(role, need):
        raise HTTPException(status.HTTP_403_FORBIDDEN, f"Your KIKI role ({admins.ROLES[role]}) can't do this")
    return Admin(who=user.email.lower(), via_key=False, role=role)


AdminUser = Annotated[Admin, Depends(require_admin)]


def require_person(admin: AdminUser) -> Admin:
    """Some things only a signed-in admin may do (not a tool with a key), like making keys."""
    if admin.via_key:
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Only a signed-in KIKI admin can do this")
    return admin


PersonAdmin = Annotated[Admin, Depends(require_person)]


def log(session: Session, admin: Admin, action: str, target: str | None = None, detail: str | None = None) -> None:
    """Saved with the change (the caller commits)."""
    session.add(AdminAction(who=admin.who, action=action, target=(target or "")[:200] or None, detail=detail))


class SuspendIn(BaseModel):
    reason: str = Field(min_length=3, max_length=500)
    notify: bool = True  # email the owners


@router.get("/businesses", response_model=AdminOverview)
def businesses(_: AdminUser, session: SessionDep) -> AdminOverview:
    """Every business on KIKI, newest first, with platform totals."""
    return overview(session)


def _owners(session: Session, business_id: uuid.UUID) -> list[str]:
    return list(session.scalars(select(User.email).join(Membership, Membership.user_id == User.id)
                                .where(Membership.business_id == business_id, Membership.role == "owner")))


def _business(session: Session, business_id: uuid.UUID) -> Business:
    use_tenant(session, business_id=business_id)
    b = session.get(Business, business_id)
    if b is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Business not found")
    return b


@router.post("/businesses/{business_id}/suspend", response_model=AdminBusiness)
def suspend(business_id: uuid.UUID, data: SuspendIn, admin: AdminUser, session: SessionDep, background: BackgroundTasks) -> AdminBusiness:
    """Takes the store offline (its pages, checkout and scheduled emails stop). The owners can still
    sign in to their dashboard, and nothing is deleted."""
    b = _business(session, business_id)
    if b.status == "suspended":
        raise HTTPException(status.HTTP_409_CONFLICT, "It's already suspended")
    b.status, b.suspended_reason, b.suspended_at = "suspended", data.reason.strip(), datetime.now(UTC)
    name, owners = b.name, _owners(session, business_id)
    log(session, admin, "business.suspend", name, data.reason.strip())
    session.commit()
    if data.notify:
        background.add_task(emails.deliver, emails.business_suspended(name, owners, data.reason.strip()))
    now = datetime.now(UTC)
    return _row(session, business_id, now - timedelta(days=30), now)  # type: ignore[return-value]


@router.post("/businesses/{business_id}/restore", response_model=AdminBusiness)
def restore(business_id: uuid.UUID, admin: AdminUser, session: SessionDep, background: BackgroundTasks) -> AdminBusiness:
    """Puts a suspended store back online."""
    b = _business(session, business_id)
    if b.status == "active":
        raise HTTPException(status.HTTP_409_CONFLICT, "It isn't suspended")
    b.status, b.suspended_reason, b.suspended_at = "active", None, None
    name, owners = b.name, _owners(session, business_id)
    log(session, admin, "business.restore", name)
    session.commit()
    background.add_task(emails.deliver, emails.business_restored(name, owners))
    now = datetime.now(UTC)
    return _row(session, business_id, now - timedelta(days=30), now)  # type: ignore[return-value]


@router.get("/whoami")
def whoami(admin: AdminUser) -> Admin:
    """Check a sign-in or an admin key works."""
    return admin


# ---------- Errors ----------

class ErrorOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    source: str  # api | web
    kind: str
    message: str
    where: str
    business_id: uuid.UUID | None
    business_name: str | None = None
    user_email: str | None
    count: int
    first_seen: datetime
    last_seen: datetime
    resolved_at: datetime | None
    resolved_by: str | None
    note: str | None


class ErrorDetail(ErrorOut):
    traceback: str | None
    user_agent: str | None


class ErrorList(BaseModel):
    open: int
    new_24h: int  # first seen in the last day
    errors: list[ErrorOut]


class ResolveIn(BaseModel):
    note: str | None = Field(default=None, max_length=2000)  # what was done about it


def _names(session: Session, ids: set[uuid.UUID]) -> dict[uuid.UUID, str]:
    out = {}
    for i in ids:
        session.rollback()
        use_tenant(session, business_id=i)
        b = session.get(Business, i)
        if b is not None:
            out[i] = b.name
    return out


@router.get("/errors", response_model=ErrorList)
def errors(_: AdminUser, session: SessionDep, state: Literal["open", "resolved", "all"] = "open",
           source: Literal["api", "web"] | None = None, q: str | None = None, limit: int = 100) -> ErrorList:
    """Errors the API hit and browsers reported, the most recent first. The same error is grouped
    (count, first and last seen) until it's marked resolved."""
    query = select(PlatformError)
    if state == "open":
        query = query.where(PlatformError.resolved_at.is_(None))
    elif state == "resolved":
        query = query.where(PlatformError.resolved_at.is_not(None))
    if source:
        query = query.where(PlatformError.source == source)
    if q:
        like = f"%{q.strip()}%"
        query = query.where(PlatformError.message.ilike(like) | PlatformError.where.ilike(like) | PlatformError.kind.ilike(like))
    rows = list(session.scalars(query.order_by(PlatformError.last_seen.desc()).limit(min(max(limit, 1), 500))))
    open_count = session.scalar(select(func.count()).select_from(PlatformError).where(PlatformError.resolved_at.is_(None))) or 0
    new = session.scalar(select(func.count()).select_from(PlatformError).where(PlatformError.first_seen > datetime.now(UTC) - timedelta(days=1))) or 0
    out = [ErrorOut.model_validate(r) for r in rows]
    names = _names(session, {r.business_id for r in out if r.business_id})
    for r in out:
        r.business_name = names.get(r.business_id) if r.business_id else None
    return ErrorList(open=open_count, new_24h=new, errors=out)


def _error(session: Session, error_id: uuid.UUID) -> PlatformError:
    row = session.get(PlatformError, error_id)
    if row is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Error not found")
    return row


@router.get("/errors/{error_id}", response_model=ErrorDetail)
def error_detail(error_id: uuid.UUID, _: AdminUser, session: SessionDep) -> ErrorDetail:
    """One error with its full traceback (where in the code it happened)."""
    out = ErrorDetail.model_validate(_error(session, error_id))
    if out.business_id:
        out.business_name = _names(session, {out.business_id}).get(out.business_id)
    return out


@router.post("/errors/{error_id}/resolve", response_model=ErrorDetail)
def resolve_error(error_id: uuid.UUID, data: ResolveIn, admin: AdminUser, session: SessionDep) -> ErrorDetail:
    """Marks it fixed. If it happens again it shows up as a new open error."""
    row = _error(session, error_id)
    row.resolved_at, row.resolved_by, row.note = datetime.now(UTC), admin.who, (data.note or "").strip() or None
    log(session, admin, "error.resolve", f"{row.kind}: {row.message[:120]}", row.note)
    session.commit()
    return error_detail(error_id, admin, session)


@router.post("/errors/{error_id}/reopen", response_model=ErrorDetail)
def reopen_error(error_id: uuid.UUID, admin: AdminUser, session: SessionDep) -> ErrorDetail:
    row = _error(session, error_id)
    row.resolved_at = row.resolved_by = None
    log(session, admin, "error.reopen", f"{row.kind}: {row.message[:120]}")
    session.commit()
    return error_detail(error_id, admin, session)


@router.post("/errors/test")
def test_error(_: AdminUser) -> None:
    """Raises an error on purpose, to check errors are being caught and shown."""
    raise RuntimeError("Test error from the KIKI admin (safe to resolve)")


class WebError(BaseModel):
    kind: str = Field(default="Error", max_length=120)
    message: str = Field(max_length=4000)
    stack: str | None = Field(default=None, max_length=20000)
    url: str = Field(max_length=1000)


public_router = APIRouter(tags=["platform"])


@public_router.post("/errors", status_code=status.HTTP_204_NO_CONTENT, include_in_schema=False)
def report_web_error(data: WebError, request: Request, email: Annotated[str | None, Depends(optional_customer_email)] = None) -> None:
    """Pages report errors they hit in someone's browser (dashboard and stores)."""
    ops.record_web_error(data.kind, data.message, data.stack, data.url, request.headers.get("user-agent"), email)


# ---------- Scheduled jobs ----------

class JobRunOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    trigger: str  # schedule | admin
    started_at: datetime
    finished_at: datetime | None
    results: dict[str, int]
    failed: dict[str, str]


class JobsOut(BaseModel):
    jobs: list[str]
    runs: list[JobRunOut]


class RunIn(BaseModel):
    only: list[str] | None = None  # just these jobs (default: all)


@router.get("/jobs", response_model=JobsOut)
def jobs(_: AdminUser, session: SessionDep) -> JobsOut:
    """The scheduled jobs and their last 30 runs."""
    runs = session.scalars(select(JobRun).order_by(JobRun.started_at.desc()).limit(30))
    return JobsOut(jobs=list(JOBS), runs=[JobRunOut.model_validate(r) for r in runs])


@router.post("/jobs/run", response_model=JobRunOut)
def run_jobs(data: RunIn, admin: AdminUser, session: SessionDep) -> JobRunOut:
    """Runs the scheduled jobs now (reminders, review requests, repeat invoices...)."""
    unknown = set(data.only or []) - set(JOBS)
    if unknown:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, f"No job called {', '.join(sorted(unknown))}")
    chosen = {k: v for k, v in JOBS.items() if not data.only or k in data.only}
    run = ops.run_jobs(session, chosen, "admin")
    session.rollback()
    log(session, admin, "jobs.run", ", ".join(chosen), f"failed: {', '.join(run.failed)}" if run.failed else None)
    session.commit()
    return JobRunOut.model_validate(run)


# ---------- Health ----------

class Check(BaseModel):
    key: str
    label: str
    state: Literal["ok", "warn", "bad"]
    detail: str


class Health(BaseModel):
    env: str
    release: str  # the code version running (git commit)
    started_at: datetime
    database_ms: float
    migration: str  # the newest database change in this code
    checks: list[Check]
    open_errors: int
    errors_24h: int  # how many times errors happened in the last day
    last_job_run: JobRunOut | None
    outbox_emails: int | None  # emails saved locally instead of sent (outbox mode)


def _release() -> str:
    try:
        out = subprocess.run(["git", "rev-parse", "--short", "HEAD"], capture_output=True, text=True, timeout=2,
                             cwd=Path(__file__).resolve().parent)
        return out.stdout.strip() or "unknown"
    except (OSError, subprocess.SubprocessError):
        return "unknown"


def _migration() -> str:
    ini = Path(__file__).resolve().parents[2] / "alembic.ini"
    cfg = Config(str(ini))
    cfg.set_main_option("script_location", str(ini.parent / "migrations"))
    return ScriptDirectory.from_config(cfg).get_current_head() or "?"


@router.get("/health", response_model=Health)
def health(_: AdminUser, session: SessionDep) -> Health:
    """Is everything set up and running? Configuration, the database, scheduled jobs and errors."""
    s = get_settings()
    prod = s.app_env == "production"
    t0 = datetime.now(UTC)
    session.execute(text("SELECT 1"))
    db_ms = (datetime.now(UTC) - t0).total_seconds() * 1000
    last = session.scalar(select(JobRun).where(JobRun.trigger == "schedule").order_by(JobRun.started_at.desc()).limit(1))
    since_run = datetime.now(UTC) - last.started_at if last else None

    def check(key: str, label: str, good: bool, detail: str, bad_in_prod: bool = True) -> Check:
        return Check(key=key, label=label, state="ok" if good else ("bad" if prod and bad_in_prod else "warn"), detail=detail)

    checks = [
        check("payments", "Payments", s.payments_mode == "stripe" and bool(s.stripe_secret_key),
              "Stripe connected" if s.payments_mode == "stripe" and s.stripe_secret_key else f"{s.payments_mode} mode (no real charges)"),
        check("stripe_webhook", "Stripe notifications", bool(s.stripe_webhook_secret), "Webhook secret set" if s.stripe_webhook_secret else "No webhook secret"),
        check("email", "Email", s.email_mode != "outbox", "Saved to the local outbox, not sent" if s.email_mode == "outbox" else f"Sending with {s.email_mode}"),
        check("sms", "Text messages", s.sms_mode == "twilio" and bool(s.twilio_account_sid), "Twilio" if s.sms_mode == "twilio" else "Saved to the local outbox", bad_in_prod=False),
        check("storage", "Photo storage", s.storage_mode == "s3", "Cloud storage" if s.storage_mode == "s3" else "Saved on this server"),
        check("auth", "Sign-in", s.auth_mode == "firebase", "Firebase" if s.auth_mode == "firebase" else "Dev sign-in (any email, no password)"),
        check("domains", "Custom domains (HTTPS)", bool(s.vercel_token and s.vercel_project), "Vercel connected" if s.vercel_token else "Vercel not connected", bad_in_prod=False),
        check("cron_secret", "Scheduled jobs secret", bool(s.cron_secret), "Set" if s.cron_secret else "CRON_SECRET not set, so /cron/run can't be called"),
        check("cron_running", "Scheduled jobs running", since_run is not None and since_run < timedelta(hours=1),
              "Never run on a schedule" if since_run is None else f"Last scheduled run {int(since_run.total_seconds() // 60)} min ago"),
        check("firewall_ip", "Firewall sees real visitor IPs", s.firewall_trust != "none",
              f"Reading IPs from {s.firewall_trust}" if s.firewall_trust != "none" else "FIREWALL_TRUST not set (fine locally; set to cloudflare behind Cloudflare)"),
        check("web_secret", "Web server secret", bool(s.web_server_secret),
              "Set" if s.web_server_secret else "WEB_SERVER_SECRET / KIKI_WEB_SECRET not set (store pages share one IP's limits)"),
        check("admins", "KIKI admins", bool(s.kiki_admins.strip()), "Set" if s.kiki_admins.strip() else "KIKI_ADMINS not set (local fallback admin@kiki.dev)"),
    ]
    open_errors = session.scalar(select(func.count()).select_from(PlatformError).where(PlatformError.resolved_at.is_(None))) or 0
    happened = session.scalar(select(func.coalesce(func.sum(PlatformError.count), 0)).where(PlatformError.last_seen > datetime.now(UTC) - timedelta(days=1))) or 0
    outbox = None
    if s.email_mode == "outbox":
        folder = Path(s.outbox_dir)
        outbox = len(list(folder.glob("*.json"))) if folder.exists() else 0
    return Health(env=s.app_env, release=_release(), started_at=ops.STARTED_AT, database_ms=round(db_ms, 1), migration=_migration(),
                  checks=checks, open_errors=open_errors, errors_24h=int(happened),
                  last_job_run=JobRunOut.model_validate(last) if last else None, outbox_emails=outbox)


# ---------- Admin keys (for KIKI's own tools, e.g. a maintenance bot) ----------

class KeyOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    name: str
    prefix: str
    scope: str  # read | write
    created_by: str
    created_at: datetime
    last_used_at: datetime | None
    revoked_at: datetime | None


class NewKey(KeyOut):
    key: str  # shown once


class KeyIn(BaseModel):
    name: str = Field(min_length=1, max_length=80)
    scope: Literal["read", "write"] = "read"


@router.get("/keys", response_model=list[KeyOut])
def keys(_: PersonAdmin, session: SessionDep) -> list[AdminKey]:
    return list(session.scalars(select(AdminKey).order_by(AdminKey.revoked_at.is_not(None), AdminKey.created_at.desc())))


@router.post("/keys", response_model=NewKey, status_code=status.HTTP_201_CREATED)
def create_key(data: KeyIn, admin: PersonAdmin, session: SessionDep) -> NewKey:
    """A key for a tool to use this admin API (Authorization: Bearer <key>). "read" can only look;
    "write" can also resolve errors, run jobs and suspend businesses. Only its fingerprint is stored."""
    key = KEY_PREFIX + secrets.token_urlsafe(32)
    row = AdminKey(name=data.name.strip(), prefix=key[: len(KEY_PREFIX) + 4], key_hash=_hash(key), scope=data.scope, created_by=admin.who)
    session.add(row)
    log(session, admin, "key.create", row.name, f"scope: {row.scope}")
    session.commit()
    return NewKey.model_validate({**KeyOut.model_validate(row).model_dump(), "key": key})


@router.delete("/keys/{key_id}", status_code=status.HTTP_204_NO_CONTENT)
def revoke_key(key_id: uuid.UUID, admin: PersonAdmin, session: SessionDep) -> None:
    row = session.get(AdminKey, key_id)
    if row is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Key not found")
    if row.revoked_at is None:
        row.revoked_at = datetime.now(UTC)
        log(session, admin, "key.revoke", row.name)
        session.commit()


class ActionOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    at: datetime
    who: str
    action: str
    target: str | None
    detail: str | None


@router.get("/activity", response_model=list[ActionOut])
def activity(_: AdminUser, session: SessionDep, limit: int = 100) -> list[AdminAction]:
    """What KIKI admins and their tools changed, newest first."""
    return list(session.scalars(select(AdminAction).order_by(AdminAction.at.desc()).limit(min(max(limit, 1), 500))))


# ---------- Support view: see a business's dashboard as its owner does, read-only ----------

SUPPORT_MINUTES = 60


class SupportIn(BaseModel):
    reason: str = Field(min_length=3, max_length=500)  # e.g. "Owner says the menu page crashes"


class SupportOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    business_id: uuid.UUID
    reason: str
    created_at: datetime
    expires_at: datetime


@router.post("/businesses/{business_id}/support", response_model=SupportOut, status_code=status.HTTP_201_CREATED)
def open_support(business_id: uuid.UUID, data: SupportIn, admin: PersonAdmin, session: SessionDep) -> SupportGrant:
    """Lets the signed-in admin open this business's dashboard for an hour. Everything is visible as the
    owner sees it, but nothing can be changed, and the visit is in the activity log."""
    b = _business(session, business_id)
    user = session.scalar(select(User).where(User.email == admin.who))
    if user is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Not found")
    now = datetime.now(UTC)
    for old in session.scalars(select(SupportGrant).where(SupportGrant.business_id == business_id, SupportGrant.user_id == user.id,
                                                          SupportGrant.ended_at.is_(None))):
        old.ended_at = now
    grant = SupportGrant(business_id=business_id, user_id=user.id, reason=data.reason.strip(), expires_at=now + timedelta(minutes=SUPPORT_MINUTES))
    session.add(grant)
    log(session, admin, "support.open", b.name, data.reason.strip())
    session.commit()
    return grant


@router.delete("/businesses/{business_id}/support", status_code=status.HTTP_204_NO_CONTENT)
def end_support(business_id: uuid.UUID, admin: PersonAdmin, session: SessionDep) -> None:
    user = session.scalar(select(User).where(User.email == admin.who))
    now = datetime.now(UTC)
    ended = 0
    for g in session.scalars(select(SupportGrant).where(SupportGrant.business_id == business_id, SupportGrant.user_id == (user.id if user else None),
                                                        SupportGrant.ended_at.is_(None), SupportGrant.expires_at > now)):
        g.ended_at = now
        ended += 1
    if ended:
        log(session, admin, "support.end", str(business_id))
    session.commit()


# ---------- One business in detail ----------

class TeamMemberOut(BaseModel):
    email: str
    role: str


class PaymentsOut(BaseModel):
    connected: bool  # has a Stripe account for its customers' payments
    ready: bool | None  # can take cards (None: couldn't ask Stripe)
    needs_info: int | None  # things the owner still has to fill in on Stripe
    problem: str | None = None


class DomainInfo(BaseModel):
    hostname: str
    kind: str
    verified: bool
    is_primary: bool


class NoteOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    author: str
    body: str
    created_at: datetime


class ErrorBrief(BaseModel):
    id: uuid.UUID
    kind: str
    message: str
    count: int
    last_seen: datetime
    resolved: bool


class VisitOut(BaseModel):
    admin: str
    reason: str
    created_at: datetime


class DesignBrief(BaseModel):
    id: uuid.UUID
    kind: str
    status: str


class BusinessDetailAdmin(BaseModel):
    business: AdminBusiness
    team: list[TeamMemberOut]
    payments: PaymentsOut
    domains: list[DomainInfo]
    notes: list[NoteOut]
    errors: list[ErrorBrief]
    support_visits: list[VisitOut]
    design: DesignBrief | None


def _payments(session: Session, business_id: uuid.UUID) -> PaymentsOut:
    account = session.scalar(select(Business.stripe_account_id).where(Business.id == business_id))
    if not account:
        return PaymentsOut(connected=False, ready=False, needs_info=None)
    if not stripe_pay.enabled():
        return PaymentsOut(connected=True, ready=None, needs_info=None, problem="Stripe isn't set up on this server")
    try:
        st = stripe_pay.account_status(account)
    except stripe_pay.PaymentError as e:
        return PaymentsOut(connected=True, ready=None, needs_info=None, problem=str(e))
    return PaymentsOut(connected=True, ready=st.ready, needs_info=st.needs_info)


@router.get("/businesses/{business_id}", response_model=BusinessDetailAdmin)
def business_detail(business_id: uuid.UUID, _: AdminUser, session: SessionDep) -> BusinessDetailAdmin:
    """Everything KIKI knows about one business: team, payouts, domains, notes, errors, support visits."""
    now = datetime.now(UTC)
    row = _row(session, business_id, now - timedelta(days=30), now)
    if row is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Business not found")
    team = [TeamMemberOut(email=e, role=r) for e, r in session.execute(
        select(User.email, Membership.role).join(User, User.id == Membership.user_id).where(Membership.business_id == business_id)
        .order_by(Membership.role.desc(), User.email))]
    domains = [DomainInfo(hostname=d.hostname, kind=d.kind, verified=d.verified, is_primary=d.is_primary)
               for d in session.scalars(select(Domain).where(Domain.business_id == business_id).order_by(Domain.is_primary.desc(), Domain.hostname))]
    payments = _payments(session, business_id)
    notes = [NoteOut.model_validate(n) for n in session.scalars(
        select(BusinessNote).where(BusinessNote.business_id == business_id).order_by(BusinessNote.created_at.desc()).limit(100))]
    errors = [ErrorBrief(id=e.id, kind=e.kind, message=e.message[:200], count=e.count, last_seen=e.last_seen, resolved=e.resolved_at is not None)
              for e in session.scalars(select(PlatformError).where(PlatformError.business_id == business_id).order_by(PlatformError.last_seen.desc()).limit(20))]
    visits = [VisitOut(admin=email, reason=g.reason, created_at=g.created_at) for g, email in session.execute(
        select(SupportGrant, User.email).join(User, User.id == SupportGrant.user_id).where(SupportGrant.business_id == business_id)
        .order_by(SupportGrant.created_at.desc()).limit(20))]
    order = session.scalar(select(DesignOrder).where(DesignOrder.business_id == business_id).order_by(DesignOrder.created_at.desc()).limit(1))
    return BusinessDetailAdmin(business=row, team=team, payments=payments, domains=domains, notes=notes, errors=errors, support_visits=visits,
                               design=DesignBrief(id=order.id, kind=order.kind, status=order.status) if order else None)


class NoteIn(BaseModel):
    body: str = Field(min_length=1, max_length=5000)


@router.post("/businesses/{business_id}/notes", response_model=NoteOut, status_code=status.HTTP_201_CREATED)
def add_note(business_id: uuid.UUID, data: NoteIn, admin: AdminUser, session: SessionDep) -> BusinessNote:
    _business(session, business_id)
    note = BusinessNote(business_id=business_id, author=admin.who, body=data.body.strip())
    session.add(note)
    session.commit()
    return note


@router.delete("/businesses/{business_id}/notes/{note_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_note(business_id: uuid.UUID, note_id: uuid.UUID, _: PersonAdmin, session: SessionDep) -> None:
    note = session.get(BusinessNote, note_id)
    if note is None or note.business_id != business_id:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Note not found")
    session.delete(note)
    session.commit()


class EmailIn(BaseModel):
    subject: str = Field(min_length=1, max_length=200)
    body: str = Field(min_length=1, max_length=10000)


@router.post("/businesses/{business_id}/email", status_code=status.HTTP_202_ACCEPTED)
def email_owners(business_id: uuid.UUID, data: EmailIn, admin: PersonAdmin, session: SessionDep, background: BackgroundTasks) -> dict:
    """Emails the business's owners and admins from KIKI, and keeps a copy in its notes."""
    b = _business(session, business_id)
    to = emails.team_emails(session, business_id)
    if not to:
        raise HTTPException(status.HTTP_409_CONFLICT, "This business has no owner to email")
    background.add_task(emails.deliver, emails.kiki_message(b.name, to, data.subject.strip(), data.body.strip()))
    session.add(BusinessNote(business_id=business_id, author=admin.who, body=f"✉️ Emailed {', '.join(to)}: {data.subject.strip()}\n\n{data.body.strip()}"))
    log(session, admin, "business.email", b.name, data.subject.strip())
    session.commit()
    return {"sent_to": to}


# ---------- Growth over time ----------

class Week(BaseModel):
    start: date  # Monday
    signups: int  # new businesses that week
    businesses: int | None  # at the end of the week (None before snapshots began)
    paying: int | None
    trialing: int | None
    mrr_cents: int | None  # monthly plan revenue at the end of the week


class Growth(BaseModel):
    weeks: list[Week]
    tracking_since: date | None  # the first daily snapshot (paying and revenue history starts here)


@router.get("/growth", response_model=Growth)
def growth(_: AdminUser, session: SessionDep, weeks: int = 26) -> Growth:
    """Week by week: sign-ups (from each business's join date), and paying businesses and plan revenue
    (from the daily snapshots; this week is live)."""
    weeks = min(max(weeks, 4), 104)
    live = overview(session)
    session.rollback()
    today = date.today()
    this_monday = today - timedelta(days=today.weekday())
    starts = [this_monday - timedelta(weeks=n) for n in range(weeks - 1, -1, -1)]
    signups: dict[date, int] = {}
    for r in live.businesses:
        d = r.created_at.date()
        monday = d - timedelta(days=d.weekday())
        signups[monday] = signups.get(monday, 0) + 1
    snaps = list(session.scalars(select(PlatformSnapshot).where(PlatformSnapshot.day >= starts[0]).order_by(PlatformSnapshot.day)))
    first = session.scalar(select(PlatformSnapshot.day).order_by(PlatformSnapshot.day).limit(1))
    out = []
    for start in starts:
        end = start + timedelta(days=6)
        if start == this_monday:
            t = live.totals
            out.append(Week(start=start, signups=signups.get(start, 0), businesses=t.businesses, paying=t.paying, trialing=t.trialing, mrr_cents=t.mrr_cents))
            continue
        last = next((s for s in reversed(snaps) if start <= s.day <= end), None)
        out.append(Week(start=start, signups=signups.get(start, 0), businesses=last.businesses if last else None,
                        paying=last.paying if last else None, trialing=last.trialing if last else None, mrr_cents=last.mrr_cents if last else None))
    return Growth(weeks=out, tracking_since=first)


# ---------- KIKI's own team (super admins only) ----------

class TeamMember(BaseModel):
    email: str
    role: str
    role_name: str
    locked: bool  # set in KIKI_ADMINS (change it there, not here)
    added_by: str | None
    created_at: datetime | None


class TeamOut(BaseModel):
    members: list[TeamMember]
    roles: dict[str, str]  # role -> name
    describe: dict[str, str]  # role -> what it can do


@router.get("/team", response_model=TeamOut)
def team(_: AdminUser, session: SessionDep) -> TeamOut:
    members = [TeamMember(email=e, role="super", role_name=admins.ROLES["super"], locked=True, added_by=None, created_at=None)
               for e in sorted(get_settings().admin_emails())]
    for m in session.scalars(select(AdminMember).order_by(AdminMember.email)):
        if m.email not in get_settings().admin_emails():
            members.append(TeamMember(email=m.email, role=m.role, role_name=admins.ROLES[m.role], locked=False, added_by=m.added_by, created_at=m.created_at))
    return TeamOut(members=members, roles=admins.ROLES, describe=admins.DESCRIBE)


class TeamIn(BaseModel):
    email: str = Field(min_length=3, max_length=320, pattern=r"^[^@\s]+@[^@\s]+\.[^@\s]+$")
    role: Literal["super", "support", "designer", "viewer"]


@router.put("/team", response_model=TeamOut)
def set_member(data: TeamIn, admin: PersonAdmin, session: SessionDep) -> TeamOut:
    """Adds someone to KIKI's team, or changes their role. They sign in with that email."""
    email = data.email.strip().lower()
    if email in get_settings().admin_emails():
        raise HTTPException(status.HTTP_409_CONFLICT, "That person is set in KIKI_ADMINS; change it there")
    row = session.get(AdminMember, email)
    if row is None:
        session.add(AdminMember(email=email, role=data.role, added_by=admin.who))
    else:
        row.role = data.role
    log(session, admin, "team.set", email, admins.ROLES[data.role])
    session.commit()
    return team(admin, session)


@router.delete("/team/{email}", response_model=TeamOut)
def remove_member(email: str, admin: PersonAdmin, session: SessionDep) -> TeamOut:
    row = session.get(AdminMember, email.strip().lower())
    if row is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Not on the team (people in KIKI_ADMINS are removed there)")
    session.delete(row)
    log(session, admin, "team.remove", row.email)
    session.commit()
    return team(admin, session)
