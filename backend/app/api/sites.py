"""A business's websites: read, save the design, publish."""

import uuid
from datetime import UTC, datetime
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel, ConfigDict, Field
from sqlalchemy import select
from sqlalchemy.orm import Session

from app import billing
from app.auth import CurrentUser, require_member
from app.config import get_settings
from app.db import get_session
from app.designs import check_design
from app import page_locks as page_locks_mod
from app.models import Business, PageLock, Site, SiteVersion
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
    # Keep this version (the last KEEP_VERSIONS) so it can be brought back later
    session.add(SiteVersion(business_id=business_id, site_id=site.id, design=site.design, published_by=user.email))
    session.flush()
    old = session.scalars(select(SiteVersion.id).where(SiteVersion.site_id == site.id, SiteVersion.kind == "publish")
                          .order_by(SiteVersion.created_at.desc()).offset(KEEP_VERSIONS))
    for vid in list(old):
        session.delete(session.get(SiteVersion, vid))
    session.commit()
    session.refresh(site)
    return site


KEEP_VERSIONS = 50
KEEP_CHECKPOINTS = 30


class VersionOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    published_by: str | None
    created_at: datetime
    pages: int = 0
    live: bool = False  # what visitors see now
    kind: str = "publish"  # publish | checkpoint
    label: str | None = None


@router.get("/{site_id}/versions", response_model=list[VersionOut])
def versions(business_id: uuid.UUID, site_id: uuid.UUID, user: CurrentUser, session: SessionDep) -> list[VersionOut]:
    """Published versions and saved checkpoints, newest first."""
    require_member(session, user, business_id, minimum_role="admin")
    site = _get_site(session, business_id, site_id)
    rows = list(session.scalars(select(SiteVersion).where(SiteVersion.site_id == site.id).order_by(SiteVersion.created_at.desc())))
    newest_publish = next((v.id for v in rows if v.kind == "publish"), None)
    return [VersionOut(id=v.id, published_by=v.published_by, created_at=v.created_at, pages=len(v.design.get("pages") or []),
                       live=(v.id == newest_publish and v.design == site.published_design), kind=v.kind, label=v.label) for v in rows]


class CheckpointIn(BaseModel):
    label: str = Field(min_length=1, max_length=80)


@router.post("/{site_id}/versions", response_model=VersionOut, status_code=status.HTTP_201_CREATED)
def checkpoint(business_id: uuid.UUID, site_id: uuid.UUID, data: CheckpointIn, user: CurrentUser, session: SessionDep) -> VersionOut:
    """Saves the working copy as a named checkpoint (nothing changes for visitors). The last 30 are kept."""
    require_member(session, user, business_id, minimum_role="admin")
    site = _get_site(session, business_id, site_id)
    v = SiteVersion(business_id=business_id, site_id=site.id, design=site.design, published_by=user.email, kind="checkpoint", label=data.label.strip())
    session.add(v)
    session.flush()
    old = session.scalars(select(SiteVersion.id).where(SiteVersion.site_id == site.id, SiteVersion.kind == "checkpoint")
                          .order_by(SiteVersion.created_at.desc()).offset(KEEP_CHECKPOINTS))
    for vid in list(old):
        session.delete(session.get(SiteVersion, vid))
    session.commit()
    session.refresh(v)
    return VersionOut(id=v.id, published_by=v.published_by, created_at=v.created_at, pages=len(v.design.get("pages") or []), kind=v.kind, label=v.label)


@router.get("/{site_id}/versions/{version_id}")
def version_design(business_id: uuid.UUID, site_id: uuid.UUID, version_id: uuid.UUID, user: CurrentUser, session: SessionDep) -> dict:
    """One version's design, to look at and compare in KIKI Studio."""
    require_member(session, user, business_id, minimum_role="admin")
    site = _get_site(session, business_id, site_id)
    version = session.scalar(select(SiteVersion).where(SiteVersion.id == version_id, SiteVersion.site_id == site.id))
    if version is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Version not found")
    return {"id": str(version.id), "design": version.design}


@router.post("/{site_id}/versions/{version_id}/restore", response_model=SiteOut)
def restore(business_id: uuid.UUID, site_id: uuid.UUID, version_id: uuid.UUID, user: CurrentUser, session: SessionDep) -> Site:
    """Brings an earlier version back into the editor (visitors see no change until it's published)."""
    require_member(session, user, business_id, minimum_role="admin")
    site = _get_site(session, business_id, site_id)
    version = session.scalar(select(SiteVersion).where(SiteVersion.id == version_id, SiteVersion.site_id == site.id))
    if version is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Version not found")
    site.design = version.design
    session.commit()
    session.refresh(site)
    return site


# ---------- Password-protected pages ----------
class PasswordIn(BaseModel):
    model_config = ConfigDict(extra="forbid")
    password: str = Field(min_length=6, max_length=100)


@router.get("/{site_id}/locks")
def page_locks(business_id: uuid.UUID, site_id: uuid.UUID, user: CurrentUser, session: SessionDep) -> dict:
    """Which pages have a password set (never the passwords)."""
    require_member(session, user, business_id, minimum_role="admin")
    site = _get_site(session, business_id, site_id)
    return {"pages": sorted(page_locks_mod.hashes_for(session, site.id))}


@router.put("/{site_id}/locks/{page_id}", status_code=status.HTTP_204_NO_CONTENT)
def set_page_password(business_id: uuid.UUID, site_id: uuid.UUID, page_id: str, data: PasswordIn, user: CurrentUser, session: SessionDep) -> None:
    """Sets (or changes) a page's password. Changing it signs out everyone who had opened the page."""
    require_member(session, user, business_id, minimum_role="admin")
    site = _get_site(session, business_id, site_id)
    if not page_id or len(page_id) > 64:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, "Unknown page")
    lock = session.scalar(select(PageLock).where(PageLock.site_id == site.id, PageLock.page_id == page_id))
    if lock is None:
        lock = PageLock(business_id=business_id, site_id=site.id, page_id=page_id, password_hash="")
        session.add(lock)
    lock.password_hash = page_locks_mod.hash_password(data.password)
    session.commit()


@router.delete("/{site_id}/locks/{page_id}", status_code=status.HTTP_204_NO_CONTENT)
def remove_page_password(business_id: uuid.UUID, site_id: uuid.UUID, page_id: str, user: CurrentUser, session: SessionDep) -> None:
    require_member(session, user, business_id, minimum_role="admin")
    site = _get_site(session, business_id, site_id)
    lock = session.scalar(select(PageLock).where(PageLock.site_id == site.id, PageLock.page_id == page_id))
    if lock is not None:
        session.delete(lock)
        session.commit()
