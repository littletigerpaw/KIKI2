"""Keeping KIKI running: errors caught anywhere in the API (and reported by browsers) are saved,
grouped and shown in the admin; every run of the scheduled jobs is logged.

Saved errors never include request bodies, and database errors lose their parameter values,
so customers' personal details and card data don't end up in the error log."""

import hashlib
import re
import traceback as tb
import uuid
from collections.abc import Callable
from datetime import UTC, datetime, timedelta
from pathlib import Path

from fastapi import Request
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.db import SessionLocal
from app.models import JobRun, PlatformError

APP_DIR = str(Path(__file__).resolve().parent)
STARTED_AT = datetime.now(UTC)
WEB_LIMIT_PER_10_MIN = 200  # browsers can report errors without signing in, so cap how many new ones are saved


def _clean(message: str, limit: int = 4000) -> str:
    """Drops the values SQLAlchemy prints after a failed query (they can be customers' details)."""
    message = re.sub(r"\[parameters: .*?\]", "[parameters hidden]", message, flags=re.S)
    message = re.sub(r"\(Background on this error at: [^)]*\)", "", message)
    message = message.strip()
    return message if len(message) <= limit else "…" + message[-limit:]  # the end says the most (the line that failed)


def _who(request: Request | None) -> str | None:
    if request is None:
        return None
    header = request.headers.get("authorization", "")
    m = re.match(r"Bearer (?:dev|dev-customer):(\S+@\S+)$", header)
    if m:
        return m.group(1).lower()
    if header.startswith("Bearer kiki_adm_"):
        return "admin key"
    return None


def _save(fingerprint: str, **fields) -> uuid.UUID | None:  # noqa: ANN003
    """Adds one to the open error with this fingerprint, or saves a new one. Never raises."""
    try:
        with SessionLocal() as session:
            row = session.scalar(select(PlatformError).where(PlatformError.fingerprint == fingerprint, PlatformError.resolved_at.is_(None))
                                 .order_by(PlatformError.last_seen.desc()).limit(1))
            now = datetime.now(UTC)
            if row is not None:
                row.count += 1
                row.last_seen = now
                for key in ("traceback", "business_id", "user_email", "user_agent", "message"):
                    if fields.get(key):
                        setattr(row, key, fields[key])  # keep the latest example
            else:
                if fields["source"] == "web":
                    recent = session.scalar(select(func.count()).select_from(PlatformError).where(
                        PlatformError.source == "web", PlatformError.first_seen > now - timedelta(minutes=10)))
                    if (recent or 0) >= WEB_LIMIT_PER_10_MIN:
                        return None
                row = PlatformError(fingerprint=fingerprint, first_seen=now, last_seen=now, count=1, **fields)
                session.add(row)
            session.commit()
            return row.id
    except Exception:  # noqa: BLE001 - reporting an error must never cause another one
        return None


def _fingerprint(*parts: str) -> str:
    return hashlib.sha256("|".join(parts).encode()).hexdigest()


def record_exception(exc: BaseException, where: str, request: Request | None = None) -> uuid.UUID | None:
    """Saves an error the API hit. `where` is e.g. "GET /businesses/{business_id}/orders" or "job: reminders"."""
    frames = tb.extract_tb(exc.__traceback__)
    ours = [f for f in frames if f.filename.startswith(APP_DIR)]
    spot = f"{Path(ours[-1].filename).name}:{ours[-1].lineno}" if ours else ""
    kind = type(exc).__name__
    business = request.path_params.get("business_id") if request is not None else None
    try:
        business_id = uuid.UUID(str(business)) if business else None
    except ValueError:
        business_id = None
    text = "".join(tb.format_exception(type(exc), exc, exc.__traceback__))
    return _save(
        _fingerprint("api", kind, where, spot),
        source="api", kind=kind[:120], message=_clean(str(exc)) or kind, where=where[:300], traceback=_clean(text, 20000),
        business_id=business_id, user_email=_who(request), user_agent=(request.headers.get("user-agent") or "")[:300] if request else None,
    )


def route_of(request: Request) -> str:
    route = request.scope.get("route")
    return f"{request.method} {getattr(route, 'path', request.url.path)}"


def record_web_error(kind: str, message: str, stack: str | None, url: str, user_agent: str | None, email: str | None) -> uuid.UUID | None:
    """Saves an error a page hit in someone's browser."""
    page = re.sub(r"\?.*$", "", url)[:300]  # the query string can hold tokens
    page_shape = re.sub(r"[0-9a-f]{8}-[0-9a-f-]{27}", "{id}", page)  # the same page for every business groups together
    first = (message.splitlines() or [""])[0]
    return _save(
        _fingerprint("web", kind, re.sub(r"\d+", "N", first)[:200], page_shape),
        source="web", kind=(kind or "Error")[:120], message=_clean(message) or "(no message)", where=page,
        traceback=(stack or "")[:20000] or None, user_email=email, user_agent=(user_agent or "")[:300] or None,
    )


# ---------- Scheduled jobs ----------

def run_jobs(session: Session, jobs: dict[str, Callable[[Session], int]], trigger: str) -> JobRun:
    """Runs each job; one failing doesn't stop the others. Its error is saved and shown in the admin."""
    started = datetime.now(UTC)
    results: dict[str, int] = {}
    failed: dict[str, str] = {}
    for name, job in jobs.items():
        try:
            results[name] = job(session)
        except Exception as exc:  # noqa: BLE001
            session.rollback()
            results[name] = 0
            failed[name] = _clean(f"{type(exc).__name__}: {exc}")[:500]
            record_exception(exc, f"job: {name}")
    with SessionLocal() as log:
        run = JobRun(trigger=trigger, started_at=started, finished_at=datetime.now(UTC), results=results, failed=failed)
        log.add(run)
        log.commit()
        log.refresh(run)
        log.expunge(run)
    return run
