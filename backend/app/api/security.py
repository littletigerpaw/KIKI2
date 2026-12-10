"""KIKI admin -> Security: what the firewall stopped, the block list, and the firewall's switches."""

import ipaddress
import uuid
from datetime import UTC, datetime, timedelta

from fastapi import APIRouter, HTTPException, Request, status
from pydantic import BaseModel, ConfigDict, Field, field_validator
from sqlalchemy import func, select

from app import firewall
from app.api.admin import AdminUser, PersonAdmin, SessionDep, log
from app.api.bot import _get, _put
from app.models import FirewallBlock, FirewallEvent

router = APIRouter(prefix="/admin/security", tags=["platform admin"])


class FirewallSettings(BaseModel):
    enabled: bool = True
    auto_block: bool = True  # block IPs that keep going over the limits
    auto_block_after: int = Field(default=20, ge=3, le=10000)  # ...this many times within an hour
    auto_block_minutes: int = Field(default=60, ge=5, le=10080)  # ...for this long


class BlockOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    network: str
    reason: str
    created_by: str
    created_at: datetime
    expires_at: datetime | None
    removed_at: datetime | None

    @field_validator("network", mode="before")
    @classmethod
    def _text(cls, v: object) -> str:
        return str(v)


class EventOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    ip: str
    rule: str
    label: str = ""
    path: str
    count: int
    first_at: datetime
    last_at: datetime

    @field_validator("ip", mode="before")
    @classmethod
    def _text(cls, v: object) -> str:
        return str(v)


class Rule(BaseModel):
    name: str
    label: str
    limit: int
    seconds: int


class Overview(BaseModel):
    settings: FirewallSettings
    your_ip: str  # so you don't block yourself
    stopped_24h: int  # requests limited or blocked in the last day
    blocks: list[BlockOut]  # active ones
    events: list[EventOut]  # the latest, grouped per IP and rule
    rules: list[Rule]


@router.get("", response_model=Overview)
def overview(request: Request, _: AdminUser, session: SessionDep) -> Overview:
    now = datetime.now(UTC)
    blocks = session.scalars(select(FirewallBlock).where(
        FirewallBlock.removed_at.is_(None), (FirewallBlock.expires_at.is_(None)) | (FirewallBlock.expires_at > now)
    ).order_by(FirewallBlock.created_at.desc()))
    events = [EventOut.model_validate(e) for e in session.scalars(select(FirewallEvent).order_by(FirewallEvent.last_at.desc()).limit(100))]
    for e in events:
        e.label = firewall.LABELS.get(e.rule, e.rule)
    stopped = session.scalar(select(func.coalesce(func.sum(FirewallEvent.count), 0)).where(FirewallEvent.last_at > now - timedelta(days=1))) or 0
    rules = [Rule(name=r.name, label=r.label, limit=r.limit, seconds=r.seconds) for r in [*firewall.RULES, firewall.FAILED_SIGN_IN]]
    return Overview(settings=FirewallSettings.model_validate(_get(session, "firewall") or {}), your_ip=firewall.client_ip(request),
                    stopped_24h=int(stopped), blocks=[BlockOut.model_validate(b) for b in blocks], events=events, rules=rules)


@router.put("/settings", response_model=FirewallSettings)
def put_settings(data: FirewallSettings, admin: PersonAdmin, session: SessionDep) -> FirewallSettings:
    _put(session, "firewall", data.model_dump(), admin.who)
    log(session, admin, "firewall.settings", None, ", ".join(f"{k}: {v}" for k, v in data.model_dump().items()))
    session.commit()
    firewall.reset()
    return data


class BlockIn(BaseModel):
    network: str = Field(min_length=2, max_length=50)  # an IP (203.0.113.7) or a range (203.0.113.0/24)
    reason: str = Field(min_length=3, max_length=300)
    minutes: int | None = Field(default=None, ge=5, le=525600)  # null = until removed
    confirm_self: bool = False  # it includes your own IP and you really mean it

    @field_validator("network")
    @classmethod
    def _valid(cls, v: str) -> str:
        try:
            net = ipaddress.ip_network(v.strip(), strict=False)
        except ValueError:
            raise ValueError("Enter an IP address like 203.0.113.7 or a range like 203.0.113.0/24") from None
        if net.num_addresses > 2 ** 24 or (net.version == 6 and net.prefixlen < 32):
            raise ValueError("That range is too big to block here; use Cloudflare for country or provider blocks")
        return str(net)


@router.post("/blocks", response_model=BlockOut, status_code=status.HTTP_201_CREATED)
def block(data: BlockIn, request: Request, admin: AdminUser, session: SessionDep) -> FirewallBlock:
    """Blocks an IP or range from the whole API (and so every store and dashboard)."""
    mine = firewall.client_ip(request)
    try:
        yours = ipaddress.ip_address(mine) in ipaddress.ip_network(data.network)
    except ValueError:
        yours = False
    if yours and not data.confirm_self:
        raise HTTPException(status.HTTP_409_CONFLICT, f"That includes your own IP ({mine}), so you'd lock yourself out.")
    row = FirewallBlock(network=data.network, reason=data.reason.strip(), created_by=admin.who,
                        expires_at=datetime.now(UTC) + timedelta(minutes=data.minutes) if data.minutes else None)
    session.add(row)
    log(session, admin, "firewall.block", data.network, data.reason.strip())
    session.commit()
    firewall.reset()
    return row


@router.delete("/blocks/{block_id}", status_code=status.HTTP_204_NO_CONTENT)
def unblock(block_id: uuid.UUID, admin: AdminUser, session: SessionDep) -> None:
    row = session.get(FirewallBlock, block_id)
    if row is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Block not found")
    if row.removed_at is None:
        row.removed_at = datetime.now(UTC)
        log(session, admin, "firewall.unblock", str(row.network))
        session.commit()
        firewall.reset()
