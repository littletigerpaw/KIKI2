"""The signed-in user and the businesses they belong to."""

from typing import Annotated, Any

from fastapi import APIRouter, Depends
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.auth import CurrentUser
from app.catalog import INDUSTRIES, MODULES
from app.starters import INDUSTRY_STYLES, STARTER_NOTES, STYLES
from app import admins
from app.db import get_session
from app.models import Business, Domain, Membership
from app.schemas import MeOut, MeUpdate, MyBusiness

router = APIRouter(tags=["account"])


@router.get("/me", response_model=MeOut)
def me(user: CurrentUser, session: Annotated[Session, Depends(get_session)]) -> MeOut:
    # Row-level security lets a user see their own memberships and those businesses.
    rows = session.execute(
        select(Business, Membership.role)
        .join(Membership, Membership.business_id == Business.id)
        .where(Membership.user_id == user.id)
        .order_by(Business.name)
    ).all()
    primary = {
        d.business_id: d.hostname
        for d in session.scalars(
            select(Domain).where(Domain.business_id.in_([b.id for b, _ in rows]), Domain.is_primary)
        )
    }
    return MeOut(
        id=user.id,
        email=user.email,
        display_name=user.display_name,
        kiki_admin=(role := admins.role_of(session, user.email)) is not None,
        kiki_role=role,
        businesses=[
            MyBusiness.model_validate(
                {**{c: getattr(b, c) for c in ("id", "name", "slug", "industry", "plan", "status", "created_at")},
                 "role": role, "address": primary.get(b.id, "")}
            )
            for b, role in rows
        ],
    )


@router.patch("/me", response_model=MeOut)
def update_me(data: MeUpdate, user: CurrentUser, session: Annotated[Session, Depends(get_session)]) -> MeOut:
    """Changes the signed-in user's own details (their name, shown in the dashboard)."""
    user.display_name = data.display_name.strip()
    session.commit()
    return me(user, session)


@router.get("/catalog", tags=["platform"])
def catalog() -> dict[str, Any]:
    """The industries and modules KIKI offers (for sign-up forms and settings screens), each
    industry's styles (e.g. a yoga studio or a comedy club) and what its starter template gives it."""
    return {"industries": INDUSTRIES, "modules": MODULES, "fitness_styles": STYLES, "styles": INDUSTRY_STYLES, "starter_notes": STARTER_NOTES}
