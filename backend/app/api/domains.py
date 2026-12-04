"""A business's web addresses: its free KIKI address and its own custom domains."""

import uuid
from datetime import datetime
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Query, Response, status
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app import billing, domains, payments, vercel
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
    kind: str  # subdomain (free KIKI address) | custom
    source: str  # own (they already had it) | kiki (KIKI bought it for them)
    purchase_status: str | None  # pending | active | failed | test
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
        hostname=domain.hostname, kind=domain.kind, source=domain.source, purchase_status=domain.purchase_status, verified=domain.verified, is_primary=domain.is_primary, problem=domain.problem,
        checked_at=domain.checked_at, url=get_settings().storefront_url.format(host=domain.hostname),
        records=[RecordOut(**r.__dict__) for r in domains.records(domain)] if domain.kind == "custom" and domain.source == "own" and not domain.verified else [],
    )


def _list(session: Session, business_id: uuid.UUID) -> list[DomainInfo]:
    _advance(session, business_id)
    found = session.scalars(select(Domain).where(Domain.business_id == business_id).order_by(Domain.is_primary.desc(), Domain.kind.desc(), Domain.hostname))
    return [_info(d) for d in found]


def _domain(session: Session, business_id: uuid.UUID, hostname: str) -> Domain:
    found = session.scalar(select(Domain).where(Domain.business_id == business_id, Domain.hostname == domains.clean(hostname)))
    if found is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Domain not found")
    return found


def _advance(session: Session, business_id: uuid.UUID) -> None:
    """Domains being bought: once registered they go live and become the main address."""
    pending = list(session.scalars(select(Domain).where(Domain.business_id == business_id, Domain.purchase_status == "pending")))
    ready = [d for d in pending if domains.advance(d)]
    if pending:
        session.commit()
    for d in ready:
        _go_live(session, business_id, d)


def _go_live(session: Session, business_id: uuid.UUID, domain: Domain) -> None:
    """A new real domain becomes the main address (unless they already chose another real one)."""
    current = session.scalar(select(Domain).where(Domain.business_id == business_id, Domain.is_primary))
    if current is None or current.kind == "subdomain":
        if current is not None:
            current.is_primary = False
            session.flush()
        domain.is_primary = True
    session.commit()
    business = session.get(Business, business_id)
    if business is not None:
        payments.register_wallets(session, business)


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


# ---------- Getting a domain through KIKI ----------

class Offer(BaseModel):
    domain: str
    available: bool
    price_cents: int | None
    renewal_cents: int | None
    included: bool  # free with the plan


class Search(BaseModel):
    included_left: bool  # the business hasn't used its included domain yet
    results: list[Offer]


class Contact(BaseModel):
    """The domain's registered owner (the business), as registries require."""

    first_name: str = Field(min_length=1, max_length=60, pattern=r"^\S(.*\S)?$")
    last_name: str = Field(min_length=1, max_length=60, pattern=r"^\S(.*\S)?$")
    company_name: str | None = Field(default=None, max_length=120)
    email: str = Field(max_length=254, pattern=r"^[^@\s]+@[^@\s]+\.[^@\s]+$")
    phone: str = Field(description="With country code, e.g. +1.5125550100", pattern=r"^\+[1-9]\d{0,2}\.?\d{6,14}$")
    address1: str = Field(min_length=1, max_length=120)
    address2: str | None = Field(default=None, max_length=120)
    city: str = Field(min_length=1, max_length=80)
    state: str = Field(min_length=1, max_length=80)
    zip: str = Field(min_length=2, max_length=20)
    country: str = Field(pattern=r"^[A-Z]{2}$", description="Two letters, e.g. US")


class GetDomainIn(BaseModel):
    domain: str = Field(min_length=4, max_length=253)
    contact: Contact


def _used_included(session: Session, business_id: uuid.UUID) -> bool:
    return session.scalar(select(Domain.id).where(Domain.business_id == business_id, Domain.source == "kiki",
                                                  Domain.purchase_status.in_(["pending", "active", "test"])).limit(1)) is not None


@router.get("/businesses/{business_id}/domains/search", response_model=Search)
def search_domains(business_id: uuid.UUID, user: CurrentUser, session: SessionDep, q: Annotated[str, Query(min_length=2, max_length=100)]) -> Search:
    """Domain ideas for what the owner typed, with prices and which are included in their plan."""
    require_member(session, user, business_id, minimum_role="admin")
    used = _used_included(session, business_id)
    try:
        offers = vercel.search(domains.suggest(q))
    except vercel.VercelError as e:
        raise HTTPException(status.HTTP_502_BAD_GATEWAY, str(e)) from None
    results = [Offer(domain=o.domain, available=o.available, price_cents=o.price_cents, renewal_cents=o.renewal_cents, included=domains.included(o, used)) for o in offers]
    results.sort(key=lambda o: (not o.included, not o.available))
    return Search(included_left=not used, results=results)


@router.post("/businesses/{business_id}/domains/get", status_code=status.HTTP_201_CREATED, response_model=DomainInfo)
def get_domain(business_id: uuid.UUID, data: GetDomainIn, user: CurrentUser, session: SessionDep) -> DomainInfo:
    """Gets the business its included domain: KIKI registers it in the business's name, connects it
    and turns on HTTPS. Owners only; needs a KIKI plan."""
    require_member(session, user, business_id, minimum_role="owner")
    business = session.get(Business, business_id)
    assert business is not None
    if get_settings().app_env == "production" and business.subscription_status not in billing.ACTIVE:
        raise HTTPException(status.HTTP_402_PAYMENT_REQUIRED, "Choose a KIKI plan first: a domain is included with every plan")
    if _used_included(session, business_id):
        raise HTTPException(status.HTTP_409_CONFLICT, "You've already used the domain included with your plan")
    host = domains.clean(data.domain).removeprefix("www.")
    if problem := domains.problem_with(host):
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, problem)
    try:
        offer = next(iter(vercel.search([host])), None)
    except vercel.VercelError as e:
        raise HTTPException(status.HTTP_502_BAD_GATEWAY, str(e)) from None
    if offer is None or not offer.available:
        raise HTTPException(status.HTTP_409_CONFLICT, f"{host} isn't available")
    if not domains.included(offer, already_used=False):
        raise HTTPException(status.HTTP_409_CONFLICT, "That domain isn't included in your plan. Pick one marked Included.")
    domain = Domain(business_id=business_id, hostname=host, kind="custom", source="kiki", verified=False, is_primary=False,
                    price_cents=offer.price_cents, renewal_cents=offer.renewal_cents)
    c = data.contact
    contact = {k: v for k, v in {
        "firstName": c.first_name, "lastName": c.last_name, "companyName": c.company_name or business.name, "email": c.email,
        "phone": c.phone, "address1": c.address1, "address2": c.address2, "city": c.city, "state": c.state, "zip": c.zip, "country": c.country,
    }.items() if v}
    try:
        domains.purchase(domain, contact)
    except vercel.VercelError as e:
        raise HTTPException(status.HTTP_502_BAD_GATEWAY, str(e)) from None
    session.add(domain)
    try:
        session.commit()
    except IntegrityError:
        session.rollback()
        raise HTTPException(status.HTTP_409_CONFLICT, f"{host} is already connected to a KIKI site") from None
    if domain.verified:  # test mode: ready straight away
        _go_live(session, business_id, domain)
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
        vercel.detach(domain.hostname)  # a domain KIKI bought stays registered to the business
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
