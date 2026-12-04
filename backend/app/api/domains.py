"""A business's web addresses: its free <slug>.<KIKI domain> address, and a domain it already owns."""

import uuid
from datetime import datetime
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Query, Response, status
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app import domains, payments, vercel
from app.auth import CurrentUser, require_member
from app.config import get_settings
from app.db import get_session
from app.models import Business, Domain

router = APIRouter(tags=["domains"])
SessionDep = Annotated[Session, Depends(get_session)]


class RecordOut(BaseModel):
    type: str
    name: str
    value: str
    purpose: str


class DomainInfo(BaseModel):
    hostname: str
    kind: str  # subdomain (free KIKI address) | custom (a domain the business owns)
    verified: bool
    is_primary: bool
    problem: str | None
    checked_at: datetime | None
    url: str
    records: list[RecordOut]  # what to add at the domain provider (custom, not yet verified)


class DomainIn(BaseModel):
    hostname: str = Field(min_length=3, max_length=300)


def _info(domain: Domain) -> DomainInfo:
    return DomainInfo(
        hostname=domain.hostname, kind=domain.kind, verified=domain.verified, is_primary=domain.is_primary, problem=domain.problem,
        checked_at=domain.checked_at, url=get_settings().storefront_url.format(host=domain.hostname),
        records=[RecordOut(**r.__dict__) for r in domains.records(domain)] if domain.kind == "custom" and not domain.verified else [],
    )


def _list(session: Session, business_id: uuid.UUID) -> list[DomainInfo]:
    found = session.scalars(select(Domain).where(Domain.business_id == business_id).order_by(Domain.is_primary.desc(), Domain.kind.desc(), Domain.hostname))
    return [_info(d) for d in found]


def _domain(session: Session, business_id: uuid.UUID, hostname: str) -> Domain:
    found = session.scalar(select(Domain).where(Domain.business_id == business_id, Domain.hostname == domains.clean(hostname)))
    if found is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Domain not found")
    return found


@router.get("/businesses/{business_id}/domains", response_model=list[DomainInfo])
def list_domains(business_id: uuid.UUID, user: CurrentUser, session: SessionDep) -> list[DomainInfo]:
    require_member(session, user, business_id, minimum_role="admin")
    return _list(session, business_id)


@router.post("/businesses/{business_id}/domains", status_code=status.HTTP_201_CREATED, response_model=DomainInfo)
def add_domain(business_id: uuid.UUID, data: DomainIn, user: CurrentUser, session: SessionDep) -> DomainInfo:
    """Starts connecting a domain: returns the DNS records to add. Owners and admins."""
    require_member(session, user, business_id, minimum_role="admin")
    host = domains.clean(data.hostname)
    if problem := domains.problem_with(host):
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, problem)
    count = len(session.scalars(select(Domain.id).where(Domain.business_id == business_id, Domain.kind == "custom")).all())
    if count >= get_settings().max_custom_domains:
        raise HTTPException(status.HTTP_409_CONFLICT, f"You can connect up to {get_settings().max_custom_domains} domains")
    if session.scalar(select(Domain.id).where(Domain.hostname == host)):
        raise HTTPException(status.HTTP_409_CONFLICT, f"{host} is already connected to a KIKI site")
    domain = Domain(business_id=business_id, hostname=host, kind="custom", verified=False, is_primary=False, verify_token=domains.new_token())
    try:
        domains.connect_own(domain)
    except vercel.VercelError as e:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, str(e)) from None
    session.add(domain)
    try:
        session.commit()
    except IntegrityError:
        session.rollback()
        raise HTTPException(status.HTTP_409_CONFLICT, f"{host} is already connected to a KIKI site") from None
    return _info(domain)


@router.post("/businesses/{business_id}/domains/{hostname}/check", response_model=DomainInfo)
def check_domain(business_id: uuid.UUID, hostname: str, user: CurrentUser, session: SessionDep) -> DomainInfo:
    """Looks up the DNS records now. Verified domains get Apple Pay / Google Pay registered."""
    require_member(session, user, business_id, minimum_role="admin")
    domain = _domain(session, business_id, hostname)
    if domain.kind == "custom" and domains.check(domain):
        business = session.get(Business, business_id)
        session.commit()
        if business is not None:
            payments.register_wallets(session, business)
    session.commit()
    return _info(domain)


@router.post("/businesses/{business_id}/domains/{hostname}/primary", response_model=list[DomainInfo])
def make_primary(business_id: uuid.UUID, hostname: str, user: CurrentUser, session: SessionDep) -> list[DomainInfo]:
    """The address used in emails and links. Only verified domains (the free one always works)."""
    require_member(session, user, business_id, minimum_role="admin")
    domain = _domain(session, business_id, hostname)
    if not domain.verified:
        raise HTTPException(status.HTTP_409_CONFLICT, "Verify the domain first")
    for d in session.scalars(select(Domain).where(Domain.business_id == business_id, Domain.is_primary)):
        d.is_primary = False
    session.flush()
    domain.is_primary = True
    session.commit()
    return _list(session, business_id)


@router.delete("/businesses/{business_id}/domains/{hostname}", status_code=status.HTTP_204_NO_CONTENT)
def remove_domain(business_id: uuid.UUID, hostname: str, user: CurrentUser, session: SessionDep) -> None:
    """Disconnects a custom domain (the free KIKI address stays). If it was the main address,
    the free address becomes the main one again."""
    require_member(session, user, business_id, minimum_role="admin")
    domain = _domain(session, business_id, hostname)
    if domain.kind != "custom":
        raise HTTPException(status.HTTP_409_CONFLICT, "Your free KIKI address can't be removed")
    if vercel.enabled():
        vercel.detach(domain.hostname)
    if domain.is_primary:
        free = session.scalar(select(Domain).where(Domain.business_id == business_id, Domain.kind == "subdomain"))
        if free is not None:
            free.is_primary = True
    session.delete(domain)
    session.commit()


@router.get("/domains/tls-allowed", status_code=status.HTTP_200_OK, include_in_schema=False)
def tls_allowed(session: SessionDep, domain: Annotated[str, Query(max_length=253)]) -> Response:
    """For the web server's on-demand HTTPS (e.g. Caddy `ask`): 200 only for verified addresses,
    so certificates are never requested for random names pointed at KIKI."""
    host = domains.clean(domain)
    platform = get_settings().platform_domain
    if host.endswith("." + platform) or session.scalar(select(Domain.id).where(Domain.hostname == host, Domain.verified)):
        return Response(status_code=status.HTTP_200_OK)
    return Response(status_code=status.HTTP_404_NOT_FOUND)
