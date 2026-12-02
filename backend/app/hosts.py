"""Which business owns the web address a visitor opened."""

from fastapi import HTTPException, status
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.db import use_tenant
from app.models import Business, BusinessModule, Domain


def business_for_host(session: Session, host: str) -> tuple[Business, str]:
    """Finds the active business at this address and switches the request to it,
    so from here on the request can only see that one business's data."""
    hostname = host.lower().split(":")[0].rstrip(".")
    domain = session.scalar(select(Domain).where(Domain.hostname == hostname, Domain.verified))
    if domain is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "No site at this address")
    use_tenant(session, business_id=domain.business_id)
    business = session.get(Business, domain.business_id)
    if business is None or business.status != "active":
        raise HTTPException(status.HTTP_404_NOT_FOUND, "No site at this address")
    return business, hostname


NOT_ON = {"products": "This store doesn't sell online yet", "bookings": "This business doesn't take bookings online yet"}


def require_module(session: Session, business: Business, module: str) -> None:
    """Store pages for a tool only work while the business has that tool switched on."""
    on = session.scalar(
        select(BusinessModule.enabled).where(BusinessModule.business_id == business.id, BusinessModule.module == module)
    )
    if not on:
        raise HTTPException(status.HTTP_404_NOT_FOUND, NOT_ON.get(module, "This isn't available"))
