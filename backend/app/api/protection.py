"""Advanced protection (Pro and Premium): the owner's own firewall rules for their store, and what
they stopped. KIKI's basic firewall protects every store whatever the plan (app/firewall.py)."""

import ipaddress
import uuid
from datetime import UTC, datetime, timedelta
from typing import Annotated, Literal

from fastapi import APIRouter, Depends, HTTPException, Request, status
from pydantic import BaseModel, ConfigDict, Field, field_validator
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app import billing, firewall
from app.auth import CurrentUser, require_member
from app.config import get_settings
from app.db import get_session
from app.models import Business, FirewallEvent, StoreProtection

router = APIRouter(tags=["security"])
SessionDep = Annotated[Session, Depends(get_session)]


class Rules(BaseModel):
    enabled: bool = True
    blocked_ips: list[str] = Field(default_factory=list, max_length=200)  # IPs or ranges
    countries_mode: Literal["off", "block", "allow_only"] = "off"
    countries: list[str] = Field(default_factory=list, max_length=250)  # e.g. ["US", "CA"]
    strict_checkout: bool = False

    @field_validator("blocked_ips")
    @classmethod
    def _ips(cls, v: list[str]) -> list[str]:
        out = []
        for raw in v:
            raw = raw.strip()
            if not raw:
                continue
            try:
                net = ipaddress.ip_network(raw, strict=False)
            except ValueError:
                raise ValueError(f"{raw} isn't an IP address (like 203.0.113.7) or a range (like 203.0.113.0/24)") from None
            if net.num_addresses > 2 ** 16:
                raise ValueError(f"{raw} is too big a range; block countries instead")
            out.append(str(net))
        return sorted(set(out))

    @field_validator("countries")
    @classmethod
    def _countries(cls, v: list[str]) -> list[str]:
        codes = sorted({c.strip().upper() for c in v if c.strip()})
        bad = [c for c in codes if len(c) != 2 or not c.isalpha()]
        if bad:
            raise ValueError(f"Use two-letter country codes (like US or CA), not {', '.join(bad)}")
        return codes


class EventOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    ip: str
    rule: str
    label: str = ""
    path: str
    count: int
    last_at: datetime

    @field_validator("ip", mode="before")
    @classmethod
    def _text(cls, v: object) -> str:
        return str(v)


class ProtectionOut(BaseModel):
    available: bool  # on Pro or Premium
    rules: Rules
    countries_work: bool  # KIKI can tell visitors' countries (it does once it runs behind Cloudflare)
    your_ip: str
    stopped_7d: int
    events: list[EventOut]


def _load(session: Session, business_id: uuid.UUID) -> Rules:
    row = session.get(StoreProtection, business_id)
    if row is None:
        return Rules()
    return Rules.model_validate({"enabled": row.enabled, "blocked_ips": row.blocked_ips, "countries_mode": row.countries_mode,
                                 "countries": row.countries, "strict_checkout": row.strict_checkout})


@router.get("/businesses/{business_id}/protection", response_model=ProtectionOut)
def get_protection(business_id: uuid.UUID, request: Request, user: CurrentUser, session: SessionDep) -> ProtectionOut:
    require_member(session, user, business_id, "admin")
    business = session.get(Business, business_id)
    since = datetime.now(UTC) - timedelta(days=7)
    events = [EventOut.model_validate(e) for e in session.scalars(
        select(FirewallEvent).where(FirewallEvent.business_id == business_id).order_by(FirewallEvent.last_at.desc()).limit(50))]
    for e in events:
        e.label = firewall.LABELS.get(e.rule, e.rule)
    stopped = session.scalar(select(func.coalesce(func.sum(FirewallEvent.count), 0)).where(
        FirewallEvent.business_id == business_id, FirewallEvent.last_at > since)) or 0
    return ProtectionOut(available=bool(business and billing.protection_allowed(business)), rules=_load(session, business_id),
                         countries_work=get_settings().firewall_trust == "cloudflare", your_ip=firewall.client_ip(request),
                         stopped_7d=int(stopped), events=events)


class RulesIn(Rules):
    confirm_self: bool = False  # the block list includes your own IP and you mean it


@router.put("/businesses/{business_id}/protection", response_model=ProtectionOut)
def put_protection(business_id: uuid.UUID, data: RulesIn, request: Request, user: CurrentUser, session: SessionDep) -> ProtectionOut:
    require_member(session, user, business_id, "admin")
    business = session.get(Business, business_id)
    if business is None or not billing.protection_allowed(business):
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Advanced protection comes with the Pro and Premium plans")
    if data.countries_mode == "allow_only" and not data.countries:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, "Pick at least one country to allow, or nobody could shop")
    mine = firewall.client_ip(request)
    try:
        me = ipaddress.ip_address(mine)
        yours = any(me in ipaddress.ip_network(n) for n in data.blocked_ips)
    except ValueError:
        yours = False
    if yours and not data.confirm_self:
        raise HTTPException(status.HTTP_409_CONFLICT, f"That list includes your own IP ({mine}), so you couldn't use your store.")
    row = session.get(StoreProtection, business_id) or StoreProtection(business_id=business_id)
    row.enabled, row.blocked_ips, row.countries_mode = data.enabled, data.blocked_ips, data.countries_mode
    row.countries, row.strict_checkout = data.countries, data.strict_checkout
    row.updated_by, row.updated_at = user.email, datetime.now(UTC)
    session.add(row)
    session.commit()
    firewall.forget_store(str(business_id))
    return get_protection(business_id, request, user, session)
