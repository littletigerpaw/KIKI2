"""Real estate on the store: search listings, see a property, ask about it, save homes.

Hidden addresses never leave the server (only the city and region), and agents are shown by
their public profile, never their email.
"""

import uuid
from decimal import Decimal
from typing import Annotated, Literal

from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException, Query, status
from pydantic import BaseModel, EmailStr, Field
from sqlalchemy import select
from sqlalchemy.orm import Session

from app import emails
from app.api.listings import PUBLIC_STATUSES, OpenHouse, inquiries_out
from app.auth import CustomerEmail, MaybeCustomerEmail
from app.db import get_session
from app.hosts import business_for_host, require_module
from app.models import Business, Customer, Inquiry, Property, SavedProperty, User
from app.staff import cards

router = APIRouter(prefix="/shop", tags=["listings (store)"])
SessionDep = Annotated[Session, Depends(get_session)]
HostQuery = Annotated[str, Query(max_length=253, description="The agency's address the visitor is on")]


class PublicAgent(BaseModel):
    id: uuid.UUID
    name: str
    title: str | None
    photo_url: str | None


class PublicProperty(BaseModel):
    id: uuid.UUID
    title: str
    listing_type: str
    status: str
    property_type: str
    price_cents: int
    address: dict  # line1/postal code only when the agency shows the address
    bedrooms: int | None
    bathrooms: Decimal | None
    area_sqft: int | None
    lot_sqft: int | None
    year_built: int | None
    parking: int | None
    features: list[str]
    description: str
    images: list[str]
    tour_url: str | None
    open_houses: list[OpenHouse]
    agent: PublicAgent | None


class InquiryIn(BaseModel):
    property_id: uuid.UUID | None = None  # None = a general question
    kind: Literal["question", "showing"] = "question"
    name: str = Field(min_length=1, max_length=120)
    email: EmailStr
    phone: str | None = Field(default=None, max_length=40, pattern=r"^[0-9+()\-. ]{5,40}$")
    message: str = Field(default="", max_length=2000)
    preferred_times: str | None = Field(default=None, max_length=300)


def _agency(session: Session, host: str) -> Business:
    business, _ = business_for_host(session, host)
    require_module(session, business, "listings")
    return business


def _customer(session: Session, business: Business, email: str | None) -> Customer | None:
    if email is None:
        return None
    return session.scalar(select(Customer).where(Customer.business_id == business.id, Customer.email == email))


def public(session: Session, business: Business, found: list[Property]) -> list[PublicProperty]:
    agents = cards(session, business.id, list({p.agent_id for p in found if p.agent_id}))
    out = []
    for p in found:
        address = p.address if p.show_address else {k: p.address.get(k) for k in ("city", "region", "country")}
        agent = agents.get(p.agent_id) if p.agent_id else None
        out.append(
            PublicProperty(
                **{f: getattr(p, f) for f in PublicProperty.model_fields if f not in ("address", "agent")},
                address=address,
                agent=PublicAgent(**vars(agent)) if agent else None,
            )
        )
    return out


@router.get("/listings", response_model=list[PublicProperty])
def search(
    session: SessionDep,
    host: HostQuery,
    listing_type: Annotated[Literal["sale", "rent"] | None, Query(alias="type")] = None,
    min_price: Annotated[int | None, Query(ge=0, description="Cents")] = None,
    max_price: Annotated[int | None, Query(ge=0, description="Cents")] = None,
    beds: Annotated[int | None, Query(ge=0, le=20, description="At least")] = None,
    baths: Annotated[float | None, Query(ge=0, le=20, description="At least")] = None,
    property_type: Annotated[str | None, Query(alias="kind", max_length=20)] = None,
    city: Annotated[str | None, Query(max_length=100)] = None,
    sort: Annotated[Literal["newest", "price_low", "price_high"], Query()] = "newest",
) -> list[PublicProperty]:
    business = _agency(session, host)
    query = select(Property).where(Property.business_id == business.id, Property.status.in_(PUBLIC_STATUSES))
    if listing_type:
        query = query.where(Property.listing_type == listing_type)
    if min_price is not None:
        query = query.where(Property.price_cents >= min_price)
    if max_price is not None:
        query = query.where(Property.price_cents <= max_price)
    if beds is not None:
        query = query.where(Property.bedrooms >= beds)
    if baths is not None:
        query = query.where(Property.bathrooms >= baths)
    if property_type:
        query = query.where(Property.property_type == property_type)
    if city:
        query = query.where(Property.city.ilike(city.strip()))
    order = {"newest": Property.created_at.desc(), "price_low": Property.price_cents.asc(), "price_high": Property.price_cents.desc()}[sort]
    return public(session, business, list(session.scalars(query.order_by(order).limit(200))))


@router.get("/listings/cities", response_model=list[str])
def cities(session: SessionDep, host: HostQuery) -> list[str]:
    """Cities with listings, for the search filter."""
    business = _agency(session, host)
    return sorted(set(session.scalars(select(Property.city).where(Property.business_id == business.id, Property.status.in_(PUBLIC_STATUSES)))))


@router.get("/listings/{property_id}", response_model=PublicProperty)
def listing(property_id: uuid.UUID, session: SessionDep, host: HostQuery) -> PublicProperty:
    business = _agency(session, host)
    found = session.scalar(
        select(Property).where(Property.id == property_id, Property.business_id == business.id, Property.status.in_(PUBLIC_STATUSES))
    )
    if found is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "This listing isn't available")
    return public(session, business, [found])[0]


class InquirySent(BaseModel):
    id: uuid.UUID
    kind: str
    property_title: str | None


@router.post("/inquiries", status_code=status.HTTP_201_CREATED, response_model=InquirySent)
def ask(data: InquiryIn, session: SessionDep, host: HostQuery, background: BackgroundTasks, email: MaybeCustomerEmail = None) -> InquirySent:
    """A question or showing request. The listing's agent and the owners hear about it."""
    business = _agency(session, host)
    found = None
    if data.property_id:
        found = session.scalar(
            select(Property).where(Property.id == data.property_id, Property.business_id == business.id, Property.status.in_(PUBLIC_STATUSES))
        )
        if found is None:
            raise HTTPException(status.HTTP_404_NOT_FOUND, "This listing isn't available")
    customer = _customer(session, business, email)
    lead = Inquiry(
        business_id=business.id,
        property_id=found.id if found else None,
        property_title=found.title if found else None,
        customer_id=customer.id if customer else None,
        kind=data.kind,
        name=data.name.strip(),
        email=str(data.email).lower(),
        phone=data.phone,
        message=data.message.strip(),
        preferred_times=(data.preferred_times or "").strip() or None,
        status="new",
        agent_id=found.agent_id if found else None,
    )
    session.add(lead)
    session.commit()
    out = inquiries_out(session, [lead])[0]
    url = emails.store_url(session, business)
    background.add_task(emails.deliver, emails.inquiry_received(business.name, url, out))
    team = set(emails.team_emails(session, business.id))
    if found and found.agent_id:
        agent = session.get(User, found.agent_id)
        if agent:
            team.add(agent.email)
    if team:
        background.add_task(emails.deliver, emails.new_lead_alert(business.name, out, sorted(team)))
    return InquirySent(id=lead.id, kind=lead.kind, property_title=lead.property_title)


class MyInquiry(BaseModel):
    id: uuid.UUID
    property_id: uuid.UUID | None
    property_title: str | None
    kind: str
    message: str
    status: str
    created_at: str


@router.get("/inquiries", response_model=list[MyInquiry])
def my_inquiries(email: CustomerEmail, session: SessionDep, host: HostQuery) -> list[MyInquiry]:
    business = _agency(session, host)
    customer = _customer(session, business, email)
    if customer is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "There's no account for this email here yet")
    found = session.scalars(select(Inquiry).where(Inquiry.business_id == business.id, Inquiry.customer_id == customer.id).order_by(Inquiry.created_at.desc()))
    # Customers see where their request stands, never the team's private notes.
    return [
        MyInquiry(id=i.id, property_id=i.property_id, property_title=i.property_title, kind=i.kind, message=i.message,
                  status=i.status, created_at=i.created_at.isoformat())
        for i in found
    ]


@router.get("/saved", response_model=list[PublicProperty])
def saved(email: CustomerEmail, session: SessionDep, host: HostQuery) -> list[PublicProperty]:
    business = _agency(session, host)
    customer = _customer(session, business, email)
    if customer is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "There's no account for this email here yet")
    found = list(
        session.scalars(
            select(Property)
            .join(SavedProperty, SavedProperty.property_id == Property.id)
            .where(SavedProperty.business_id == business.id, SavedProperty.customer_id == customer.id, Property.status.in_(PUBLIC_STATUSES))
            .order_by(SavedProperty.created_at.desc())
        )
    )
    return public(session, business, found)


@router.put("/saved/{property_id}", status_code=status.HTTP_204_NO_CONTENT)
def save_home(property_id: uuid.UUID, email: CustomerEmail, session: SessionDep, host: HostQuery) -> None:
    business = _agency(session, host)
    customer = _customer(session, business, email)
    if customer is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Create an account to save homes")
    if session.scalar(select(Property.id).where(Property.id == property_id, Property.business_id == business.id, Property.status.in_(PUBLIC_STATUSES))) is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "This listing isn't available")
    if session.get(SavedProperty, (business.id, customer.id, property_id)) is None:
        session.add(SavedProperty(business_id=business.id, customer_id=customer.id, property_id=property_id))
        session.commit()


@router.delete("/saved/{property_id}", status_code=status.HTTP_204_NO_CONTENT)
def unsave_home(property_id: uuid.UUID, email: CustomerEmail, session: SessionDep, host: HostQuery) -> None:
    business = _agency(session, host)
    customer = _customer(session, business, email)
    row = session.get(SavedProperty, (business.id, customer.id, property_id)) if customer else None
    if row is not None:
        session.delete(row)
        session.commit()
