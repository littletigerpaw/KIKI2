"""Travel agency tools from the dashboard: the agency profile (IATA, CLIA, Seller of Travel,
affiliate ids), partner tours resold from other operators, and the commission log.

Owners and admins change these; everyone on the team can see them and log partner bookings.
"""

import uuid
from datetime import date, datetime
from decimal import Decimal
from typing import Annotated, Literal

from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel, ConfigDict, Field, field_validator
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.auth import CurrentUser, require_member
from app.db import get_session
from app.models import Business, PartnerBooking, PartnerClick, PartnerTour
from app.partners import check_link, tracked_link
from app.schemas import URL_PATTERN

router = APIRouter(prefix="/businesses/{business_id}", tags=["travel agency"])
SessionDep = Annotated[Session, Depends(get_session)]
Provider = Literal["fareharbor", "viator", "other"]


class SellerOfTravel(BaseModel):
    state: str = Field(pattern=r"^[A-Z]{2}$", description="e.g. CA, FL, HI, WA")
    number: str = Field(min_length=2, max_length=40, pattern=r"^[A-Za-z0-9#\-\. ]+$")


class TravelProfile(BaseModel):
    iata_number: str | None = Field(default=None, pattern=r"^[0-9 \-]{7,12}$")
    iatan_number: str | None = Field(default=None, pattern=r"^[0-9 \-]{7,12}$")
    clia_number: str | None = Field(default=None, pattern=r"^[0-9A-Za-z \-]{3,20}$")
    seller_of_travel: list[SellerOfTravel] = Field(default=[], max_length=10)
    fareharbor_asn: str | None = Field(default=None, pattern=r"^[a-z0-9\-_]{2,60}$", description="FareHarbor affiliate short name")
    viator_pid: str | None = Field(default=None, pattern=r"^P\d{6,10}$", description="Viator partner id, e.g. P00012345")
    viator_mcid: str | None = Field(default=None, pattern=r"^\d{3,10}$", description="Viator campaign id (optional)")
    show_on_site: bool = True

    @field_validator("iata_number", "iatan_number", "clia_number", "fareharbor_asn", "viator_pid", "viator_mcid", mode="before")
    @classmethod
    def _blank(cls, v: object) -> object:
        return (v.strip() or None) if isinstance(v, str) else v


class PartnerTourIn(BaseModel):
    provider: Provider
    operator_name: str = Field(min_length=1, max_length=120)
    name: str = Field(min_length=1, max_length=160)
    summary: str = Field(default="", max_length=300)
    location: str | None = Field(default=None, max_length=120)
    image_url: str | None = Field(default=None, max_length=2000, pattern=URL_PATTERN)
    price_from_cents: int | None = Field(default=None, ge=0, le=100_000_000)
    duration_minutes: int | None = Field(default=None, ge=15, le=60 * 24 * 60)
    booking_url: str = Field(max_length=2000)
    commission_percent: Decimal | None = Field(default=None, ge=0, le=100, decimal_places=2)
    active: bool = True
    position: int = Field(default=0, ge=0, le=1000)


class PartnerTourOut(PartnerTourIn):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    tracked_url: str  # what customers are sent to
    clicks: int
    bookings: int
    commission_cents: int


class PartnerBookingIn(BaseModel):
    partner_tour_id: uuid.UUID | None = None
    tour_name: str | None = Field(default=None, max_length=160, description="Needed when no partner tour is picked")
    operator_name: str | None = Field(default=None, max_length=120)
    reference: str | None = Field(default=None, max_length=100)
    customer_name: str | None = Field(default=None, max_length=120)
    travel_date: date | None = None
    travelers: int | None = Field(default=None, ge=1, le=1000)
    gross_cents: int = Field(ge=0, le=100_000_000)
    commission_cents: int | None = Field(default=None, ge=0, le=100_000_000, description="Empty = worked out from the tour's commission %")
    status: Literal["pending", "paid", "cancelled"] = "pending"
    notes: str | None = Field(default=None, max_length=1000)


class PartnerBookingOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    partner_tour_id: uuid.UUID | None
    tour_name: str
    operator_name: str
    provider: str
    reference: str | None
    customer_name: str | None
    travel_date: date | None
    travelers: int | None
    gross_cents: int
    commission_cents: int
    status: str
    notes: str | None
    created_at: datetime


class CommissionSummary(BaseModel):
    bookings: list[PartnerBookingOut]
    pending_cents: int
    paid_cents: int


def _business(session: Session, business_id: uuid.UUID) -> Business:
    business = session.get(Business, business_id)
    if business is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Business not found")
    return business


def _partner(session: Session, business_id: uuid.UUID, partner_id: uuid.UUID) -> PartnerTour:
    found = session.scalar(select(PartnerTour).where(PartnerTour.id == partner_id, PartnerTour.business_id == business_id))
    if found is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Partner tour not found")
    return found


def _partners_out(session: Session, business: Business, found: list[PartnerTour]) -> list[PartnerTourOut]:
    ids = [p.id for p in found]
    clicks = dict(
        session.execute(select(PartnerClick.partner_tour_id, func.sum(PartnerClick.clicks)).where(PartnerClick.partner_tour_id.in_(ids)).group_by(PartnerClick.partner_tour_id)).all()
    ) if ids else {}
    booked = {
        pid: (n, c)
        for pid, n, c in session.execute(
            select(PartnerBooking.partner_tour_id, func.count(), func.sum(PartnerBooking.commission_cents))
            .where(PartnerBooking.partner_tour_id.in_(ids), PartnerBooking.status != "cancelled")
            .group_by(PartnerBooking.partner_tour_id)
        )
    } if ids else {}
    return [
        PartnerTourOut.model_validate(
            {**{f: getattr(p, f) for f in PartnerTourIn.model_fields}, "id": p.id,
             "tracked_url": tracked_link(p.provider, p.booking_url, business.travel_profile),
             "clicks": int(clicks.get(p.id, 0)), "bookings": booked.get(p.id, (0, 0))[0], "commission_cents": int(booked.get(p.id, (0, 0))[1] or 0)}
        )
        for p in found
    ]


# ---------- Agency profile ----------

@router.get("/travel-profile", response_model=TravelProfile)
def get_profile(business_id: uuid.UUID, user: CurrentUser, session: SessionDep) -> TravelProfile:
    require_member(session, user, business_id)
    return TravelProfile.model_validate(_business(session, business_id).travel_profile)


@router.put("/travel-profile", response_model=TravelProfile)
def save_profile(business_id: uuid.UUID, data: TravelProfile, user: CurrentUser, session: SessionDep) -> TravelProfile:
    require_member(session, user, business_id, minimum_role="admin")
    business = _business(session, business_id)
    business.travel_profile = data.model_dump()
    session.commit()
    return data


# ---------- Partner tours ----------

@router.get("/partner-tours", response_model=list[PartnerTourOut])
def list_partners(business_id: uuid.UUID, user: CurrentUser, session: SessionDep) -> list[PartnerTourOut]:
    require_member(session, user, business_id)
    business = _business(session, business_id)
    found = list(session.scalars(select(PartnerTour).where(PartnerTour.business_id == business_id).order_by(PartnerTour.position, PartnerTour.created_at)))
    return _partners_out(session, business, found)


def _save_partner(session: Session, business: Business, partner: PartnerTour, data: PartnerTourIn) -> PartnerTourOut:
    if problem := check_link(data.provider, data.booking_url):
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, problem)
    for key, value in data.model_dump().items():
        setattr(partner, key, value.strip() if isinstance(value, str) else value)
    session.add(partner)
    session.commit()
    return _partners_out(session, business, [partner])[0]


@router.post("/partner-tours", status_code=status.HTTP_201_CREATED, response_model=PartnerTourOut)
def add_partner(business_id: uuid.UUID, data: PartnerTourIn, user: CurrentUser, session: SessionDep) -> PartnerTourOut:
    require_member(session, user, business_id, minimum_role="admin")
    return _save_partner(session, _business(session, business_id), PartnerTour(business_id=business_id), data)


@router.put("/partner-tours/{partner_id}", response_model=PartnerTourOut)
def edit_partner(business_id: uuid.UUID, partner_id: uuid.UUID, data: PartnerTourIn, user: CurrentUser, session: SessionDep) -> PartnerTourOut:
    require_member(session, user, business_id, minimum_role="admin")
    return _save_partner(session, _business(session, business_id), _partner(session, business_id, partner_id), data)


@router.delete("/partner-tours/{partner_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_partner(business_id: uuid.UUID, partner_id: uuid.UUID, user: CurrentUser, session: SessionDep) -> None:
    """Its logged bookings stay in the commission log."""
    require_member(session, user, business_id, minimum_role="admin")
    session.delete(_partner(session, business_id, partner_id))
    session.commit()


# ---------- Commission log ----------

@router.get("/partner-bookings", response_model=CommissionSummary)
def commissions(business_id: uuid.UUID, user: CurrentUser, session: SessionDep) -> CommissionSummary:
    require_member(session, user, business_id)
    found = list(session.scalars(select(PartnerBooking).where(PartnerBooking.business_id == business_id).order_by(PartnerBooking.created_at.desc()).limit(1000)))
    return CommissionSummary(
        bookings=[PartnerBookingOut.model_validate(b) for b in found],
        pending_cents=sum(b.commission_cents for b in found if b.status == "pending"),
        paid_cents=sum(b.commission_cents for b in found if b.status == "paid"),
    )


def _apply_booking(session: Session, business_id: uuid.UUID, row: PartnerBooking, data: PartnerBookingIn) -> None:
    partner = _partner(session, business_id, data.partner_tour_id) if data.partner_tour_id else None
    if partner is None and not (data.tour_name and data.operator_name):
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, "Pick a partner tour, or enter the tour and operator")
    commission = data.commission_cents
    if commission is None:
        if partner is None or partner.commission_percent is None:
            raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, "Enter the commission (this tour has no commission % set)")
        commission = int((Decimal(data.gross_cents) * partner.commission_percent / 100).quantize(Decimal(1)))
    row.partner_tour_id = partner.id if partner else None
    row.tour_name = partner.name if partner else (data.tour_name or "")
    row.operator_name = partner.operator_name if partner else (data.operator_name or "")
    row.provider = partner.provider if partner else "other"
    row.reference, row.customer_name, row.travel_date, row.travelers = data.reference, data.customer_name, data.travel_date, data.travelers
    row.gross_cents, row.commission_cents, row.status, row.notes = data.gross_cents, commission, data.status, data.notes


@router.post("/partner-bookings", status_code=status.HTTP_201_CREATED, response_model=PartnerBookingOut)
def log_booking(business_id: uuid.UUID, data: PartnerBookingIn, user: CurrentUser, session: SessionDep) -> PartnerBooking:
    """Anyone on the team logs a booking a partner credited to the agency."""
    require_member(session, user, business_id)
    row = PartnerBooking(business_id=business_id)
    _apply_booking(session, business_id, row, data)
    session.add(row)
    session.commit()
    return row


@router.put("/partner-bookings/{booking_id}", response_model=PartnerBookingOut)
def edit_booking(business_id: uuid.UUID, booking_id: uuid.UUID, data: PartnerBookingIn, user: CurrentUser, session: SessionDep) -> PartnerBooking:
    """E.g. mark a commission paid. Owners and admins only (it's money)."""
    require_member(session, user, business_id, minimum_role="admin")
    row = session.scalar(select(PartnerBooking).where(PartnerBooking.id == booking_id, PartnerBooking.business_id == business_id))
    if row is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Booking not found")
    _apply_booking(session, business_id, row, data)
    session.commit()
    return row
