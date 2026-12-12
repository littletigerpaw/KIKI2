"""Client galleries (photographers): upload a shoot, send the client a private link. They heart their
favourites (up to the limit you set, e.g. "choose 30 to edit") and send their picks back; downloads are
optional; a gallery can expire. Signed-in customers also see their galleries in their store account."""

import secrets
import uuid
from datetime import UTC, date, datetime
from typing import Annotated

from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException, Query, status
from pydantic import BaseModel, ConfigDict, EmailStr, Field
from sqlalchemy import select
from sqlalchemy.orm import Session

from app import emails
from app.api.home_visits import _ours
from app.auth import CurrentUser, CustomerEmail, require_member
from app.db import get_session
from app.hosts import business_for_host, require_module
from app.models import Booking, Business, Gallery

router = APIRouter(tags=["galleries"])
SessionDep = Annotated[Session, Depends(get_session)]
HostQuery = Annotated[str, Query(max_length=253)]
MAX_PHOTOS = 500


class GalleryIn(BaseModel):
    title: str = Field(min_length=1, max_length=160)  # "The Garcia family, fall portraits"
    client_name: str = Field(min_length=1, max_length=120)
    email: EmailStr
    booking_id: uuid.UUID | None = None
    max_picks: int | None = Field(default=None, ge=1, le=MAX_PHOTOS)
    allow_download: bool = False
    message: str = Field(default="", max_length=2000)
    expires_on: date | None = None


class Photo(BaseModel):
    url: str = Field(max_length=500)
    caption: str = Field(default="", max_length=200)


class GalleryOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    title: str
    client_name: str
    email: str
    booking_id: uuid.UUID | None
    photos: list[dict]
    picks: list[str]
    max_picks: int | None
    allow_download: bool
    message: str
    expires_on: date | None
    status: str
    sent_at: datetime | None
    picks_sent_at: datetime | None
    created_at: datetime
    link: str = ""


def _out(session: Session, business: Business, g: Gallery) -> GalleryOut:
    o = GalleryOut.model_validate(g)
    o.link = f"{emails.store_url(session, business)}/gallery/{g.token}"
    return o


def _gallery(session: Session, business_id: uuid.UUID, gallery_id: uuid.UUID) -> Gallery:
    g = session.scalar(select(Gallery).where(Gallery.id == gallery_id, Gallery.business_id == business_id))
    if g is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Gallery not found")
    return g


# ---------- The team ----------

@router.get("/businesses/{business_id}/galleries", response_model=list[GalleryOut])
def galleries(business_id: uuid.UUID, user: CurrentUser, session: SessionDep) -> list[GalleryOut]:
    require_member(session, user, business_id)
    business = session.get(Business, business_id)
    rows = session.scalars(select(Gallery).where(Gallery.business_id == business_id).order_by(Gallery.created_at.desc()))
    return [_out(session, business, g) for g in rows]  # type: ignore[arg-type]


@router.post("/businesses/{business_id}/galleries", response_model=GalleryOut, status_code=status.HTTP_201_CREATED)
def create(business_id: uuid.UUID, data: GalleryIn, user: CurrentUser, session: SessionDep) -> GalleryOut:
    require_member(session, user, business_id)
    if data.booking_id and session.scalar(select(Booking.id).where(Booking.id == data.booking_id, Booking.business_id == business_id)) is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Booking not found")
    g = Gallery(business_id=business_id, token=secrets.token_urlsafe(18), **{**data.model_dump(), "email": str(data.email).lower(),
                                                                              "title": data.title.strip(), "client_name": data.client_name.strip()})
    session.add(g)
    session.commit()
    return _out(session, session.get(Business, business_id), g)  # type: ignore[arg-type]


@router.get("/businesses/{business_id}/galleries/{gallery_id}", response_model=GalleryOut)
def one(business_id: uuid.UUID, gallery_id: uuid.UUID, user: CurrentUser, session: SessionDep) -> GalleryOut:
    require_member(session, user, business_id)
    return _out(session, session.get(Business, business_id), _gallery(session, business_id, gallery_id))  # type: ignore[arg-type]


@router.put("/businesses/{business_id}/galleries/{gallery_id}", response_model=GalleryOut)
def edit(business_id: uuid.UUID, gallery_id: uuid.UUID, data: GalleryIn, user: CurrentUser, session: SessionDep) -> GalleryOut:
    require_member(session, user, business_id)
    g = _gallery(session, business_id, gallery_id)
    for k, v in data.model_dump(exclude={"booking_id"}).items():
        setattr(g, k, v.strip() if isinstance(v, str) else v)
    g.email = str(data.email).lower()
    session.commit()
    return _out(session, session.get(Business, business_id), g)  # type: ignore[arg-type]


@router.put("/businesses/{business_id}/galleries/{gallery_id}/photos", response_model=GalleryOut)
def set_photos(business_id: uuid.UUID, gallery_id: uuid.UUID, photos: list[Photo], user: CurrentUser, session: SessionDep) -> GalleryOut:
    """The whole photo list, in order (add, remove, reorder and caption in one go). Picks of removed photos are dropped."""
    require_member(session, user, business_id)
    if len(photos) > MAX_PHOTOS:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, f"Up to {MAX_PHOTOS} photos per gallery")
    if any(not _ours(p.url) for p in photos):
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, "Upload the photos first")
    seen: set[str] = set()
    clean = [{"url": p.url, "caption": p.caption.strip()} for p in photos if not (p.url in seen or seen.add(p.url))]  # type: ignore[func-returns-value]
    g = _gallery(session, business_id, gallery_id)
    g.photos = clean
    g.picks = [u for u in g.picks if u in seen]
    session.commit()
    return _out(session, session.get(Business, business_id), g)  # type: ignore[arg-type]


@router.post("/businesses/{business_id}/galleries/{gallery_id}/send", response_model=GalleryOut)
def send(business_id: uuid.UUID, gallery_id: uuid.UUID, user: CurrentUser, session: SessionDep, background: BackgroundTasks) -> GalleryOut:
    """Emails the client their private link (again, if it was sent before)."""
    require_member(session, user, business_id)
    business = session.get(Business, business_id)
    g = _gallery(session, business_id, gallery_id)
    if not g.photos:
        raise HTTPException(status.HTTP_409_CONFLICT, "Add some photos first")
    g.status, g.sent_at = "sent", datetime.now(UTC)
    session.commit()
    out = _out(session, business, g)  # type: ignore[arg-type]
    background.add_task(emails.deliver, emails.gallery_ready(business.name, g.email, g.client_name, g.title, len(g.photos), g.max_picks,  # type: ignore[union-attr]
                                                             g.message, g.expires_on, out.link))
    return out


@router.delete("/businesses/{business_id}/galleries/{gallery_id}", status_code=status.HTTP_204_NO_CONTENT)
def remove(business_id: uuid.UUID, gallery_id: uuid.UUID, user: CurrentUser, session: SessionDep) -> None:
    require_member(session, user, business_id, "admin")
    session.delete(_gallery(session, business_id, gallery_id))
    session.commit()


# ---------- The client ----------

class ClientView(BaseModel):
    business_name: str
    title: str
    client_name: str
    message: str
    photos: list[dict]
    picks: list[str]
    max_picks: int | None
    allow_download: bool
    expires_on: date | None
    picks_sent_at: datetime | None


def _client_gallery(session: Session, host: str, token: str) -> tuple[Business, Gallery]:
    business, _ = business_for_host(session, host)
    require_module(session, business, "galleries")
    g = session.scalar(select(Gallery).where(Gallery.business_id == business.id, Gallery.token == token, Gallery.status == "sent")) if token else None
    if g is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "This gallery link isn't valid")
    if g.expires_on and g.expires_on < date.today():
        raise HTTPException(status.HTTP_410_GONE, f"This gallery expired on {g.expires_on:%B %-d, %Y}. Contact {business.name} if you still need it.")
    return business, g


def _view(business: Business, g: Gallery) -> ClientView:
    return ClientView(business_name=business.name, title=g.title, client_name=g.client_name, message=g.message, photos=g.photos, picks=g.picks,
                      max_picks=g.max_picks, allow_download=g.allow_download, expires_on=g.expires_on, picks_sent_at=g.picks_sent_at)


@router.get("/shop/galleries/{token}", response_model=ClientView)
def view(token: str, session: SessionDep, host: HostQuery) -> ClientView:
    return _view(*_client_gallery(session, host, token))


class PicksIn(BaseModel):
    picks: list[str] = Field(max_length=MAX_PHOTOS)


@router.put("/shop/galleries/{token}/picks", response_model=ClientView)
def save_picks(token: str, data: PicksIn, session: SessionDep, host: HostQuery) -> ClientView:
    """Saves the client's hearts as they go (they can come back and change them)."""
    business, g = _client_gallery(session, host, token)
    urls = {p["url"] for p in g.photos}
    picks = list(dict.fromkeys(u for u in data.picks if u in urls))
    if g.max_picks and len(picks) > g.max_picks:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, f"You can choose up to {g.max_picks}")
    g.picks = picks
    session.commit()
    return _view(business, g)


@router.post("/shop/galleries/{token}/picks/send", response_model=ClientView)
def send_picks(token: str, session: SessionDep, host: HostQuery, background: BackgroundTasks) -> ClientView:
    """Tells the photographer the client's choices are ready."""
    business, g = _client_gallery(session, host, token)
    if not g.picks:
        raise HTTPException(status.HTTP_409_CONFLICT, "Heart at least one photo first")
    g.picks_sent_at = datetime.now(UTC)
    session.commit()
    background.add_task(emails.deliver, emails.gallery_picks(business.name, emails.team_emails(session, business.id), g.client_name, g.title, len(g.picks)))
    return _view(business, g)


class MyGallery(BaseModel):
    title: str
    token: str
    photos: int
    cover: str | None
    expires_on: date | None
    sent_at: datetime | None


@router.get("/shop/galleries", response_model=list[MyGallery])
def mine(session: SessionDep, host: HostQuery, email: CustomerEmail) -> list[MyGallery]:
    """The signed-in customer's galleries (not expired)."""
    business, _ = business_for_host(session, host)
    rows = session.scalars(select(Gallery).where(Gallery.business_id == business.id, Gallery.email == email.lower(), Gallery.status == "sent")
                           .order_by(Gallery.sent_at.desc()))
    return [MyGallery(title=g.title, token=g.token, photos=len(g.photos), cover=g.photos[0]["url"] if g.photos else None, expires_on=g.expires_on, sent_at=g.sent_at)
            for g in rows if not (g.expires_on and g.expires_on < date.today())]
