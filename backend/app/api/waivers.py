"""Waivers & forms: the business writes them, customers sign them online (from their booking's link,
or a walk-in link / QR code at the counter), and the team sees who has signed."""

import re
import uuid
from datetime import UTC, date, datetime, timedelta
from typing import Annotated, Any, Literal

from fastapi import APIRouter, Depends, HTTPException, Query, Request, status
from pydantic import BaseModel, ConfigDict, EmailStr, Field, field_validator
from sqlalchemy import func, or_, select
from sqlalchemy.orm import Session

from app import waivers
from app.auth import CurrentUser, require_member
from app.db import get_session
from app.hosts import business_for_host, require_module
from app.models import Business, Event, MemberPlan, RentalItem, Service, Tour, WaiverLink, WaiverSignature, WaiverTemplate

router = APIRouter(tags=["waivers"])
SessionDep = Annotated[Session, Depends(get_session)]
HostQuery = Annotated[str, Query(max_length=253)]
MAX_SIGNATURE = 300_000  # bytes of drawn-signature image
PNG = re.compile(r"^data:image/png;base64,[A-Za-z0-9+/=]+$")


class Question(BaseModel):
    id: str = Field(min_length=1, max_length=40, pattern=r"^[a-z0-9_-]+$")
    label: str = Field(min_length=1, max_length=300)
    type: Literal["text", "long_text", "yes_no", "checkbox", "date", "choice"] = "text"
    required: bool = False
    options: list[Annotated[str, Field(max_length=100)]] = Field(default=[], max_length=20)


class Rule(BaseModel):
    kind: Literal["tour", "event", "service", "plan", "rental"]
    id: uuid.UUID | None = None  # None = all of that kind


class TemplateIn(BaseModel):
    name: str = Field(min_length=1, max_length=120)
    kind: Literal["waiver", "intake"] = "waiver"
    body: str = Field(default="", max_length=50_000)
    questions: list[Question] = Field(default=[], max_length=40)
    ask_age: bool = True
    applies_to: list[Rule] = Field(default=[], max_length=200)
    active: bool = True

    @field_validator("questions")
    @classmethod
    def _unique(cls, v: list[Question]) -> list[Question]:
        if len({q.id for q in v}) != len(v):
            raise ValueError("Each question needs its own id")
        return v


class TemplateOut(TemplateIn):
    model_config = ConfigDict(from_attributes=True)
    id: uuid.UUID
    version: int
    signed: int = 0


class SignatureRow(BaseModel):
    id: uuid.UUID
    person_id: uuid.UUID
    template_name: str
    participant_name: str
    participant_email: str | None
    guardian_name: str | None
    label: str | None  # what it was for
    signed_at: datetime


class SignatureDetail(SignatureRow):
    template_version: int
    body: str
    answers: list[dict]
    participant_dob: date | None
    signed_name: str
    signature_png: str
    ip_address: str | None
    user_agent: str | None


class PendingLink(BaseModel):
    label: str
    name: str
    email: str
    starts_at: datetime | None
    needed: int
    signed: int
    url: str


class Option(BaseModel):
    kind: str
    id: uuid.UUID
    name: str


class FormOut(BaseModel):
    id: uuid.UUID
    name: str
    kind: str
    body: str
    questions: list[Question]
    ask_age: bool


class SignPage(BaseModel):
    store: str
    label: str | None
    needed: int | None  # None = walk-in form (no limit)
    signed: int
    signers: list[str]  # first names of who has signed
    forms: list[FormOut]


class SignIn(BaseModel):
    participant_name: str = Field(min_length=2, max_length=120)
    participant_email: EmailStr | None = None
    participant_dob: date | None = None
    guardian_name: str | None = Field(default=None, max_length=120)
    answers: dict[str, dict[str, Any]] = {}  # {template id: {question id: answer}}
    agree: bool
    signed_name: str = Field(min_length=2, max_length=120)
    signature_png: str = Field(max_length=MAX_SIGNATURE)


# ---------- Dashboard ----------

def _template(session: Session, business_id: uuid.UUID, template_id: uuid.UUID) -> WaiverTemplate:
    t = session.scalar(select(WaiverTemplate).where(WaiverTemplate.id == template_id, WaiverTemplate.business_id == business_id))
    if t is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Form not found")
    return t


def _tout(session: Session, t: WaiverTemplate) -> TemplateOut:
    out = TemplateOut.model_validate(t)
    out.signed = session.scalar(select(func.count()).select_from(WaiverSignature).where(WaiverSignature.template_id == t.id)) or 0
    return out


@router.get("/businesses/{business_id}/waiver-forms", response_model=list[TemplateOut])
def list_forms(business_id: uuid.UUID, user: CurrentUser, session: SessionDep) -> list[TemplateOut]:
    require_member(session, user, business_id)
    return [_tout(session, t) for t in session.scalars(select(WaiverTemplate).where(WaiverTemplate.business_id == business_id).order_by(WaiverTemplate.created_at))]


@router.post("/businesses/{business_id}/waiver-forms", status_code=status.HTTP_201_CREATED, response_model=TemplateOut)
def add_form(business_id: uuid.UUID, data: TemplateIn, user: CurrentUser, session: SessionDep) -> TemplateOut:
    require_member(session, user, business_id, minimum_role="admin")
    t = WaiverTemplate(business_id=business_id, **data.model_dump(mode="json"))
    session.add(t)
    session.commit()
    return _tout(session, t)


@router.put("/businesses/{business_id}/waiver-forms/{template_id}", response_model=TemplateOut)
def edit_form(business_id: uuid.UUID, template_id: uuid.UUID, data: TemplateIn, user: CurrentUser, session: SessionDep) -> TemplateOut:
    """Changing the wording makes a new version; signatures already given keep the text they agreed to."""
    require_member(session, user, business_id, minimum_role="admin")
    t = _template(session, business_id, template_id)
    new = data.model_dump(mode="json")
    if (new["body"], new["questions"]) != (t.body, t.questions):
        t.version += 1
    for key, value in new.items():
        setattr(t, key, value)
    session.commit()
    return _tout(session, t)


@router.delete("/businesses/{business_id}/waiver-forms/{template_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_form(business_id: uuid.UUID, template_id: uuid.UUID, user: CurrentUser, session: SessionDep) -> None:
    """Only forms nobody has signed; otherwise switch it off (signed copies are kept)."""
    require_member(session, user, business_id, minimum_role="admin")
    t = _template(session, business_id, template_id)
    if session.scalar(select(WaiverSignature.id).where(WaiverSignature.template_id == t.id).limit(1)):
        raise HTTPException(status.HTTP_409_CONFLICT, "People have signed this form. Switch it off instead; their signed copies are kept.")
    session.delete(t)
    session.commit()


@router.get("/businesses/{business_id}/waiver-options", response_model=list[Option])
def options(business_id: uuid.UUID, user: CurrentUser, session: SessionDep) -> list[Option]:
    """What forms can be attached to: the business's tours, events, services and membership plans."""
    require_member(session, user, business_id)
    out = [Option(kind="tour", id=i, name=n) for i, n in session.execute(select(Tour.id, Tour.name).where(Tour.business_id == business_id))]
    out += [Option(kind="event", id=i, name=n) for i, n in session.execute(select(Event.id, Event.name).where(Event.business_id == business_id))]
    out += [Option(kind="service", id=i, name=n) for i, n in session.execute(select(Service.id, Service.name).where(Service.business_id == business_id))]
    out += [Option(kind="plan", id=i, name=n) for i, n in session.execute(select(MemberPlan.id, MemberPlan.name).where(MemberPlan.business_id == business_id))]
    out += [Option(kind="rental", id=i, name=n) for i, n in session.execute(select(RentalItem.id, RentalItem.name).where(RentalItem.business_id == business_id))]
    return out


def _row(s: WaiverSignature, labels: dict) -> SignatureRow:
    return SignatureRow(id=s.id, person_id=s.person_id, template_name=s.template_name, participant_name=s.participant_name,
                        participant_email=s.participant_email, guardian_name=s.guardian_name, label=labels.get(s.link_id), signed_at=s.signed_at)


@router.get("/businesses/{business_id}/waiver-signatures", response_model=list[SignatureRow])
def signatures(business_id: uuid.UUID, user: CurrentUser, session: SessionDep, q: Annotated[str | None, Query(max_length=120)] = None) -> list[SignatureRow]:
    """Signed forms, newest first; `q` finds a name or email."""
    require_member(session, user, business_id)
    query = select(WaiverSignature).where(WaiverSignature.business_id == business_id)
    if q and q.strip():
        like = f"%{q.strip().lower()}%"
        query = query.where(or_(func.lower(WaiverSignature.participant_name).like(like), func.lower(WaiverSignature.participant_email).like(like),
                                func.lower(WaiverSignature.guardian_name).like(like)))
    found = list(session.scalars(query.order_by(WaiverSignature.signed_at.desc()).limit(500)))
    ids = {s.link_id for s in found if s.link_id}
    labels = {row.id: row.label for row in session.execute(select(WaiverLink.id, WaiverLink.label).where(WaiverLink.id.in_(ids)))} if ids else {}
    return [_row(s, labels) for s in found]


@router.get("/businesses/{business_id}/waiver-signatures/{signature_id}", response_model=SignatureDetail)
def signature(business_id: uuid.UUID, signature_id: uuid.UUID, user: CurrentUser, session: SessionDep) -> SignatureDetail:
    require_member(session, user, business_id)
    s = session.scalar(select(WaiverSignature).where(WaiverSignature.id == signature_id, WaiverSignature.business_id == business_id))
    if s is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Not found")
    label = session.scalar(select(WaiverLink.label).where(WaiverLink.id == s.link_id)) if s.link_id else None
    return SignatureDetail(**_row(s, {s.link_id: label}).model_dump(), template_version=s.template_version, body=s.body, answers=s.answers,
                           participant_dob=s.participant_dob, signed_name=s.signed_name, signature_png=s.signature_png,
                           ip_address=s.ip_address, user_agent=s.user_agent)


@router.get("/businesses/{business_id}/waiver-pending", response_model=list[PendingLink])
def pending(business_id: uuid.UUID, user: CurrentUser, session: SessionDep) -> list[PendingLink]:
    """Upcoming bookings still missing signatures (and memberships), soonest first."""
    require_member(session, user, business_id)
    business = session.get(Business, business_id)
    assert business is not None
    since = datetime.now(UTC) - timedelta(hours=12)
    links = session.scalars(select(WaiverLink).where(WaiverLink.business_id == business_id, or_(WaiverLink.starts_at.is_(None), WaiverLink.starts_at >= since))
                            .order_by(WaiverLink.starts_at.asc().nulls_last()).limit(300))
    out = []
    for link in links:
        n = waivers.signed_count(session, link)
        if n < link.needed:
            out.append(PendingLink(label=link.label, name=link.name, email=link.email, starts_at=link.starts_at, needed=link.needed, signed=n,
                                   url=waivers.url(session, business, link)))
    return out


# ---------- Signing (customers) ----------

def _store(session: Session, host: str) -> Business:
    business, _ = business_for_host(session, host)
    require_module(session, business, "waivers")
    return business


def _forms(templates: list[WaiverTemplate]) -> list[FormOut]:
    return [FormOut(id=t.id, name=t.name, kind=t.kind, body=t.body, questions=[Question.model_validate(q) for q in t.questions], ask_age=t.ask_age) for t in templates]


def _link(session: Session, business: Business, token: str) -> WaiverLink:
    link = session.scalar(select(WaiverLink).where(WaiverLink.business_id == business.id, WaiverLink.token == token))
    if link is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "This signing link isn't valid")
    return link


def _signers(session: Session, link: WaiverLink) -> list[str]:
    names = session.scalars(select(WaiverSignature.participant_name).where(WaiverSignature.link_id == link.id).distinct())
    return sorted({n.split()[0] for n in names})


@router.get("/shop/waivers/{token}", response_model=SignPage)
def sign_page(token: str, session: SessionDep, host: HostQuery) -> SignPage:
    business = _store(session, host)
    link = _link(session, business, token)
    forms = waivers.required(session, business.id, link.subject_kind, link.subject_id)
    return SignPage(store=business.name, label=link.label, needed=link.needed, signed=waivers.signed_count(session, link), signers=_signers(session, link), forms=_forms(forms))


@router.get("/shop/waiver-forms/{template_id}", response_model=SignPage)
def walk_in_page(template_id: uuid.UUID, session: SessionDep, host: HostQuery) -> SignPage:
    """A form anyone can sign (the link or QR code at the counter, for walk-ins)."""
    business = _store(session, host)
    t = session.scalar(select(WaiverTemplate).where(WaiverTemplate.id == template_id, WaiverTemplate.business_id == business.id, WaiverTemplate.active))
    if t is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "This form isn't available")
    return SignPage(store=business.name, label=None, needed=None, signed=0, signers=[], forms=_forms([t]))


def _client_ip(request: Request) -> str | None:
    """Where they signed from (behind a proxy, the first address it reports)."""
    forwarded = request.headers.get("x-forwarded-for", "").split(",")[0].strip()
    return forwarded or (request.client.host if request.client else None)


def _sign(session: Session, business: Business, templates: list[WaiverTemplate], link: WaiverLink | None, data: SignIn, request: Request) -> None:
    if not data.agree:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, "Please tick the box to agree")
    if not PNG.match(data.signature_png) or len(data.signature_png) < 200:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, "Please draw your signature")
    today = date.today()
    if data.participant_dob and (data.participant_dob > today or data.participant_dob < date(1900, 1, 1)):
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, "Check the date of birth")
    minor = data.participant_dob is not None and (today.year - data.participant_dob.year - ((today.month, today.day) < (data.participant_dob.month, data.participant_dob.day))) < 18
    person = uuid.uuid4()
    for t in templates:
        if t.ask_age and data.participant_dob is None:
            raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, "Please enter the participant's date of birth")
        if t.ask_age and minor and not (data.guardian_name or "").strip():
            raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, "For anyone under 18, a parent or guardian signs: please enter their name")
        given = data.answers.get(str(t.id), {})
        answers = []
        for q in t.questions:
            value = given.get(q["id"])
            empty = value in (None, "", False) if q["type"] != "yes_no" else value is None
            if q.get("required") and empty:
                raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, f"Please answer: {q['label']}")
            if q["type"] == "choice" and value not in (None, "") and value not in q.get("options", []):
                raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, f"Please choose an option for: {q['label']}")
            answers.append({"label": q["label"], "answer": value if not isinstance(value, str) else value[:2000]})
        session.add(WaiverSignature(
            business_id=business.id, template_id=t.id, link_id=link.id if link else None, person_id=person, template_name=t.name,
            template_version=t.version, body=t.body, answers=answers, participant_name=data.participant_name.strip(),
            participant_email=str(data.participant_email).lower() if data.participant_email else None, participant_dob=data.participant_dob,
            guardian_name=(data.guardian_name or "").strip() or None if minor else None, signed_name=data.signed_name.strip(),
            signature_png=data.signature_png, ip_address=_client_ip(request), user_agent=(request.headers.get("user-agent") or "")[:400] or None,
        ))
    session.commit()


@router.post("/shop/waivers/{token}", response_model=SignPage)
def sign(token: str, data: SignIn, request: Request, session: SessionDep, host: HostQuery) -> SignPage:
    """One participant signs every form their booking needs."""
    business = _store(session, host)
    link = session.scalar(select(WaiverLink).where(WaiverLink.business_id == business.id, WaiverLink.token == token).with_for_update())
    if link is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "This signing link isn't valid")
    if waivers.signed_count(session, link) >= link.needed:
        raise HTTPException(status.HTTP_409_CONFLICT, "Everyone in this booking has already signed")
    templates = waivers.required(session, business.id, link.subject_kind, link.subject_id)
    _sign(session, business, templates, link, data, request)
    return sign_page(token, session, host)


@router.post("/shop/waiver-forms/{template_id}", status_code=status.HTTP_201_CREATED)
def sign_walk_in(template_id: uuid.UUID, data: SignIn, request: Request, session: SessionDep, host: HostQuery) -> dict:
    business = _store(session, host)
    t = session.scalar(select(WaiverTemplate).where(WaiverTemplate.id == template_id, WaiverTemplate.business_id == business.id, WaiverTemplate.active))
    if t is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "This form isn't available")
    _sign(session, business, [t], None, data, request)
    return {"signed": True}




class BookingForms(BaseModel):
    needed: int
    signed: int
    sign_url: str | None  # the link to send someone who hasn't signed yet
    forms: list[SignatureDetail]


@router.get("/businesses/{business_id}/bookings/{booking_id}/forms", response_model=BookingForms)
def booking_forms(business_id: uuid.UUID, booking_id: uuid.UUID, user: CurrentUser, session: SessionDep) -> BookingForms:
    """The waivers and intake forms signed for one booking, with every answer (for the team before the visit)."""
    require_member(session, user, business_id)
    link = waivers.link_for(session, business_id, "booking", booking_id)
    if link is None:
        return BookingForms(needed=0, signed=0, sign_url=None, forms=[])
    business = session.get(Business, business_id)
    found = list(session.scalars(select(WaiverSignature).where(WaiverSignature.link_id == link.id).order_by(WaiverSignature.signed_at)))
    return BookingForms(needed=link.needed, signed=waivers.signed_count(session, link), sign_url=waivers.url(session, business, link),
                        forms=[signature(business_id, s.id, user, session) for s in found])
