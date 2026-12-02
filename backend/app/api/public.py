"""Public endpoints for storefronts. No sign-in: these serve what visitors see."""

from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.db import get_session
from app.hosts import business_for_host
from app.models import BusinessModule, Site
from app.schemas import PublicBusiness, PublicSite

router = APIRouter(prefix="/public", tags=["public"])
SessionDep = Annotated[Session, Depends(get_session)]
HostQuery = Annotated[str, Query(max_length=253, description="The address the visitor opened")]

DEFAULT_COLOR = "#4f46e5"


@router.get("/site", response_model=PublicSite)
def site_for_host(session: SessionDep, host: HostQuery) -> PublicSite:
    """Finds which business owns this address and returns its published site."""
    business, hostname = business_for_host(session, host)
    site = session.scalar(
        select(Site)
        .where(Site.business_id == business.id, Site.published_design.is_not(None))
        .order_by(Site.published_at.desc())
        .limit(1)
    )
    if site is None or site.published_at is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "This site is not published yet")
    return PublicSite(
        business_name=business.name, hostname=hostname, design=site.published_design or {}, published_at=site.published_at
    )


@router.get("/business", response_model=PublicBusiness)
def business_at_host(session: SessionDep, host: HostQuery) -> PublicBusiness:
    """The store's name and color, for its sign-in and account pages (works before publishing)."""
    business, hostname = business_for_host(session, host)
    site = session.scalar(select(Site).where(Site.business_id == business.id).order_by(Site.name).limit(1))
    design = (site.published_design or site.design) if site else {}
    color = (design.get("theme") or {}).get("primaryColor")
    sells_online = bool(
        session.scalar(
            select(BusinessModule.enabled).where(
                BusinessModule.business_id == business.id, BusinessModule.module == "products"
            )
        )
    )
    return PublicBusiness(
        id=business.id,
        name=business.name,
        industry=business.industry,
        hostname=hostname,
        primary_color=color if isinstance(color, str) else DEFAULT_COLOR,
        sells_online=sells_online,
    )
