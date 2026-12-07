"""Customer screens for KIKI Register.

1. At the Register, "Customer screen" makes a 6-digit code (valid 10 minutes).
2. On the customer's device, the store's /display page asks for the code and pairs: it gets a
   private token and from then on checks what to show every second.
3. The Register sends what the customer should see (the items and totals, "pick a tip", "tap your
   card", the QR code, "please sign", "thank you"); the customer's taps (tip, signature) come back
   the same way. A signature is saved on the order.
"""

import re
import secrets
import uuid
from datetime import UTC, datetime, timedelta
from typing import Annotated, Any, Literal

from fastapi import APIRouter, Depends, HTTPException, Query, status
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.api.pos import _in_store
from app.auth import CurrentUser, require_member
from app.db import get_session
from app.hosts import business_for_host
from app.models import Order, PosDisplay

router = APIRouter(tags=["customer screens"])
SessionDep = Annotated[Session, Depends(get_session)]
HostQuery = Annotated[str, Query(max_length=253)]
PNG = re.compile(r"^data:image/png;base64,[A-Za-z0-9+/=]+$")
CODE_LIFE = timedelta(minutes=10)


class DisplayOut(BaseModel):
    id: uuid.UUID
    code: str | None  # while waiting to pair
    paired: bool
    online: bool  # the customer screen checked in during the last few seconds
    tip_cents: int | None
    signed: bool


class StateIn(BaseModel):
    """What the customer sees. phase: idle | cart | tip | reader | phone | cash | sign | done."""

    phase: Literal["idle", "cart", "tip", "reader", "phone", "cash", "sign", "done"]
    lines: list[dict[str, Any]] = Field(default=[], max_length=200)
    total_cents: int = 0
    due_cents: int = 0
    tip_base_cents: int = 0  # what tip percentages are worked out from
    tip_options: list[int] = Field(default=[15, 20, 25], max_length=4)
    pay_url: str | None = Field(default=None, max_length=500)
    change_cents: int = 0
    order_id: uuid.UUID | None = None  # for the signature
    message: str | None = Field(default=None, max_length=200)


class Pair(BaseModel):
    code: str = Field(pattern=r"^\d{6}$")


class Paired(BaseModel):
    token: str


class ScreenState(BaseModel):
    business_name: str
    state: dict[str, Any]
    tip_cents: int | None
    signed: bool


class TipIn(BaseModel):
    tip_cents: int = Field(ge=0, le=1_000_000)


class SignIn(BaseModel):
    signature_png: str = Field(max_length=300_000)


def _out(d: PosDisplay) -> DisplayOut:
    now = datetime.now(UTC)
    return DisplayOut(id=d.id, code=d.code if d.token is None and d.code_expires_at and d.code_expires_at > now else None, paired=d.token is not None,
                      online=bool(d.last_seen_at and now - d.last_seen_at < timedelta(seconds=10)), tip_cents=d.tip_cents, signed=d.signed)


def _display(session: Session, business_id: uuid.UUID, display_id: uuid.UUID) -> PosDisplay:
    d = session.scalar(select(PosDisplay).where(PosDisplay.id == display_id, PosDisplay.business_id == business_id))
    if d is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Customer screen not found")
    return d


# ---------- The Register's side ----------

@router.post("/businesses/{business_id}/pos/displays", status_code=status.HTTP_201_CREATED, response_model=DisplayOut)
def new_display(business_id: uuid.UUID, user: CurrentUser, session: SessionDep) -> DisplayOut:
    """Starts pairing a customer screen: returns the code to type on it."""
    _in_store(session, user, business_id)
    while True:
        code = f"{secrets.randbelow(1_000_000):06d}"
        if not session.scalar(select(PosDisplay.id).where(PosDisplay.business_id == business_id, PosDisplay.code == code, PosDisplay.token.is_(None))):
            break
    d = PosDisplay(business_id=business_id, code=code, code_expires_at=datetime.now(UTC) + CODE_LIFE, state={"phase": "idle"})
    session.add(d)
    session.commit()
    return _out(d)


@router.get("/businesses/{business_id}/pos/displays/{display_id}", response_model=DisplayOut)
def get_display(business_id: uuid.UUID, display_id: uuid.UUID, user: CurrentUser, session: SessionDep) -> DisplayOut:
    """Whether it's paired and online, and the customer's answers (tip, signature)."""
    require_member(session, user, business_id)
    return _out(_display(session, business_id, display_id))


@router.put("/businesses/{business_id}/pos/displays/{display_id}/state", response_model=DisplayOut)
def show(business_id: uuid.UUID, display_id: uuid.UUID, data: StateIn, user: CurrentUser, session: SessionDep) -> DisplayOut:
    """Sets what the customer sees. Asking for a tip or a signature clears the previous answer."""
    require_member(session, user, business_id)
    d = _display(session, business_id, display_id)
    if data.phase == "tip":
        d.tip_cents = None
    if data.phase == "sign":
        d.signed = False
    d.state = data.model_dump(mode="json")
    session.commit()
    return _out(d)


@router.delete("/businesses/{business_id}/pos/displays/{display_id}", status_code=status.HTTP_204_NO_CONTENT)
def unpair(business_id: uuid.UUID, display_id: uuid.UUID, user: CurrentUser, session: SessionDep) -> None:
    require_member(session, user, business_id)
    session.delete(_display(session, business_id, display_id))
    session.commit()


# ---------- The customer screen's side (on the store's address) ----------

def _screen(session: Session, host: str, token: str) -> tuple[str, PosDisplay]:
    business, _ = business_for_host(session, host)
    d = session.scalar(select(PosDisplay).where(PosDisplay.business_id == business.id, PosDisplay.token == token).with_for_update())
    if d is None or not secrets.compare_digest(d.token or "", token):
        raise HTTPException(status.HTTP_404_NOT_FOUND, "This screen isn't paired anymore. Pair it again from the Register.")
    return business.name, d


@router.post("/shop/displays/pair", response_model=Paired)
def pair(data: Pair, session: SessionDep, host: HostQuery) -> Paired:
    business, _ = business_for_host(session, host)
    d = session.scalar(select(PosDisplay).where(PosDisplay.business_id == business.id, PosDisplay.code == data.code, PosDisplay.token.is_(None)).with_for_update())
    if d is None or not d.code_expires_at or d.code_expires_at < datetime.now(UTC):
        raise HTTPException(status.HTTP_404_NOT_FOUND, "That code isn't right or has expired. Get a new one at the Register.")
    d.token, d.code, d.last_seen_at = secrets.token_urlsafe(32), None, datetime.now(UTC)
    session.commit()
    return Paired(token=d.token)


@router.get("/shop/displays/{token}", response_model=ScreenState)
def screen(token: str, session: SessionDep, host: HostQuery) -> ScreenState:
    name, d = _screen(session, host, token)
    d.last_seen_at = datetime.now(UTC)
    session.commit()
    return ScreenState(business_name=name, state=d.state, tip_cents=d.tip_cents, signed=d.signed)


@router.post("/shop/displays/{token}/tip", response_model=ScreenState)
def tip(token: str, data: TipIn, session: SessionDep, host: HostQuery) -> ScreenState:
    name, d = _screen(session, host, token)
    if d.state.get("phase") != "tip":
        raise HTTPException(status.HTTP_409_CONFLICT, "Not asking for a tip right now")
    d.tip_cents = data.tip_cents
    d.state = {**d.state, "phase": "cart", "message": "Thanks! Finishing up…"}
    session.commit()
    return ScreenState(business_name=name, state=d.state, tip_cents=d.tip_cents, signed=d.signed)


@router.post("/shop/displays/{token}/signature", response_model=ScreenState)
def sign(token: str, data: SignIn, session: SessionDep, host: HostQuery) -> ScreenState:
    name, d = _screen(session, host, token)
    if d.state.get("phase") != "sign":
        raise HTTPException(status.HTTP_409_CONFLICT, "Not asking for a signature right now")
    if not PNG.match(data.signature_png) or len(data.signature_png) < 200:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, "Please sign in the box")
    order_id = d.state.get("order_id")
    if order_id:
        order = session.scalar(select(Order).where(Order.id == uuid.UUID(order_id), Order.business_id == d.business_id))
        if order is not None:
            order.signature_png = data.signature_png
    d.signed = True
    d.state = {**d.state, "phase": "done", "message": None}
    session.commit()
    return ScreenState(business_name=name, state=d.state, tip_cents=d.tip_cents, signed=d.signed)
