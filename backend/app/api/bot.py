"""The KIKI maintenance bot's side of the admin API, and the notice shown on every dashboard.

The bot (the `bot/` folder in this repo) runs on its own, with a write admin key: it claims a task,
has Claude look into the error in a copy of the code, and reports back with a diagnosis and, when it
could fix it, a pull request for a person to review. It never changes the live site itself."""

import uuid
from datetime import UTC, datetime, timedelta
from typing import Any, Literal

from fastapi import APIRouter, HTTPException, status
from pydantic import BaseModel, ConfigDict, Field
from sqlalchemy import exists, select
from sqlalchemy.orm import Session

from app.api.admin import AdminUser, ErrorDetail, PersonAdmin, SessionDep, _error, _names, log
from app.models import BotTask, PlatformError, PlatformSetting

router = APIRouter(prefix="/admin", tags=["platform admin"])
public_router = APIRouter(tags=["platform"])

ACTIVE = ("queued", "working")
STUCK_AFTER = timedelta(hours=2)  # a task "working" this long was abandoned (the bot stopped)


# ---------- Settings ----------

class BotSettings(BaseModel):
    auto: bool = False  # look into new server errors without being asked
    auto_min_count: int = Field(default=1, ge=1, le=1000)  # ...once they've happened this many times
    budget_cents: int = Field(default=500, ge=50, le=10000)  # the most one investigation may spend on Claude
    paused: bool = False  # take no work at all


def _get(session: Session, key: str) -> Any:  # noqa: ANN401
    row = session.get(PlatformSetting, key)
    return row.value if row else None


def _put(session: Session, key: str, value: Any, who: str) -> None:  # noqa: ANN401
    row = session.get(PlatformSetting, key)
    if value is None:
        if row is not None:
            session.delete(row)
    elif row is None:
        session.add(PlatformSetting(key=key, value=value, updated_by=who))
    else:
        row.value, row.updated_by, row.updated_at = value, who, datetime.now(UTC)


def bot_settings(session: Session) -> BotSettings:
    return BotSettings.model_validate(_get(session, "bot") or {})


@router.get("/bot/settings", response_model=BotSettings)
def get_settings_(_: AdminUser, session: SessionDep) -> BotSettings:
    return bot_settings(session)


@router.put("/bot/settings", response_model=BotSettings)
def put_settings(data: BotSettings, admin: PersonAdmin, session: SessionDep) -> BotSettings:
    _put(session, "bot", data.model_dump(), admin.who)
    log(session, admin, "bot.settings", None, ", ".join(f"{k}: {v}" for k, v in data.model_dump().items()))
    session.commit()
    return data


# ---------- Tasks ----------

class TaskOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    error_id: uuid.UUID | None
    status: str
    instructions: str | None
    requested_by: str
    requested_at: datetime
    started_at: datetime | None
    finished_at: datetime | None
    session_id: str | None
    progress: str | None
    diagnosis: str | None
    fix_summary: str | None
    files_changed: list[str]
    tests: str | None
    confidence: str | None
    branch: str | None
    pr_url: str | None
    cost_cents: int | None
    failure: str | None
    error_kind: str | None = None
    error_message: str | None = None
    error_where: str | None = None


def _out(session: Session, task: BotTask) -> TaskOut:
    out = TaskOut.model_validate(task)
    if task.error_id:
        err = session.get(PlatformError, task.error_id)
        if err:
            out.error_kind, out.error_message, out.error_where = err.kind, err.message[:300], err.where
    return out


def _task(session: Session, task_id: uuid.UUID) -> BotTask:
    task = session.get(BotTask, task_id)
    if task is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Task not found")
    return task


class AskIn(BaseModel):
    instructions: str | None = Field(default=None, max_length=4000)  # anything the bot should know or check


@router.post("/errors/{error_id}/bot", response_model=TaskOut, status_code=status.HTTP_201_CREATED)
def ask_bot(error_id: uuid.UUID, data: AskIn, admin: AdminUser, session: SessionDep) -> TaskOut:
    """Asks the bot to look into this error (and propose a fix if it can)."""
    err = _error(session, error_id)
    if session.scalar(select(BotTask.id).where(BotTask.error_id == error_id, BotTask.status.in_(ACTIVE))) is not None:
        raise HTTPException(status.HTTP_409_CONFLICT, "The bot is already on this one")
    task = BotTask(error_id=error_id, status="queued", instructions=(data.instructions or "").strip() or None, requested_by=admin.who)
    session.add(task)
    log(session, admin, "bot.ask", f"{err.kind}: {err.message[:120]}", task.instructions)
    session.commit()
    return _out(session, task)


@router.get("/bot/tasks", response_model=list[TaskOut])
def tasks(_: AdminUser, session: SessionDep, error_id: uuid.UUID | None = None, limit: int = 50) -> list[TaskOut]:
    query = select(BotTask).order_by(BotTask.requested_at.desc()).limit(min(max(limit, 1), 200))
    if error_id:
        query = query.where(BotTask.error_id == error_id)
    return [_out(session, t) for t in session.scalars(query)]


@router.get("/bot/tasks/{task_id}", response_model=TaskOut)
def task(task_id: uuid.UUID, _: AdminUser, session: SessionDep) -> TaskOut:
    return _out(session, _task(session, task_id))


@router.post("/bot/tasks/{task_id}/cancel", response_model=TaskOut)
def cancel(task_id: uuid.UUID, admin: AdminUser, session: SessionDep) -> TaskOut:
    """Stops a task. If the bot is working on it, it stops at its next check-in."""
    t = _task(session, task_id)
    if t.status not in ACTIVE:
        raise HTTPException(status.HTTP_409_CONFLICT, "It isn't running")
    t.status, t.finished_at, t.failure = "cancelled", datetime.now(UTC), f"Cancelled by {admin.who}"
    log(session, admin, "bot.cancel", str(t.id))
    session.commit()
    return _out(session, t)


# ---------- What the bot calls ----------

class Claim(BaseModel):
    task: TaskOut | None
    error: ErrorDetail | None
    settings: BotSettings


def _auto_task(session: Session, settings: BotSettings) -> BotTask | None:
    """When auto is on: the oldest open server error the bot hasn't looked at yet."""
    err = session.scalar(
        select(PlatformError).where(
            PlatformError.resolved_at.is_(None), PlatformError.source == "api", PlatformError.count >= settings.auto_min_count,
            ~exists().where(BotTask.error_id == PlatformError.id),
        ).order_by(PlatformError.first_seen).limit(1)
    )
    if err is None:
        return None
    task = BotTask(error_id=err.id, status="queued", requested_by="auto")
    session.add(task)
    session.flush()
    return task


@router.post("/bot/claim", response_model=Claim)
def claim(admin: AdminUser, session: SessionDep) -> Claim:
    """The bot takes the next task (marked working), with the full error. Nothing to do: task is null."""
    settings = bot_settings(session)
    now = datetime.now(UTC)
    for stuck in session.scalars(select(BotTask).where(BotTask.status == "working", BotTask.started_at < now - STUCK_AFTER)):
        stuck.status, stuck.finished_at, stuck.failure = "failed", now, "Stopped reporting (timed out)"
    if settings.paused:
        session.commit()
        return Claim(task=None, error=None, settings=settings)
    t = session.scalar(select(BotTask).where(BotTask.status == "queued").order_by(BotTask.requested_at).limit(1).with_for_update(skip_locked=True))
    if t is None and settings.auto:
        t = _auto_task(session, settings)
    if t is None:
        session.commit()
        return Claim(task=None, error=None, settings=settings)
    t.status, t.started_at, t.progress = "working", now, f"Picked up by {admin.who}"
    session.commit()
    error = None
    if t.error_id:
        error = ErrorDetail.model_validate(session.get(PlatformError, t.error_id))
        if error.business_id:
            error.business_name = _names(session, {error.business_id}).get(error.business_id)
        session.rollback()
    return Claim(task=_out(session, _task(session, t.id)), error=error, settings=settings)


class ProgressIn(BaseModel):
    progress: str | None = Field(default=None, max_length=300)
    session_id: str | None = Field(default=None, max_length=80)


@router.post("/bot/tasks/{task_id}/progress", response_model=TaskOut)
def progress(task_id: uuid.UUID, data: ProgressIn, _: AdminUser, session: SessionDep) -> TaskOut:
    """The bot checks in. If the task was cancelled, the answer says so (status "cancelled") and the bot stops."""
    t = _task(session, task_id)
    if t.status == "working":
        if data.progress:
            t.progress = data.progress
        if data.session_id:
            t.session_id = data.session_id
        session.commit()
    return _out(session, t)


class FinishIn(BaseModel):
    status: Literal["done", "failed"]
    diagnosis: str | None = Field(default=None, max_length=20000)
    fix_summary: str | None = Field(default=None, max_length=20000)
    files_changed: list[str] = Field(default_factory=list, max_length=200)
    tests: str | None = Field(default=None, max_length=20000)
    confidence: Literal["low", "medium", "high"] | None = None
    branch: str | None = Field(default=None, max_length=120)
    pr_url: str | None = Field(default=None, max_length=300)
    cost_cents: int | None = Field(default=None, ge=0)
    failure: str | None = Field(default=None, max_length=4000)


@router.post("/bot/tasks/{task_id}/finish", response_model=TaskOut)
def finish(task_id: uuid.UUID, data: FinishIn, admin: AdminUser, session: SessionDep) -> TaskOut:
    """The bot's report. The error stays open: a person reviews the pull request, merges it, then resolves it."""
    t = _task(session, task_id)
    if t.status != "working":
        raise HTTPException(status.HTTP_409_CONFLICT, f"The task is {t.status}")
    for field, value in data.model_dump().items():
        setattr(t, field, value)
    t.finished_at, t.progress = datetime.now(UTC), None
    log(session, admin, "bot.finish", str(t.id), data.pr_url or data.failure or data.status)
    session.commit()
    return _out(session, t)


# ---------- A notice on every dashboard (e.g. planned maintenance) ----------

class Notice(BaseModel):
    message: str = Field(min_length=1, max_length=500)
    level: Literal["info", "warning"] = "info"


@public_router.get("/notice", response_model=Notice | None)
def notice(session: SessionDep) -> Notice | None:
    """The KIKI-wide notice dashboards show at the top, if there is one."""
    value = _get(session, "notice")
    return Notice.model_validate(value) if value else None


@router.put("/notice", response_model=Notice | None)
def put_notice(data: Notice | None, admin: PersonAdmin, session: SessionDep) -> Notice | None:
    """Shows a notice on every business's dashboard (send null to take it down)."""
    _put(session, "notice", data.model_dump() if data else None, admin.who)
    log(session, admin, "notice.set" if data else "notice.clear", data.message[:200] if data else None)
    session.commit()
    return data
