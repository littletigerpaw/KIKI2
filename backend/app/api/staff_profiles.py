"""Team profiles from the dashboard. Owners and admins edit anyone's; staff edit their own."""

import uuid
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel, Field, field_validator
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.auth import ROLE_RANK, CurrentUser, require_member
from app.db import get_session
from app.models import Membership, Service, StaffProfile, User
from app.schemas import URL_PATTERN

router = APIRouter(prefix="/businesses/{business_id}/staff-profiles", tags=["bookings"])
SessionDep = Annotated[Session, Depends(get_session)]


class ProfileIn(BaseModel):
    public_name: str | None = Field(default=None, max_length=60)
    title: str | None = Field(default=None, max_length=80)
    bio: str = Field(default="", max_length=1500)
    photo_url: str | None = Field(default=None, max_length=2000, pattern=URL_PATTERN)
    specialties: list[str] = Field(default=[], max_length=12)
    visible: bool = True
    position: int = Field(default=0, ge=0, le=1000)

    @field_validator("specialties")
    @classmethod
    def _clean(cls, v: list[str]) -> list[str]:
        cleaned = list(dict.fromkeys(s.strip() for s in v if s.strip()))
        if any(len(s) > 40 for s in cleaned):
            raise ValueError("Each specialty can be up to 40 characters")
        return cleaned

    @field_validator("public_name", "title")
    @classmethod
    def _blank(cls, v: str | None) -> str | None:
        return v.strip() or None if v else None


class ProfileOut(ProfileIn):
    user_id: uuid.UUID
    email: str
    display_name: str | None
    role: str
    has_profile: bool  # shown on the store's team page
    services: list[str]  # appointment services they're booked for


def _out(session: Session, business_id: uuid.UUID, rows: list[tuple[Membership, User]]) -> list[ProfileOut]:
    ids = [m.user_id for m, _ in rows]
    profiles = {
        p.user_id: p
        for p in session.scalars(select(StaffProfile).where(StaffProfile.business_id == business_id, StaffProfile.user_id.in_(ids)))
    }
    services = list(session.scalars(select(Service).where(Service.business_id == business_id, Service.capacity == 1)))
    out = []
    for membership, user in rows:
        p = profiles.get(user.id)
        fields = ProfileIn.model_validate(p, from_attributes=True).model_dump() if p else ProfileIn(visible=True).model_dump()
        out.append(
            ProfileOut(
                **fields,
                user_id=user.id,
                email=user.email,
                display_name=user.display_name,
                role=membership.role,
                has_profile=p is not None,
                services=[s.name for s in services if s.staff_ids and user.id in s.staff_ids],
            )
        )
    out.sort(key=lambda o: (not o.has_profile, o.position, (o.display_name or o.email).lower()))
    return out


@router.get("", response_model=list[ProfileOut])
def list_profiles(business_id: uuid.UUID, user: CurrentUser, session: SessionDep) -> list[ProfileOut]:
    require_member(session, user, business_id)
    rows = [
        (m, u)
        for m, u in session.execute(
            select(Membership, User).join(User, User.id == Membership.user_id).where(Membership.business_id == business_id)
        )
    ]
    return _out(session, business_id, rows)


@router.put("/{user_id}", response_model=ProfileOut)
def save_profile(business_id: uuid.UUID, user_id: uuid.UUID, data: ProfileIn, user: CurrentUser, session: SessionDep) -> ProfileOut:
    me = require_member(session, user, business_id)
    if user_id != user.id and ROLE_RANK[me.role] < ROLE_RANK["admin"]:
        raise HTTPException(status.HTTP_403_FORBIDDEN, "You can only edit your own profile")
    row = session.execute(
        select(Membership, User).join(User, User.id == Membership.user_id).where(Membership.business_id == business_id, Membership.user_id == user_id)
    ).first()
    if row is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "That person isn't on this team")
    profile = session.get(StaffProfile, (business_id, user_id)) or StaffProfile(business_id=business_id, user_id=user_id)
    for key, value in data.model_dump().items():
        setattr(profile, key, value)
    session.add(profile)
    session.commit()
    membership, person = row
    return _out(session, business_id, [(membership, person)])[0]


@router.delete("/{user_id}", status_code=status.HTTP_204_NO_CONTENT)
def remove_profile(business_id: uuid.UUID, user_id: uuid.UUID, user: CurrentUser, session: SessionDep) -> None:
    """Takes someone off the store's team page (they can still be booked unless hidden first)."""
    me = require_member(session, user, business_id)
    if user_id != user.id and ROLE_RANK[me.role] < ROLE_RANK["admin"]:
        raise HTTPException(status.HTTP_403_FORBIDDEN, "You can only edit your own profile")
    profile = session.get(StaffProfile, (business_id, user_id))
    if profile is not None:
        session.delete(profile)
        session.commit()
