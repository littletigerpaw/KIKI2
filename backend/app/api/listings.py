"""Real estate, from the dashboard: listings and leads.

Agents (anyone on the team) add and edit listings and work leads; only owners and admins
delete listings. Leads are never deleted, so nothing a buyer sent is lost.
"""

import uuid
from datetime import datetime
from decimal import Decimal
from typing import Annotated, Literal

from fastapi import APIRouter, Depends, HTTPException, Query, status
from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.auth import CurrentUser, require_member
from app.db import get_session
from app.models import Inquiry, Membership, Property, User
from app.schemas import URL_PATTERN, Address

router = APIRouter(prefix="/businesses/{business_id}", tags=["listings"])
SessionDep = Annotated[Session, Depends(get_session)]

ListingType = Literal["sale", "rent"]
Status = Literal["draft", "active", "pending", "sold", "rented", "off_market"]
PropertyType = Literal["house", "condo", "apartment", "townhouse", "land", "commercial", "other"]
PUBLIC_STATUSES = ("active", "pending")
MAX_PRICE = 100_000_000_000  # $1 billion, in cents


class OpenHouse(BaseModel):
    starts_at: datetime
    ends_at: datetime

    @model_validator(mode="after")
    def _order(self) -> "OpenHouse":
        if self.starts_at.tzinfo is None or self.ends_at.tzinfo is None:
            raise ValueError("Open house times need a time zone")
        if self.ends_at <= self.starts_at:
            raise ValueError("An open house must end after it starts")
        return self


class PropertyIn(BaseModel):
    title: str = Field(min_length=1, max_length=160)
    listing_type: ListingType
    status: Status = "active"
    property_type: PropertyType
    price_cents: int = Field(ge=0, le=MAX_PRICE, description="Sale price, or rent per month")
    address: Address
    show_address: bool = True
    bedrooms: int | None = Field(default=None, ge=0, le=100)
    bathrooms: Decimal | None = Field(default=None, ge=0, le=100, decimal_places=1)
    area_sqft: int | None = Field(default=None, ge=0, le=10_000_000)
    lot_sqft: int | None = Field(default=None, ge=0, le=1_000_000_000)
    year_built: int | None = Field(default=None, ge=1600, le=2100)
    parking: int | None = Field(default=None, ge=0, le=1000)
    features: list[str] = Field(default=[], max_length=40)
    description: str = Field(default="", max_length=8000)
    images: list[Annotated[str, Field(max_length=2000, pattern=URL_PATTERN)]] = Field(default=[], max_length=40)
    tour_url: str | None = Field(default=None, max_length=2000, pattern=URL_PATTERN)
    open_houses: list[OpenHouse] = Field(default=[], max_length=20)
    agent_id: uuid.UUID | None = None

    @field_validator("features")
    @classmethod
    def _features(cls, v: list[str]) -> list[str]:
        cleaned = list(dict.fromkeys(f.strip() for f in v if f.strip()))
        if any(len(f) > 40 for f in cleaned):
            raise ValueError("Each feature can be up to 40 characters")
        return cleaned


class PropertyOut(PropertyIn):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    agent_name: str | None
    leads: int
    created_at: datetime
    updated_at: datetime


class InquiryOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    property_id: uuid.UUID | None
    property_title: str | None
    kind: str
    name: str
    email: str
    phone: str | None
    message: str
    preferred_times: str | None
    status: str
    agent_id: uuid.UUID | None
    agent_name: str | None = None
    notes: str | None
    created_at: datetime


class InquiryUpdate(BaseModel):
    status: Literal["new", "contacted", "showing", "closed"]
    agent_id: uuid.UUID | None = None
    notes: str | None = Field(default=None, max_length=2000)


# ---------- Helpers ----------

def _names(session: Session, ids: set[uuid.UUID | None]) -> dict[uuid.UUID, str]:
    real = {i for i in ids if i}
    return {u.id: u.display_name or u.email for u in session.scalars(select(User).where(User.id.in_(real)))} if real else {}


def properties_out(session: Session, business_id: uuid.UUID, found: list[Property]) -> list[PropertyOut]:
    names = _names(session, {p.agent_id for p in found})
    counts: dict[uuid.UUID, int] = {}
    if found:
        for pid in session.scalars(select(Inquiry.property_id).where(Inquiry.business_id == business_id, Inquiry.property_id.in_([p.id for p in found]))):
            counts[pid] = counts.get(pid, 0) + 1
    return [
        PropertyOut.model_validate(
            {
                **{f: getattr(p, f) for f in PropertyIn.model_fields},
                "id": p.id, "created_at": p.created_at, "updated_at": p.updated_at,
                "agent_name": names.get(p.agent_id) if p.agent_id else None, "leads": counts.get(p.id, 0),
            }
        )
        for p in found
    ]


def _check_agent(session: Session, business_id: uuid.UUID, agent_id: uuid.UUID | None) -> None:
    if agent_id and session.scalar(select(Membership).where(Membership.business_id == business_id, Membership.user_id == agent_id)) is None:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, "The agent must be on this team")


def _apply(p: Property, data: PropertyIn) -> None:
    for key, value in data.model_dump(mode="json").items():
        if key not in ("bathrooms", "agent_id"):
            setattr(p, key, value)
    p.bathrooms, p.agent_id = data.bathrooms, data.agent_id
    p.city = data.address.city.strip()


def _property(session: Session, business_id: uuid.UUID, property_id: uuid.UUID) -> Property:
    p = session.scalar(select(Property).where(Property.id == property_id, Property.business_id == business_id))
    if p is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Listing not found")
    return p


# ---------- Listings ----------

@router.get("/properties", response_model=list[PropertyOut])
def list_properties(business_id: uuid.UUID, user: CurrentUser, session: SessionDep) -> list[PropertyOut]:
    require_member(session, user, business_id)
    found = list(session.scalars(select(Property).where(Property.business_id == business_id).order_by(Property.updated_at.desc())))
    return properties_out(session, business_id, found)


@router.get("/properties/{property_id}", response_model=PropertyOut)
def get_property(business_id: uuid.UUID, property_id: uuid.UUID, user: CurrentUser, session: SessionDep) -> PropertyOut:
    require_member(session, user, business_id)
    return properties_out(session, business_id, [_property(session, business_id, property_id)])[0]


@router.post("/properties", status_code=status.HTTP_201_CREATED, response_model=PropertyOut)
def add_property(business_id: uuid.UUID, data: PropertyIn, user: CurrentUser, session: SessionDep) -> PropertyOut:
    """Any agent can list a property; it's theirs unless another agent is chosen."""
    require_member(session, user, business_id)
    data.agent_id = data.agent_id or user.id
    _check_agent(session, business_id, data.agent_id)
    p = Property(business_id=business_id)
    _apply(p, data)
    session.add(p)
    session.commit()
    return properties_out(session, business_id, [p])[0]


@router.put("/properties/{property_id}", response_model=PropertyOut)
def edit_property(business_id: uuid.UUID, property_id: uuid.UUID, data: PropertyIn, user: CurrentUser, session: SessionDep) -> PropertyOut:
    require_member(session, user, business_id)
    _check_agent(session, business_id, data.agent_id)
    p = _property(session, business_id, property_id)
    _apply(p, data)
    session.commit()
    return properties_out(session, business_id, [p])[0]


@router.delete("/properties/{property_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_property(business_id: uuid.UUID, property_id: uuid.UUID, user: CurrentUser, session: SessionDep) -> None:
    """Owners and admins only. Its leads stay, with the listing's title."""
    require_member(session, user, business_id, minimum_role="admin")
    session.delete(_property(session, business_id, property_id))
    session.commit()


# ---------- Leads ----------

def inquiries_out(session: Session, found: list[Inquiry]) -> list[InquiryOut]:
    names = _names(session, {i.agent_id for i in found})
    out = []
    for i in found:
        item = InquiryOut.model_validate(i)
        item.agent_name = names.get(i.agent_id) if i.agent_id else None
        out.append(item)
    return out


@router.get("/inquiries", response_model=list[InquiryOut])
def leads(
    business_id: uuid.UUID,
    user: CurrentUser,
    session: SessionDep,
    show: Annotated[Literal["open", "all"], Query()] = "open",
) -> list[InquiryOut]:
    require_member(session, user, business_id)
    query = select(Inquiry).where(Inquiry.business_id == business_id)
    if show == "open":
        query = query.where(Inquiry.status != "closed")
    return inquiries_out(session, list(session.scalars(query.order_by(Inquiry.created_at.desc()).limit(500))))


@router.patch("/inquiries/{inquiry_id}", response_model=InquiryOut)
def work_lead(business_id: uuid.UUID, inquiry_id: uuid.UUID, data: InquiryUpdate, user: CurrentUser, session: SessionDep) -> InquiryOut:
    require_member(session, user, business_id)
    _check_agent(session, business_id, data.agent_id)
    lead = session.scalar(select(Inquiry).where(Inquiry.id == inquiry_id, Inquiry.business_id == business_id))
    if lead is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Lead not found")
    lead.status, lead.agent_id, lead.notes = data.status, data.agent_id, data.notes
    session.commit()
    return inquiries_out(session, [lead])[0]
