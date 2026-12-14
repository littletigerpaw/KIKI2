"""KIKI Studio A/B tests: visitors' browsers count a view when a test is on the page and a goal once per visitor
(the counts are anonymous: no cookies or personal data, just two numbers per version). Only tests on the business's
published site are counted. Owners and admins see the results in Studio."""

import json
import re
import uuid
from typing import Annotated, Literal

from fastapi import APIRouter, Depends, HTTPException, Query, Request, status
from pydantic import BaseModel, Field, ValidationError
from sqlalchemy import delete, select
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.orm import Session

from app.auth import CurrentUser, require_member
from app.db import get_session
from app.hosts import business_for_host
from app.models import AbStat, Site

router = APIRouter(tags=["ab tests"])
SessionDep = Annotated[Session, Depends(get_session)]
HostQuery = Annotated[str, Query(max_length=253)]


class Event(BaseModel):
    exp: str = Field(max_length=40, pattern=r"^[A-Za-z0-9_-]+$")
    variant: Literal["a", "b"]
    event: Literal["view", "convert"]


def _live_tests(session: Session, business_id: uuid.UUID) -> set[str]:
    site = session.scalar(select(Site).where(Site.business_id == business_id, Site.published_design.is_not(None))
                          .order_by(Site.published_at.desc()).limit(1))
    tests = ((site.published_design or {}).get("experiments") or []) if site else []
    return {re.sub(r"[^A-Za-z0-9_-]", "", str(t.get("id", ""))) for t in tests if isinstance(t, dict)}


@router.post("/shop/ab", status_code=status.HTTP_204_NO_CONTENT)
async def count(request: Request, session: SessionDep, host: HostQuery) -> None:
    """A view or a goal from a visitor's browser (sent as text/plain JSON, so browsers send it without asking first)."""
    body = await request.body()
    if len(body) > 500:
        raise HTTPException(status.HTTP_413_CONTENT_TOO_LARGE, "Too big")
    try:
        data = Event.model_validate(json.loads(body or b"{}"))
    except (ValueError, ValidationError) as e:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, "Not a test event") from e
    business, _ = business_for_host(session, host)
    if data.exp not in _live_tests(session, business.id):
        return  # not a test on the published site: ignore quietly
    views, conversions = (1, 0) if data.event == "view" else (0, 1)
    session.execute(insert(AbStat).values(business_id=business.id, experiment=data.exp, variant=data.variant, views=views, conversions=conversions)
                    .on_conflict_do_update(index_elements=["business_id", "experiment", "variant"],
                                           set_={"views": AbStat.views + views, "conversions": AbStat.conversions + conversions}))
    session.commit()


@router.get("/businesses/{business_id}/ab")
def results(business_id: uuid.UUID, user: CurrentUser, session: SessionDep) -> dict:
    """Every test's counts: {test id: {a: {views, conversions}, b: {...}}}."""
    require_member(session, user, business_id, "admin")
    out: dict[str, dict] = {}
    for row in session.scalars(select(AbStat).where(AbStat.business_id == business_id)):
        out.setdefault(row.experiment, {"a": {"views": 0, "conversions": 0}, "b": {"views": 0, "conversions": 0}})
        out[row.experiment][row.variant] = {"views": row.views, "conversions": row.conversions}
    return out


@router.delete("/businesses/{business_id}/ab/{experiment}", status_code=status.HTTP_204_NO_CONTENT)
def reset(business_id: uuid.UUID, experiment: str, user: CurrentUser, session: SessionDep) -> None:
    """Starts a test's counts again."""
    require_member(session, user, business_id, "admin")
    session.execute(delete(AbStat).where(AbStat.business_id == business_id, AbStat.experiment == experiment))
    session.commit()
