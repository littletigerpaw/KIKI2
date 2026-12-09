"""Hours & rules: the business's shared opening hours and closed days, and each module's own
hours (if it keeps its own) and rules. Shown as an "Hours & rules" tab on every module page."""

import uuid
from datetime import datetime
from typing import Annotated
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel, Field, field_validator
from sqlalchemy import delete, select
from sqlalchemy.orm import Session

from app import hours as module_hours
from app.api.bookings import ClosureIn, HoursIn
from app.auth import CurrentUser, require_member
from app.catalog import MODULES
from app.db import get_session
from app.models import Business, BusinessModule, Closure, OpeningHours

router = APIRouter(prefix="/businesses/{business_id}/hours", tags=["hours & rules"])
SessionDep = Annotated[Session, Depends(get_session)]


def _no_overlaps(hours: list[HoursIn]) -> list[HoursIn]:
    for day in range(7):
        periods = sorted((h.opens, h.closes) for h in hours if h.weekday == day)
        if any(a[1] > b[0] for a, b in zip(periods, periods[1:], strict=False)):
            raise ValueError("Opening hours on the same day overlap")
    return hours


class RuleOut(BaseModel):
    key: str
    label: str
    help: str
    unit: str
    value: int
    min: int
    max: int


class ModuleHours(BaseModel):
    module: str
    name: str
    enabled: bool
    timed: bool  # can keep its own hours
    own_hours: bool
    hours: list[HoursIn]  # its own (empty when it follows the business's)
    rules: list[RuleOut]


class HoursOut(BaseModel):
    timezone: str
    hours: list[HoursIn]
    closures: list[ClosureIn]
    modules: list[ModuleHours]


class SharedIn(BaseModel):
    timezone: str = Field(max_length=64)
    hours: list[HoursIn] = Field(max_length=50)
    closures: list[ClosureIn] = Field(default=[], max_length=200)

    @field_validator("timezone")
    @classmethod
    def _zone(cls, v: str) -> str:
        try:
            ZoneInfo(v)
        except (ZoneInfoNotFoundError, ValueError):
            raise ValueError("Unknown time zone") from None
        return v

    @field_validator("hours")
    @classmethod
    def _hours(cls, v: list[HoursIn]) -> list[HoursIn]:
        return _no_overlaps(v)


class ModuleIn(BaseModel):
    own_hours: bool = False
    hours: list[HoursIn] = Field(default=[], max_length=50)
    rules: dict[str, int] = {}

    @field_validator("hours")
    @classmethod
    def _hours(cls, v: list[HoursIn]) -> list[HoursIn]:
        return _no_overlaps(v)


def _hours_in(rows: list[OpeningHours]) -> list[HoursIn]:
    return [HoursIn(weekday=h.weekday, opens=h.opens, closes=h.closes) for h in rows]


def _out(session: Session, business: Business) -> HoursOut:
    today = datetime.now(ZoneInfo(business.timezone)).date()
    enabled = set(session.scalars(select(BusinessModule.module).where(BusinessModule.business_id == business.id, BusinessModule.enabled)))
    closures = session.scalars(select(Closure).where(Closure.business_id == business.id, Closure.day >= today).order_by(Closure.day))
    modules = []
    for key, name in MODULES.items():
        values = module_hours.rules(business, key)
        modules.append(ModuleHours(
            module=key, name=name, enabled=key in enabled, timed=key in module_hours.TIMED, own_hours=module_hours.own_hours(business, key),
            hours=_hours_in(module_hours.weekly(session, business.id, key)) if key in module_hours.TIMED else [],
            rules=[RuleOut(key=r.key, label=r.label, help=r.help, unit=r.unit, value=values[r.key], min=r.lo, max=r.hi) for r in module_hours.RULES.get(key, [])],
        ))
    return HoursOut(timezone=business.timezone, hours=_hours_in(module_hours.weekly(session, business.id, "")),
                    closures=[ClosureIn(day=c.day, reason=c.reason) for c in closures], modules=modules)


def _business(session: Session, business_id: uuid.UUID) -> Business:
    business = session.get(Business, business_id)
    assert business is not None
    return business


@router.get("", response_model=HoursOut)
def get_hours(business_id: uuid.UUID, user: CurrentUser, session: SessionDep) -> HoursOut:
    require_member(session, user, business_id)
    return _out(session, _business(session, business_id))


@router.put("", response_model=HoursOut)
def save_shared(business_id: uuid.UUID, data: SharedIn, user: CurrentUser, session: SessionDep) -> HoursOut:
    """The business's opening hours, time zone and upcoming closed days (every module)."""
    require_member(session, user, business_id, minimum_role="admin")
    business = _business(session, business_id)
    business.timezone = data.timezone
    session.execute(delete(OpeningHours).where(OpeningHours.business_id == business_id, OpeningHours.scope == ""))
    session.add_all(OpeningHours(business_id=business_id, scope="", **h.model_dump()) for h in data.hours)
    today = datetime.now(ZoneInfo(data.timezone)).date()
    session.execute(delete(Closure).where(Closure.business_id == business_id, Closure.day >= today))
    for c in {c.day: c for c in data.closures if c.day >= today}.values():
        session.add(Closure(business_id=business_id, day=c.day, reason=c.reason))
    session.commit()
    return _out(session, business)


@router.put("/{module}", response_model=HoursOut)
def save_module(business_id: uuid.UUID, module: str, data: ModuleIn, user: CurrentUser, session: SessionDep) -> HoursOut:
    """One module's rules, and whether it keeps its own hours (and what they are)."""
    require_member(session, user, business_id, minimum_role="admin")
    if module not in MODULES:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Unknown module")
    specs = {r.key: r for r in module_hours.RULES.get(module, [])}
    for key, value in data.rules.items():
        spec = specs.get(key)
        if spec is None:
            raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, f"Unknown rule: {key}")
        if not spec.lo <= value <= spec.hi:
            raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, f"{spec.label} must be between {spec.lo} and {spec.hi} {spec.unit}")
    timed = module in module_hours.TIMED
    if data.own_hours and not timed:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, "This module follows the business's opening hours")
    business = _business(session, business_id)
    module_hours.save_rules(business, module, data.own_hours if timed else None, data.rules)
    if timed:
        session.execute(delete(OpeningHours).where(OpeningHours.business_id == business_id, OpeningHours.scope == module))
        if data.own_hours:
            session.add_all(OpeningHours(business_id=business_id, scope=module, **h.model_dump()) for h in data.hours)
    session.commit()
    return _out(session, business)
