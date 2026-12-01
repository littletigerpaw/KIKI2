"""Database connection and the per-request "tenant context".

Row-level security policies read two settings inside PostgreSQL:
  app.user_id      the signed-in user
  app.business_id  the business this request is working on
`use_tenant()` sets them, and they are re-applied at the start of every
transaction, so a commit in the middle of a request never drops them.
"""

from collections.abc import Iterator
from uuid import UUID

from sqlalchemy import create_engine, event, text
from sqlalchemy.orm import Session, sessionmaker

from app.config import get_settings

engine = create_engine(get_settings().database_url, pool_pre_ping=True)
SessionLocal = sessionmaker(engine, expire_on_commit=False)

_SET_CONTEXT = text("SELECT set_config('app.user_id', :user_id, true), set_config('app.business_id', :business_id, true)")


def _context(session: Session) -> dict[str, str]:
    return session.info.setdefault("tenant", {"user_id": "", "business_id": ""})


@event.listens_for(SessionLocal, "after_begin")
def _apply_tenant_context(session: Session, _transaction, connection) -> None:  # type: ignore[no-untyped-def]
    connection.execute(_SET_CONTEXT, _context(session))


def use_tenant(session: Session, *, user_id: UUID | None = None, business_id: UUID | None = None) -> None:
    """Set who is asking and which business they are working on (for row-level security)."""
    ctx = _context(session)
    if user_id is not None:
        ctx["user_id"] = str(user_id)
    if business_id is not None:
        ctx["business_id"] = str(business_id)
    if session.in_transaction():
        session.execute(_SET_CONTEXT, ctx)


def get_session() -> Iterator[Session]:
    """FastAPI dependency: one database session per request."""
    with SessionLocal() as session:
        yield session
