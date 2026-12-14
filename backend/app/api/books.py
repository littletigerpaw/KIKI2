"""The books, for owners, admins and bookkeepers: a period's summary, the ledger and journal as CSV, each month's
archive file, closing months (so their records can't change), noting when tax was filed, and notes. Bookkeepers see
every company they keep the books for in one list (/me/books)."""

import uuid
from datetime import UTC, date, datetime
from typing import Annotated, Literal

from fastapi import APIRouter, Depends, HTTPException, Path, Query, Response, status
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.orm import Session

from app import books, storage
from app.auth import BOOKS_ROLES, CurrentUser, require_books
from app.db import get_session, use_tenant
from app.models import BookPeriod, Business, Membership

router = APIRouter(tags=["books"])
SessionDep = Annotated[Session, Depends(get_session)]
PERIOD = r"^\d{4}-(0[1-9]|1[0-2])$"
Period = Annotated[str, Path(pattern=PERIOD, description="A month, e.g. 2026-11")]


def _business(session: Session, user: CurrentUser, business_id: uuid.UUID) -> tuple[Business, str]:
    m = require_books(session, user, business_id)
    b = session.get(Business, business_id)
    assert b is not None
    return b, m.role


def _range(b: Business, start: date | None, end: date | None) -> tuple[date, date]:
    if start is None or end is None:
        s, e = books.month_range(books.last_month(b))
        start, end = start or s, end or e
    if end < start or (end - start).days > 370:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, "Choose up to a year, ending after it starts")
    return start, end


@router.get("/businesses/{business_id}/books/summary")
def summary(business_id: uuid.UUID, user: CurrentUser, session: SessionDep,
            start: Annotated[date | None, Query()] = None, end: Annotated[date | None, Query()] = None) -> dict:
    b, _ = _business(session, user, business_id)
    start, end = _range(b, start, end)
    return books.summary(b, books.ledger(session, b, start, end), start, end)


@router.get("/businesses/{business_id}/books/export")
def export(business_id: uuid.UUID, user: CurrentUser, session: SessionDep, kind: Literal["ledger", "journal"] = "ledger",
           start: Annotated[date | None, Query()] = None, end: Annotated[date | None, Query()] = None) -> Response:
    """The ledger (every sale and refund) or journal (for QuickBooks, Xero…) as a CSV file."""
    b, _ = _business(session, user, business_id)
    start, end = _range(b, start, end)
    lines = books.ledger(session, b, start, end)
    body = books.ledger_csv(b, lines) if kind == "ledger" else books.journal_csv(b, lines)
    name = f"{b.slug}-{kind}-{start.isoformat()}-to-{end.isoformat()}.csv"
    return Response(body, media_type="text/csv; charset=utf-8", headers={"Content-Disposition": f'attachment; filename="{name}"'})


class PeriodOut(BaseModel):
    period: str
    archived: bool
    size_bytes: int | None
    sha256: str | None
    lines: int | None
    built_at: datetime | None
    built_by: str | None
    closed_at: datetime | None
    closed_by: str | None
    tax_filed_at: date | None
    tax_filed_ref: str | None
    notes: str


def _out(period: str, row: BookPeriod | None) -> PeriodOut:
    return PeriodOut(period=period, archived=bool(row and row.file_key), size_bytes=row.size_bytes if row else None, sha256=row.sha256 if row else None,
                     lines=row.lines if row else None, built_at=row.built_at if row else None, built_by=row.built_by if row else None,
                     closed_at=row.closed_at if row else None, closed_by=row.closed_by if row else None,
                     tax_filed_at=row.tax_filed_at if row else None, tax_filed_ref=row.tax_filed_ref if row else None, notes=row.notes if row else "")


@router.get("/businesses/{business_id}/books/periods", response_model=list[PeriodOut])
def periods(business_id: uuid.UUID, user: CurrentUser, session: SessionDep) -> list[PeriodOut]:
    """Every finished month, newest first, with its archive and status."""
    b, _ = _business(session, user, business_id)
    rows = {r.period: r for r in session.scalars(select(BookPeriod).where(BookPeriod.business_id == b.id))}
    return [_out(p, rows.get(p)) for p in reversed(books.months(books.first_month(session, b), books.last_month(b)))]


def _period(session: Session, b: Business, period: str) -> BookPeriod:
    if period > books.last_month(b):
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, "That month isn't over yet")
    return session.get(BookPeriod, (b.id, period)) or BookPeriod(business_id=b.id, period=period, notes="")


@router.post("/businesses/{business_id}/books/periods/{period}/build", response_model=PeriodOut)
def build(business_id: uuid.UUID, period: Period, user: CurrentUser, session: SessionDep) -> PeriodOut:
    """Makes (or remakes) a month's archive file from the records as they are now."""
    b, _ = _business(session, user, business_id)
    _period(session, b, period)
    try:
        return _out(period, books.build_archive(session, b, period, user.email))
    except ValueError as e:
        raise HTTPException(status.HTTP_409_CONFLICT, str(e)) from e


@router.get("/businesses/{business_id}/books/periods/{period}/file")
def download(business_id: uuid.UUID, period: Period, user: CurrentUser, session: SessionDep) -> Response:
    b, _ = _business(session, user, business_id)
    row = session.get(BookPeriod, (b.id, period))
    if row is None or not row.file_key:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "This month's records haven't been made yet")
    try:
        data = storage.read_record(row.file_key)
    except (FileNotFoundError, OSError) as e:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "The records file is missing; make it again") from e
    return Response(data, media_type="application/zip", headers={
        "Content-Disposition": f'attachment; filename="{b.slug}-books-{period}.zip"', "X-Checksum-SHA256": row.sha256 or ""})


class PeriodUpdate(BaseModel):
    closed: bool | None = None
    tax_filed_at: date | None = None
    tax_filed_ref: str | None = Field(default=None, max_length=120)
    clear_tax_filed: bool = False
    notes: str | None = Field(default=None, max_length=5000)


@router.put("/businesses/{business_id}/books/periods/{period}", response_model=PeriodOut)
def update(business_id: uuid.UUID, period: Period, data: PeriodUpdate, user: CurrentUser, session: SessionDep) -> PeriodOut:
    """Close a month (its archive is made first, then it can't change), reopen it (owners and admins), mark when tax
    was filed, or keep notes."""
    b, role = _business(session, user, business_id)
    row = _period(session, b, period)
    if data.closed is True and row.closed_at is None:
        row = books.build_archive(session, b, period, user.email)  # the records as they are at closing
        row.closed_at, row.closed_by = datetime.now(UTC), user.email
    elif data.closed is False and row.closed_at is not None:
        if role == "bookkeeper":
            raise HTTPException(status.HTTP_403_FORBIDDEN, "Only the owner or an admin can reopen a closed month")
        row.closed_at = row.closed_by = None
    if data.clear_tax_filed:
        row.tax_filed_at = row.tax_filed_ref = None
    elif data.tax_filed_at is not None:
        row.tax_filed_at, row.tax_filed_ref = data.tax_filed_at, (data.tax_filed_ref or "").strip() or None
    if data.notes is not None:
        row.notes = data.notes
    session.add(row)
    session.commit()
    return _out(period, row)


class ClientOut(BaseModel):
    business_id: uuid.UUID
    name: str
    role: str
    last_month: str
    open_months: int  # finished months not closed yet
    missing_archives: int
    tax_not_filed: int  # finished months without tax filed (in the last 12)
    last_closed: str | None


@router.get("/me/books", response_model=list[ClientOut])
def my_books(user: CurrentUser, session: SessionDep) -> list[ClientOut]:
    """Every company whose books this person keeps (as bookkeeper, owner or admin), with what needs doing."""
    rows = list(session.execute(select(Membership.business_id, Membership.role).where(Membership.user_id == user.id, Membership.role.in_(BOOKS_ROLES))))
    out = []
    for business_id, role in rows:
        session.rollback()
        use_tenant(session, user_id=user.id, business_id=business_id)
        b = session.get(Business, business_id)
        if b is None:
            continue
        done = {p.period: p for p in session.scalars(select(BookPeriod).where(BookPeriod.business_id == b.id))}
        recent = books.months(books.first_month(session, b), books.last_month(b))[-12:]
        closed = sorted((p for p, r in done.items() if r.closed_at), reverse=True)
        out.append(ClientOut(
            business_id=b.id, name=b.name, role=role, last_month=books.last_month(b),
            open_months=sum(1 for p in recent if not (done.get(p) and done[p].closed_at)),
            missing_archives=sum(1 for p in recent if not (done.get(p) and done[p].file_key)),
            tax_not_filed=sum(1 for p in recent if not (done.get(p) and done[p].tax_filed_at)),
            last_closed=closed[0] if closed else None,
        ))
    return sorted(out, key=lambda c: c.name.lower())
