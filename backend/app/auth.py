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
