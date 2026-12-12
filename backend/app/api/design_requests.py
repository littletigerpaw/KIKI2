"""Custom design requests (tattoo studios): the customer describes their idea, placement and size and adds
reference photos; the team invites them to a consultation, asks for a deposit (a quote they accept and pay
online) and books the session. Settings in businesses.module_rules["design_requests"]."""

import secrets
import uuid
from datetime import UTC, date, datetime, timedelta
from decimal import Decimal
from typing import Annotated, Literal

from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException, Query, UploadFile, status
from pydantic import BaseModel, ConfigDict, EmailStr, Field
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app import documents as docs
from app import emails, images, storage
from app.api.documents import _email_customer
from app.api.documents import _status as doc_status
from app.api.uploads import image_kind
from app.auth import CurrentUser, require_member
from app.config import get_settings
from app.db import get_session
from app.hosts import business_for_host, require_module
from app.models import Business, BusinessModule, DesignRequest, Document

router = APIRouter(tags=["design requests"])
SessionDep = Annotated[Session, Depends(get_session)]
HostQuery = Annotated[str, Query(max_length=253)]
MAX_PHOTOS = 6
COLORS = {"black_grey": "Black & grey", "color": "Color", "not_sure": "Not sure yet"}
SIZES = ["Tiny (up to 2 in)", "Small (2–4 in)", "Medium (palm-sized)", "Large (hand to forearm)", "Half sleeve or bigger"]
DEFAULT_INTRO = "Tell us about your idea. Add a few reference photos if you have them; we'll get back to you within a few days."


class Settings(BaseModel):
    intro: str = Field(default=DEFAULT_INTRO, max_length=1000)
    deposit_cents: int = Field(default=10000, ge=0, le=1_000_000)  # suggested deposit
    min_age: int | None = Field(default=18, ge=0, le=99)


def settings(business: Business) -> Settings:
    return Settings.model_validate((business.module_rules or {}).get("design_requests") or {})


def _store(session: Session, host: str) -> Business:
    business, _ = business_for_host(session, host)
    require_module(session, business, "requests")
    return business


def _ours(business_id: uuid.UUID, url: str) -> bool:
    """A photo uploaded to this business's own folder."""
    s = get_settings()
    roots = [f"{s.public_api_url.rstrip('/')}/uploads/{business_id}/"] + ([f"{s.s3_public_url.rstrip('/')}/businesses/{business_id}/"] if s.s3_public_url else [])
    return any(url.startswith(r) for r in roots)


# ---------- The store ----------

class StoreSettings(BaseModel):
    intro: str
    min_age: int | None
    sizes: list[str]
    colors: dict[str, str]


@router.get("/shop/design-requests", response_model=StoreSettings)
def store_settings(session: SessionDep, host: HostQuery) -> StoreSettings:
    s = settings(_store(session, host))
    return StoreSettings(intro=s.intro, min_age=s.min_age, sizes=SIZES, colors=COLORS)


@router.post("/shop/uploads", status_code=status.HTTP_201_CREATED)
async def customer_upload(file: UploadFile, session: SessionDep, host: HostQuery) -> dict:
    """A reference photo for a design request (the only thing customers can upload). Real images only,
    cleaned like the team's, at stores that take design requests; the firewall limits how many."""
    business = _store(session, host)
    limit = min(get_settings().max_upload_bytes, 10_000_000)
    data = await file.read(limit + 1)
    if len(data) > limit:
        raise HTTPException(status.HTTP_413_CONTENT_TOO_LARGE, f"Photos can be up to {limit // 1_000_000} MB")
    kind = image_kind(data[:16])
    if kind is None or kind == "gif":
        raise HTTPException(status.HTTP_415_UNSUPPORTED_MEDIA_TYPE, "Please add a JPEG, PNG or WebP photo")
    try:
        cleaned = images.clean(data, kind)
    except images.BadImage as e:
        raise HTTPException(status.HTTP_415_UNSUPPORTED_MEDIA_TYPE, str(e)) from None
    return {"url": storage.save(business.id, cleaned, kind, images.CONTENT_TYPES[kind])}


class RequestIn(BaseModel):
    name: str = Field(min_length=1, max_length=120)
    email: EmailStr
    phone: str | None = Field(default=None, max_length=40, pattern=r"^[0-9+()\-. ]{5,40}$")
    idea: str = Field(min_length=10, max_length=4000)
    placement: str = Field(default="", max_length=80)
    size: str = Field(default="", max_length=40)
    color: Literal["black_grey", "color", "not_sure", ""] = ""
    artist: str = Field(default="", max_length=80)
    budget: str = Field(default="", max_length=60)
    photos: list[str] = Field(default=[], max_length=MAX_PHOTOS)
    of_age: bool = False  # confirmed they're old enough


@router.post("/shop/design-requests", status_code=status.HTTP_201_CREATED)
def ask(data: RequestIn, session: SessionDep, host: HostQuery, background: BackgroundTasks) -> dict:
    business = _store(session, host)
    s = settings(business)
    if s.min_age and not data.of_age:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, f"Please confirm you're {s.min_age} or older")
    if any(not _ours(business.id, u) for u in data.photos):
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, "Add the photos with the upload button")
    number = (session.scalar(select(func.max(DesignRequest.number)).where(DesignRequest.business_id == business.id)) or 0) + 1
    r = DesignRequest(business_id=business.id, number=number, name=data.name.strip(), email=str(data.email).lower(), phone=data.phone,
                      idea=data.idea.strip(), placement=data.placement.strip(), size=data.size.strip(), color=data.color, artist=data.artist.strip(),
                      budget=data.budget.strip(), photos=list(dict.fromkeys(data.photos)))
    session.add(r)
    session.commit()
    background.add_task(emails.deliver, emails.design_request_received(business.name, r.email, r.name, r.number))
    if team := emails.team_emails(session, business.id):
        background.add_task(emails.deliver, emails.design_request_alert(business.name, team, r.number, r.name, r.placement, r.size, len(r.photos)))
    return {"number": r.number}


# ---------- The team ----------

class RequestOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    number: int
    name: str
    email: str
    phone: str | None
    idea: str
    placement: str
    size: str
    color: str
    artist: str
    budget: str
    photos: list[str]
    status: str
    quote_id: uuid.UUID | None
    notes: str | None
    created_at: datetime
    deposit: str | None = None  # the quote's state: sent | accepted (paid) | declined | expired
    deposit_cents: int | None = None


def _out(session: Session, r: DesignRequest) -> RequestOut:
    o = RequestOut.model_validate(r)
    doc = session.get(Document, r.quote_id) if r.quote_id else None
    if doc is not None:
        o.deposit, o.deposit_cents = doc_status(doc), doc.total_cents
    return o


def _request(session: Session, business_id: uuid.UUID, request_id: uuid.UUID) -> DesignRequest:
    r = session.scalar(select(DesignRequest).where(DesignRequest.id == request_id, DesignRequest.business_id == business_id))
    if r is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Request not found")
    return r


@router.get("/businesses/{business_id}/design-requests/settings", response_model=Settings)
def get_settings_(business_id: uuid.UUID, user: CurrentUser, session: SessionDep) -> Settings:
    require_member(session, user, business_id)
    return settings(session.get(Business, business_id))  # type: ignore[arg-type]


@router.put("/businesses/{business_id}/design-requests/settings", response_model=Settings)
def put_settings(business_id: uuid.UUID, data: Settings, user: CurrentUser, session: SessionDep) -> Settings:
    require_member(session, user, business_id, "admin")
    business = session.get(Business, business_id)
    business.module_rules = {**(business.module_rules or {}), "design_requests": {**data.model_dump(), "intro": data.intro.strip() or DEFAULT_INTRO}}  # type: ignore[union-attr]
    session.commit()
    return settings(business)  # type: ignore[arg-type]


@router.get("/businesses/{business_id}/design-requests", response_model=list[RequestOut])
def requests_(business_id: uuid.UUID, user: CurrentUser, session: SessionDep) -> list[RequestOut]:
    require_member(session, user, business_id)
    rows = session.scalars(select(DesignRequest).where(DesignRequest.business_id == business_id).order_by(DesignRequest.created_at.desc()).limit(500))
    return [_out(session, r) for r in rows]


class Update(BaseModel):
    status: Literal["new", "consult", "quoted", "booked", "declined", "done"] | None = None
    notes: str | None = Field(default=None, max_length=4000)


@router.put("/businesses/{business_id}/design-requests/{request_id}", response_model=RequestOut)
def update(business_id: uuid.UUID, request_id: uuid.UUID, data: Update, user: CurrentUser, session: SessionDep) -> RequestOut:
    require_member(session, user, business_id)
    r = _request(session, business_id, request_id)
    if data.status:
        r.status = data.status
    if "notes" in data.model_fields_set:
        r.notes = (data.notes or "").strip() or None
    session.commit()
    return _out(session, r)


class Reply(BaseModel):
    message: str = Field(default="", max_length=2000)


@router.post("/businesses/{business_id}/design-requests/{request_id}/consult", response_model=RequestOut)
def invite(business_id: uuid.UUID, request_id: uuid.UUID, data: Reply, user: CurrentUser, session: SessionDep, background: BackgroundTasks) -> RequestOut:
    """Emails the customer an invitation to book a consultation (the store's booking page)."""
    require_member(session, user, business_id)
    business = session.get(Business, business_id)
    r = _request(session, business_id, request_id)
    r.status = "consult"
    session.commit()
    link = f"{emails.store_url(session, business)}/book"  # type: ignore[arg-type]
    background.add_task(emails.deliver, emails.design_request_reply(business.name, r.email, r.name, r.number, "consult", data.message.strip(), link))  # type: ignore[union-attr]
    return _out(session, r)


class DepositIn(BaseModel):
    amount_cents: int = Field(ge=100, le=1_000_000)
    estimate: str = Field(default="", max_length=1000)  # "About 3 hours, roughly $450 in total"


@router.post("/businesses/{business_id}/design-requests/{request_id}/deposit", response_model=RequestOut)
def deposit(business_id: uuid.UUID, request_id: uuid.UUID, data: DepositIn, user: CurrentUser, session: SessionDep, background: BackgroundTasks) -> RequestOut:
    """Sends the customer a deposit to pay online (a quote, paid in full when they accept). Owners and admins."""
    require_member(session, user, business_id, "admin")
    business = session.get(Business, business_id)
    r = _request(session, business_id, request_id)
    if r.quote_id and (old := session.get(Document, r.quote_id)) is not None and doc_status(old) in ("sent", "accepted"):
        raise HTTPException(status.HTTP_409_CONFLICT, "A deposit is already out for this request")
    what = ", ".join(x for x in [r.placement, r.size] if x) or "custom design"
    lines = [{"description": f"Deposit for your custom tattoo ({what}). Goes toward the final price.", "quantity": 1.0, "unit_cents": data.amount_cents}]
    subtotal, tax, total = docs.totals(lines, 0, Decimal(0))
    doc = Document(business_id=business_id, kind="quote", number=docs.next_number(session, business_id, "quote"), access_key=secrets.token_urlsafe(18),
                   status="sent", sent_at=datetime.now(UTC), customer_name=r.name, customer_email=r.email, customer_phone=r.phone,
                   title=f"Deposit: design request #{r.number}", lines=lines, discount_cents=0, tax_percent=Decimal(0), subtotal_cents=subtotal,
                   tax_cents=tax, total_cents=total, deposit_percent=100, valid_until=date.today() + timedelta(days=7),
                   notes=data.estimate.strip() + ("\n\n" if data.estimate.strip() else "") + "Deposits hold your spot and go toward the final price.")
    session.add(doc)
    session.flush()
    r.quote_id, r.status = doc.id, "quoted"
    # The customer pays on the quote's page, which needs Quotes & invoices on.
    module = session.get(BusinessModule, (business_id, "invoices"))
    if module is None:
        session.add(BusinessModule(business_id=business_id, module="invoices", enabled=True))
    elif not module.enabled:
        module.enabled = True
    session.commit()
    _email_customer(session, business, doc, background)  # type: ignore[arg-type]
    return _out(session, r)


@router.post("/businesses/{business_id}/design-requests/{request_id}/decline", response_model=RequestOut)
def decline(business_id: uuid.UUID, request_id: uuid.UUID, data: Reply, user: CurrentUser, session: SessionDep, background: BackgroundTasks) -> RequestOut:
    """Politely says no (with your reason, if you give one)."""
    require_member(session, user, business_id)
    business = session.get(Business, business_id)
    r = _request(session, business_id, request_id)
    r.status = "declined"
    session.commit()
    background.add_task(emails.deliver, emails.design_request_reply(business.name, r.email, r.name, r.number, "declined", data.message.strip(), ""))  # type: ignore[union-attr]
    return _out(session, r)
