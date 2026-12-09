"""The business's store profile (Store settings › Store profile)."""

import uuid
from typing import Annotated

from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from app import profile
from app.auth import CurrentUser, require_member
from app.db import get_session
from app.models import Business

router = APIRouter(prefix="/businesses/{business_id}/profile", tags=["store profile"])
SessionDep = Annotated[Session, Depends(get_session)]


@router.get("", response_model=profile.Profile)
def get_profile(business_id: uuid.UUID, user: CurrentUser, session: SessionDep) -> profile.Profile:
    require_member(session, user, business_id)
    business = session.get(Business, business_id)
    assert business is not None
    return profile.of(business)


@router.put("", response_model=profile.Profile)
def save_profile(business_id: uuid.UUID, data: profile.Profile, user: CurrentUser, session: SessionDep) -> profile.Profile:
    """Logo, description, contact details, address and social links. Owners and admins."""
    require_member(session, user, business_id, minimum_role="admin")
    business = session.get(Business, business_id)
    assert business is not None
    business.profile = data.model_dump(mode="json")
    session.commit()
    return profile.of(business)
