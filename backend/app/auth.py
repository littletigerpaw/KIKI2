"""Who is making the request, and may they work on this business?

Sign-in modes:
- dev:      send `Authorization: Bearer dev:<email>`. Local development and tests only;
            refused when APP_ENV=production (see config.py).
- firebase: send a Firebase ID token. Connected in a later milestone.
"""

from typing import Annotated
from uuid import UUID

from fastapi import Depends, Header, HTTPException, status
from pydantic import EmailStr, TypeAdapter, ValidationError
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.config import get_settings
from app.db import get_session, use_tenant
from app.models import Membership, User

_email = TypeAdapter(EmailStr)

ROLE_RANK = {"staff": 1, "admin": 2, "owner": 3}


def _unauthorized(detail: str) -> HTTPException:
    return HTTPException(status.HTTP_401_UNAUTHORIZED, detail, headers={"WWW-Authenticate": "Bearer"})


def get_current_user(
    session: Annotated[Session, Depends(get_session)],
    authorization: Annotated[str | None, Header()] = None,
) -> User:
    if not authorization or not authorization.startswith("Bearer "):
        raise _unauthorized("Sign in required")
    token = authorization.removeprefix("Bearer ").strip()

    settings = get_settings()
    if settings.auth_mode == "dev":
        if not token.startswith("dev:"):
            raise _unauthorized("Dev sign-in expects a token like dev:you@example.com")
        try:
            email = _email.validate_python(token.removeprefix("dev:")).lower()
        except ValidationError:
            raise _unauthorized("That is not a valid email address") from None
    else:
        raise HTTPException(status.HTTP_501_NOT_IMPLEMENTED, "Firebase sign-in is not connected yet")

    user = session.scalar(select(User).where(User.email == email))
    if user is None:
        user = User(email=email)
        session.add(user)
        session.commit()
    use_tenant(session, user_id=user.id)
    return user


CurrentUser = Annotated[User, Depends(get_current_user)]


def require_member(session: Session, user: User, business_id: UUID, minimum_role: str = "staff") -> Membership:
    """Switches the request to this business and checks the user belongs to it.

    Non-members get 404 (not 403), so nobody can discover which businesses exist.
    """
    use_tenant(session, business_id=business_id)
    membership = session.scalar(
        select(Membership).where(Membership.business_id == business_id, Membership.user_id == user.id)
    )
    if membership is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Business not found")
    if ROLE_RANK[membership.role] < ROLE_RANK[minimum_role]:
        raise HTTPException(status.HTTP_403_FORBIDDEN, f"This needs the {minimum_role} role")
    return membership
