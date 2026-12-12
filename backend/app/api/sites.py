"""A business's websites: read, save the design, publish."""

import uuid
from datetime import UTC, datetime
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import select
from sqlalchemy.orm import Session

from app import billing
from app.auth import CurrentUser, require_member
from app.config import get_settings
from app.db import get_session
from app.designs import check_design
from app.models import Business, Site
from app.schemas import DesignUpdate, SiteOut

router = APIRouter(prefix="/businesses/{business_id}/sites", tags=["sites"])
SessionDep = Annotated[Session, Depends(get_session)]


def _get_site(session: Session, business_id: uuid.UUID, site_id: uuid.UUID) -> Site:
    site = session.scalar(select(Site).where(Site.id == site_id, Site.business_id == business_id))
    if site is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Site not found")
    return site


@router.get("", response_model=list[SiteOut])
def list_sites(business_id: uuid.UUID, user: CurrentUser, session: SessionDep) -> list[Site]:
    require_member(session, user, business_id)
    return list(session.scalars(select(Site).where(Site.business_id == business_id).order_by(Site.name)))


@router.get("/{site_id}", response_model=SiteOut)
def get_site(business_id: uuid.UUID, site_id: uuid.UUID, user: CurrentUser, session: SessionDep) -> Site:
    require_member(session, user, business_id)
    return _get_site(session, business_id, site_id)


@router.put("/{site_id}/design", response_model=SiteOut)
def save_design(
    business_id: uuid.UUID, site_id: uuid.UUID, data: DesignUpdate, user: CurrentUser, session: SessionDep
) -> Site:
    """Saves the working copy (KIKI Studio autosaves here). Visitors keep seeing the published version until
    you publish. Owners and admins; once Studio launches, only businesses with Studio access."""
    require_member(session, user, business_id, minimum_role="admin")
    business = session.get(Business, business_id)
    if get_settings().studio_live and not billing.has_studio(business):  # type: ignore[arg-type]
        raise HTTPException(status.HTTP_402_PAYMENT_REQUIRED, "Get KIKI Studio to design your site")
    check_design(data.design)
    site = _get_site(session, business_id, site_id)
    site.design = data.design
    session.commit()
    session.refresh(site)
    return site


@router.post("/{site_id}/publish", response_model=SiteOut)
def publish(business_id: uuid.UUID, site_id: uuid.UUID, user: CurrentUser, session: SessionDep) -> Site:
    """Makes the working copy live. Owners and admins only."""
    require_member(session, user, business_id, minimum_role="admin")
    site = _get_site(session, business_id, site_id)
    site.published_design = site.design
    site.published_at = datetime.now(UTC)
    session.commit()
    session.refresh(site)
    return site
