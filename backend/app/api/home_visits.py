"""Home services: where the business goes (its service area, by ZIP code) and photos of the work on a
booking. Bookings for services done at the customer's address carry the address (app/api/booking_shop.py)."""

import re
import uuid
from datetime import UTC, datetime
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Query, status
from pydantic import BaseModel, Field, field_validator
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.auth import CurrentUser, require_member
from app.config import get_settings
from app.db import get_session
from app.hosts import business_for_host
from app.models import Booking, Business

router = APIRouter(tags=["home services"])
SessionDep = Annotated[Session, Depends(get_session)]
HostQuery = Annotated[str, Query(max_length=253)]
ZIP = re.compile(r"^\d{5}$")


class Area(BaseModel):
    zips: list[str] = Field(default_factory=list, max_length=2000)  # empty = anywhere
    note: str = Field(default="", max_length=300)  # e.g. "Austin and Round Rock"

    @field_validator("zips")
    @classmethod
    def _clean(cls, v: list[str]) -> list[str]:
        out = sorted({z.strip()[:5] for z in v if z.strip()})
        bad = [z for z in out if not ZIP.match(z)]
        if bad:
            raise ValueError(f"These aren't 5-digit ZIP codes: {', '.join(bad[:5])}")
        return out


def area(business: Business) -> Area:
    return Area.model_validate((business.module_rules or {}).get("service_area") or {})


def check_zip(business: Business, zip_code: str | None) -> str:
    """The 5-digit ZIP, if the business goes there (422 otherwise)."""
    z = (zip_code or "").strip()[:5]
    if not ZIP.match(z):
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, "Enter your 5-digit ZIP code")
    a = area(business)
    if a.zips and z not in a.zips:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, f"Sorry, we don't go to {z} yet." + (f" We cover {a.note}." if a.note else ""))
    return z


@router.get("/businesses/{business_id}/service-area", response_model=Area)
def get_area(business_id: uuid.UUID, user: CurrentUser, session: SessionDep) -> Area:
    require_member(session, user, business_id)
    return area(session.get(Business, business_id))  # type: ignore[arg-type]


@router.put("/businesses/{business_id}/service-area", response_model=Area)
def put_area(business_id: uuid.UUID, data: Area, user: CurrentUser, session: SessionDep) -> Area:
    require_member(session, user, business_id, "admin")
    business = session.get(Business, business_id)
    business.module_rules = {**(business.module_rules or {}), "service_area": data.model_dump()}  # type: ignore[union-attr]
    session.commit()
    return data


class ZipCheck(BaseModel):
    ok: bool
    message: str | None


@router.get("/shop/service-area", response_model=ZipCheck)
def zip_check(session: SessionDep, host: HostQuery, zip: Annotated[str, Query(max_length=10)]) -> ZipCheck:  # noqa: A002
    """Does the business come to this ZIP code? (Checked again when booking.)"""
    business, _ = business_for_host(session, host)
    try:
        check_zip(business, zip)
    except HTTPException as e:
        return ZipCheck(ok=False, message=str(e.detail))
    return ZipCheck(ok=True, message=None)


# ---------- Job photos ----------

class PhotoIn(BaseModel):
    url: str = Field(min_length=8, max_length=1000)  # from the upload endpoint
    caption: str = Field(default="", max_length=120)  # "Before", "After", "Leak under the sink"


def _ours(url: str) -> bool:
    s = get_settings()
    roots = [f"{s.public_api_url.rstrip('/')}/uploads/"] + ([s.s3_public_url.rstrip("/") + "/"] if s.s3_public_url else [])
    return any(url.startswith(r) for r in roots)


def _booking(session: Session, business_id: uuid.UUID, booking_id: uuid.UUID) -> Booking:
    b = session.scalar(select(Booking).where(Booking.id == booking_id, Booking.business_id == business_id))
    if b is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Booking not found")
    return b


@router.post("/businesses/{business_id}/bookings/{booking_id}/photos", response_model=list[dict])
def add_photo(business_id: uuid.UUID, booking_id: uuid.UUID, data: PhotoIn, user: CurrentUser, session: SessionDep) -> list[dict]:
    """Adds a photo of the work (uploaded first). The customer sees them on their tracking page."""
    require_member(session, user, business_id)
    if not _ours(data.url):
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, "Upload the photo first")
    b = _booking(session, business_id, booking_id)
    if len(b.photos or []) >= 30:
        raise HTTPException(status.HTTP_409_CONFLICT, "Up to 30 photos per booking")
    b.photos = [*(b.photos or []), {"url": data.url, "caption": data.caption.strip(), "at": datetime.now(UTC).isoformat(), "by": user.email}]
    session.commit()
    return b.photos


@router.delete("/businesses/{business_id}/bookings/{booking_id}/photos/{index}", response_model=list[dict])
def remove_photo(business_id: uuid.UUID, booking_id: uuid.UUID, index: int, user: CurrentUser, session: SessionDep) -> list[dict]:
    require_member(session, user, business_id)
    b = _booking(session, business_id, booking_id)
    photos = list(b.photos or [])
    if not 0 <= index < len(photos):
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Photo not found")
    photos.pop(index)
    b.photos = photos
    session.commit()
    return photos
