"""Public endpoints for storefronts. No sign-in: these serve what visitors see."""

from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.db import get_session, use_tenant
from app.models import Business, Domain, Site
from app.schemas import PublicSite

router = APIRouter(prefix="/public", tags=["public"])


@router.get("/site", response_model=PublicSite)
def site_for_host(
    session: Annotated[Session, Depends(get_session)],
    host: Annotated[str, Query(max_length=253, description="The address the visitor opened")],
) -> PublicSite:
    """Finds which business owns this address and returns its published site."""
    hostname = host.lower().split(":")[0].rstrip(".")
    domain = session.scalar(select(Domain).where(Domain.hostname == hostname, Domain.verified))
    if domain is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "No site at this address")

    # From here on, the request can only see this one business's data.
    use_tenant(session, business_id=domain.business_id)
    business = session.get(Business, domain.business_id)
    site = session.scalar(
        select(Site)
        .where(Site.business_id == domain.business_id, Site.published_design.is_not(None))
        .order_by(Site.published_at.desc())
        .limit(1)
    )
    if business is None or business.status != "active" or site is None or site.published_at is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "This site is not published yet")
    return PublicSite(
        business_name=business.name, hostname=hostname, design=site.published_design or {}, published_at=site.published_at
    )
