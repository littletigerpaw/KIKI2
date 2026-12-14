"""Who is making the request, and may they work on this business?

Two kinds of people sign in, and their tokens are never interchangeable:
- Team members (owners, admins, staff) use the KIKI dashboard.
- Customers have an account at one store (see app/api/shop.py).

Sign-in modes:
- dev:      team members send `Authorization: Bearer dev:<email>`,
            customers send `Authorization: Bearer dev-customer:<email>`.
            Local development and tests only; refused when APP_ENV=production (see config.py).
- firebase: send a Firebase ID token. Connected in a later milestone.
"""

from contextvars import ContextVar
from datetime import UTC, datetime
from typing import Annotated
from uuid import UUID

from fastapi import Depends, Header, HTTPException, status
from pydantic import EmailStr, TypeAdapter, ValidationError
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.config import get_settings
from app.db import get_session, use_tenant
from app.models import Membership, SupportGrant, User

_email = TypeAdapter(EmailStr)

ROLE_RANK = {"bookkeeper": 0, "staff": 1, "admin": 2, "owner": 3}  # bookkeepers only reach the books (require_books)
BOOKS_ROLES = ("owner", "admin", "bookkeeper")

# The HTTP method of the request being handled (set in app/main.py). Support views may only read.
REQUEST_METHOD: ContextVar[str] = ContextVar("request_method", default="")
READ_ONLY = "KIKI support view is read-only: you can look, but not change anything."


def _unauthorized(detail: str) -> HTTPException:
    return HTTPException(status.HTTP_401_UNAUTHORIZED, detail, headers={"WWW-Authenticate": "Bearer"})


def _dev_email(authorization: str | None, prefix: str) -> str:
    """Reads the email from a dev token like `<prefix><email>`."""
    if not authorization or not authorization.startswith("Bearer "):
        raise _unauthorized("Sign in required")
    token = authorization.removeprefix("Bearer ").strip()
    if get_settings().auth_mode != "dev":
        raise HTTPException(status.HTTP_501_NOT_IMPLEMENTED, "Firebase sign-in is not connected yet")
    if not token.startswith(prefix):
        raise _unauthorized(f"Dev sign-in expects a token like {prefix}you@example.com")
    try:
        return _email.validate_python(token.removeprefix(prefix)).lower()
    except ValidationError:
        raise _unauthorized("That is not a valid email address") from None


def customer_email(authorization: Annotated[str | None, Header()] = None) -> str:
    """The signed-in customer's email. Team tokens are refused here, and customer tokens
    are refused everywhere else, so a customer can never open the dashboard."""
    return _dev_email(authorization, "dev-customer:")


CustomerEmail = Annotated[str, Depends(customer_email)]


def optional_customer_email(authorization: Annotated[str | None, Header()] = None) -> str | None:
    """Like customer_email, but guests (no sign-in at all) are allowed."""
    return None if authorization is None else customer_email(authorization)


MaybeCustomerEmail = Annotated[str | None, Depends(optional_customer_email)]


def get_current_user(
    session: Annotated[Session, Depends(get_session)],
    authorization: Annotated[str | None, Header()] = None,
) -> User:
    email = _dev_email(authorization, "dev:")
    user = session.scalar(select(User).where(User.email == email))
    if user is None:
        user = User(email=email)
        session.add(user)
        session.commit()
    use_tenant(session, user_id=user.id)
    return user


CurrentUser = Annotated[User, Depends(get_current_user)]


def require_books(session: Session, user: User, business_id: UUID) -> Membership:
    """For the books (sales records, tax, monthly archives): owners, admins and the business's bookkeepers."""
    m = require_member(session, user, business_id, minimum_role="bookkeeper")
    if m.role not in BOOKS_ROLES:
        raise HTTPException(status.HTTP_403_FORBIDDEN, "This needs the owner, an admin or the bookkeeper")
    return m


def require_member(session: Session, user: User, business_id: UUID, minimum_role: str = "staff") -> Membership:
    """Switches the request to this business and checks the user belongs to it.

    Non-members get 404 (not 403), so nobody can discover which businesses exist.
    """
    use_tenant(session, business_id=business_id)
    membership = session.scalar(
        select(Membership).where(Membership.business_id == business_id, Membership.user_id == user.id)
    )
    if membership is None:
        membership = _support_view(session, user, business_id)
    if membership is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Business not found")
    if ROLE_RANK[membership.role] < ROLE_RANK[minimum_role]:
        raise HTTPException(status.HTTP_403_FORBIDDEN, f"This needs the {minimum_role} role")
    return membership


def _support_view(session: Session, user: User, business_id: UUID) -> Membership | None:
    """A KIKI admin with an open support grant sees the dashboard as the owner does, read-only.
    The membership returned isn't saved; `support_until` marks it."""
    from app import admins  # here: admins imports nothing from auth, but keep auth's imports light

    role = admins.role_of(session, user.email)
    if role is None or not admins.can(role, "support"):
        return None
    now = datetime.now(UTC)
    grant = session.scalar(select(SupportGrant).where(
        SupportGrant.business_id == business_id, SupportGrant.user_id == user.id,
        SupportGrant.ended_at.is_(None), SupportGrant.expires_at > now).order_by(SupportGrant.expires_at.desc()).limit(1))
    if grant is None:
        return None
    if REQUEST_METHOD.get() not in ("GET", "HEAD"):
        raise HTTPException(status.HTTP_403_FORBIDDEN, READ_ONLY)
    view = Membership(business_id=business_id, user_id=user.id, role="owner", workspace="both")
    view.support_until = grant.expires_at  # type: ignore[attr-defined]
    return view
