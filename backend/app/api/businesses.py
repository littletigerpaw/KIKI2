"""Creating and managing businesses (tenants)."""

import uuid
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import delete, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app import billing
from app.auth import CurrentUser, require_member
from app import starters
from app.catalog import DEFAULT_MODULES, MODULES, RESERVED_SLUGS
from app.config import get_settings
from app.db import get_session, use_tenant
from app.designs import starter_design
from app.models import Business, BusinessModule, Domain, Membership, Site
from app.schemas import BusinessCreate, BusinessDetail, BusinessUpdate, DomainOut, ModulesUpdate, ModuleState

router = APIRouter(prefix="/businesses", tags=["businesses"])
SessionDep = Annotated[Session, Depends(get_session)]


def _modules(session: Session, business_id: uuid.UUID) -> list[ModuleState]:
    enabled = set(
        session.scalars(
            select(BusinessModule.module).where(BusinessModule.business_id == business_id, BusinessModule.enabled)
        )
    )
    return [ModuleState(module=key, label=label, enabled=key in enabled) for key, label in MODULES.items()]


def _detail(session: Session, business: Business, role: str, workspace: str = "both") -> BusinessDetail:
    domains = session.scalars(
        select(Domain).where(Domain.business_id == business.id).order_by(Domain.is_primary.desc(), Domain.hostname)
    )
    return BusinessDetail.model_validate(
        {
            "id": business.id,
            "name": business.name,
            "slug": business.slug,
            "industry": business.industry,
            "plan": business.plan,
            "status": business.status,
            "timezone": business.timezone,
            "created_at": business.created_at,
            "role": role,
            "workspace": workspace if role == "staff" else "both",
            "in_store": billing.in_store_allowed(business),
            "suspended_reason": business.suspended_reason,
            "modules": _modules(session, business.id),
            "domains": [DomainOut.model_validate(d) for d in domains],
        }
    )


@router.post("", status_code=status.HTTP_201_CREATED, response_model=BusinessDetail)
def create_business(data: BusinessCreate, user: CurrentUser, session: SessionDep) -> BusinessDetail:
    """Creates a business with the signed-in user as owner, its starter modules,
    its free web address and a starter website."""
    if data.slug in RESERVED_SLUGS:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, "That address is reserved. Please choose another.")

    hostname = f"{data.slug}.{get_settings().platform_domain}"
    business_id = uuid.uuid4()
    # Row-level security: a new business may only be inserted as the request's current business.
    use_tenant(session, business_id=business_id)

    business = Business(id=business_id, name=data.name.strip(), slug=data.slug, industry=data.industry, plan="starter", status="active")
    session.add(business)
    try:
        session.flush()  # sends the business row first, so the rows below can reference it
    except IntegrityError:
        session.rollback()
        raise HTTPException(status.HTTP_409_CONFLICT, "That address is already taken. Please choose another.") from None

    session.add_all(
        [
            Membership(business_id=business_id, user_id=user.id, role="owner"),
            *[BusinessModule(business_id=business_id, module=m, enabled=True) for m in DEFAULT_MODULES[data.industry]],
            Domain(business_id=business_id, hostname=hostname, kind="subdomain", verified=True, is_primary=True),
            Site(business_id=business_id, name=f"{business.name} website", design=starter_design(business.name, data.industry)),
        ]
    )
    starters.seed(session, business_id, business.name, data.industry, data.style, business.timezone or "America/Chicago")
    session.commit()
    return _detail(session, business, "owner")


@router.get("/{business_id}", response_model=BusinessDetail)
def get_business(business_id: uuid.UUID, user: CurrentUser, session: SessionDep) -> BusinessDetail:
    membership = require_member(session, user, business_id)
    business = session.get(Business, business_id)
    if business is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Business not found")
    detail = _detail(session, business, membership.role, membership.workspace)
    detail.support_until = getattr(membership, "support_until", None)
    return detail


@router.patch("/{business_id}", response_model=BusinessDetail)
def update_business(business_id: uuid.UUID, data: BusinessUpdate, user: CurrentUser, session: SessionDep) -> BusinessDetail:
    """Renames the business. Owners and admins only. (Its web address stays the same.)"""
    membership = require_member(session, user, business_id, minimum_role="admin")
    business = session.get(Business, business_id)
    if business is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Business not found")
    business.name = data.name.strip()
    session.commit()
    return _detail(session, business, membership.role)


@router.put("/{business_id}/modules", response_model=list[ModuleState])
def set_modules(business_id: uuid.UUID, data: ModulesUpdate, user: CurrentUser, session: SessionDep) -> list[ModuleState]:
    """Switches industry tools on or off. Owners and admins only."""
    require_member(session, user, business_id, minimum_role="admin")
    session.execute(delete(BusinessModule).where(BusinessModule.business_id == business_id))
    session.add_all(BusinessModule(business_id=business_id, module=m, enabled=True) for m in sorted(set(data.enabled)))
    session.commit()
    return _modules(session, business_id)
