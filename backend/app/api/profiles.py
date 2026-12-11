"""Customer profiles (pets, vehicles, children, students): the store side (a signed-in customer's own),
the team's side (settings, and anyone's), and choosing or adding one when booking. See app/profiles.py."""

import uuid
from datetime import UTC, datetime
from typing import Annotated, Literal

from fastapi import APIRouter, Depends, HTTPException, Query, status
from pydantic import BaseModel, ConfigDict, EmailStr, Field
from sqlalchemy import select
from sqlalchemy.orm import Session

from app import profiles
from app.auth import CurrentUser, CustomerEmail, require_member
from app.db import get_session
from app.hosts import business_for_host
from app.models import Business, Profile

router = APIRouter(tags=["profiles"])
SessionDep = Annotated[Session, Depends(get_session)]
HostQuery = Annotated[str, Query(max_length=253)]


class Field_(BaseModel):
    id: str
    label: str
    type: str
    options: list[str]


class Config(BaseModel):
    kind: str | None  # None = profiles are off
    required: bool
    label: str | None = None  # "Pet"
    plural: str | None = None  # "Pets"
    name_label: str | None = None
    fields: list[Field_] = []


def config(business: Business) -> Config:
    s = profiles.settings(business)
    if not s["kind"]:
        return Config(kind=None, required=False)
    spec = profiles.KINDS[s["kind"]]
    return Config(kind=s["kind"], required=s["required"], label=spec["label"], plural=spec["plural"], name_label=spec["name_label"],
                  fields=[Field_(id=i, label=lbl, type=t, options=o) for i, lbl, t, o in spec["fields"]])


class ProfileIn(BaseModel):
    name: str = Field(default="", max_length=120)
    details: dict = Field(default_factory=dict)


class ProfileOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    kind: str
    name: str
    details: dict
    summary: str = ""
    email: str


def out(p: Profile) -> ProfileOut:
    o = ProfileOut.model_validate(p)
    o.summary = profiles.summary(p.kind, p.name, p.details)
    return o


def create(session: Session, business: Business, email: str, data: ProfileIn) -> Profile:
    kind = profiles.settings(business)["kind"]
    if not kind:
        raise HTTPException(status.HTTP_409_CONFLICT, "This business doesn't keep profiles")
    name, details = profiles.clean(kind, data.name, data.details)
    p = Profile(business_id=business.id, email=email.lower(), kind=kind, name=name, details=details)
    session.add(p)
    session.flush()
    return p


def _update(p: Profile, data: ProfileIn) -> None:
    p.name, p.details = profiles.clean(p.kind, data.name, data.details)
    p.updated_at = datetime.now(UTC)


def owned(session: Session, business_id: uuid.UUID, profile_id: uuid.UUID, email: str | None) -> Profile:
    """A profile at this business (and this customer's, when `email` is given)."""
    p = session.scalar(select(Profile).where(Profile.id == profile_id, Profile.business_id == business_id, Profile.archived.is_(False)))
    if p is None or (email is not None and p.email != email.lower()):
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Not found")
    return p


# ---------- The store ----------

@router.get("/shop/profiles/config", response_model=Config)
def store_config(session: SessionDep, host: HostQuery) -> Config:
    business, _ = business_for_host(session, host)
    return config(business)


@router.get("/shop/profiles", response_model=list[ProfileOut])
def mine(session: SessionDep, host: HostQuery, email: CustomerEmail) -> list[ProfileOut]:
    business, _ = business_for_host(session, host)
    kind = profiles.settings(business)["kind"]
    rows = session.scalars(select(Profile).where(Profile.business_id == business.id, Profile.email == email.lower(), Profile.kind == kind,
                                                 Profile.archived.is_(False)).order_by(Profile.name)) if kind else []
    return [out(p) for p in rows]


@router.post("/shop/profiles", response_model=ProfileOut, status_code=status.HTTP_201_CREATED)
def add_mine(data: ProfileIn, session: SessionDep, host: HostQuery, email: CustomerEmail) -> ProfileOut:
    business, _ = business_for_host(session, host)
    p = create(session, business, email, data)
    session.commit()
    return out(p)


@router.put("/shop/profiles/{profile_id}", response_model=ProfileOut)
def edit_mine(profile_id: uuid.UUID, data: ProfileIn, session: SessionDep, host: HostQuery, email: CustomerEmail) -> ProfileOut:
    business, _ = business_for_host(session, host)
    p = owned(session, business.id, profile_id, email)
    _update(p, data)
    session.commit()
    return out(p)


@router.delete("/shop/profiles/{profile_id}", status_code=status.HTTP_204_NO_CONTENT)
def remove_mine(profile_id: uuid.UUID, session: SessionDep, host: HostQuery, email: CustomerEmail) -> None:
    business, _ = business_for_host(session, host)
    owned(session, business.id, profile_id, email).archived = True  # past bookings keep showing it
    session.commit()


# ---------- The team ----------

class SettingsIn(BaseModel):
    kind: Literal["pet", "vehicle", "child", "student"] | None
    required: bool = False


@router.get("/businesses/{business_id}/profiles/settings", response_model=Config)
def team_config(business_id: uuid.UUID, user: CurrentUser, session: SessionDep) -> Config:
    require_member(session, user, business_id)
    return config(session.get(Business, business_id))  # type: ignore[arg-type]


@router.put("/businesses/{business_id}/profiles/settings", response_model=Config)
def put_settings(business_id: uuid.UUID, data: SettingsIn, user: CurrentUser, session: SessionDep) -> Config:
    require_member(session, user, business_id, "admin")
    business = session.get(Business, business_id)
    profiles.save_settings(business, data.kind, data.required)  # type: ignore[arg-type]
    session.commit()
    return config(business)  # type: ignore[arg-type]


@router.get("/businesses/{business_id}/profiles", response_model=list[ProfileOut])
def team_list(business_id: uuid.UUID, user: CurrentUser, session: SessionDep, email: Annotated[str, Query(max_length=320)]) -> list[ProfileOut]:
    """A customer's profiles (customer book, new booking)."""
    require_member(session, user, business_id)
    rows = session.scalars(select(Profile).where(Profile.business_id == business_id, Profile.email == email.strip().lower(),
                                                 Profile.archived.is_(False)).order_by(Profile.name))
    return [out(p) for p in rows]


class TeamProfileIn(ProfileIn):
    email: EmailStr


@router.post("/businesses/{business_id}/profiles", response_model=ProfileOut, status_code=status.HTTP_201_CREATED)
def team_add(business_id: uuid.UUID, data: TeamProfileIn, user: CurrentUser, session: SessionDep) -> ProfileOut:
    require_member(session, user, business_id)
    p = create(session, session.get(Business, business_id), str(data.email), data)  # type: ignore[arg-type]
    session.commit()
    return out(p)


@router.put("/businesses/{business_id}/profiles/{profile_id}", response_model=ProfileOut)
def team_edit(business_id: uuid.UUID, profile_id: uuid.UUID, data: ProfileIn, user: CurrentUser, session: SessionDep) -> ProfileOut:
    require_member(session, user, business_id)
    p = owned(session, business_id, profile_id, None)
    _update(p, data)
    session.commit()
    return out(p)
