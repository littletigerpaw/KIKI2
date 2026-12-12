"""App builds: the business asks KIKI to build its store app; KIKI's builder (app/app_builder.py, on a machine
with the build tools) makes it; the business downloads the finished file and uploads it in its own store
account. Android: a signed .aab for Google Play. Files are private (owners and managers only)."""

import uuid
from datetime import datetime
from pathlib import Path
from typing import Annotated, Literal

from fastapi import APIRouter, Depends, HTTPException, status
from fastapi.responses import FileResponse
from pydantic import BaseModel, ConfigDict
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.api.app_listings import default_package
from app.api.app_settings import settings as app_settings
from app.auth import CurrentUser, require_member
from app.config import get_settings
from app.db import get_session
from app.models import AppBuild, AppListing, Business

router = APIRouter(tags=["app builds"])
SessionDep = Annotated[Session, Depends(get_session)]


class BuildOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    platform: str
    status: str
    version_code: int
    version_name: str
    package: str
    size_bytes: int | None
    error: str | None
    created_at: datetime
    finished_at: datetime | None


@router.get("/businesses/{business_id}/app-builds", response_model=list[BuildOut])
def builds(business_id: uuid.UUID, user: CurrentUser, session: SessionDep) -> list[AppBuild]:
    require_member(session, user, business_id)
    return list(session.scalars(select(AppBuild).where(AppBuild.business_id == business_id).order_by(AppBuild.created_at.desc()).limit(20)))


@router.post("/businesses/{business_id}/app-builds/{platform}", response_model=BuildOut, status_code=status.HTTP_201_CREATED)
def start_build(business_id: uuid.UUID, platform: Literal["android"], user: CurrentUser, session: SessionDep) -> AppBuild:
    """Queues a new build (each one gets the next version number, as the stores require)."""
    require_member(session, user, business_id, "admin")
    business = session.get(Business, business_id)
    if not app_settings(business).icon:  # type: ignore[arg-type]
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, "Design and save your app icon first")
    busy = session.scalar(select(AppBuild.id).where(AppBuild.business_id == business_id, AppBuild.platform == platform,
                                                    AppBuild.status.in_(["queued", "building"])))
    if busy:
        raise HTTPException(status.HTTP_409_CONFLICT, "Your app is already being built")
    listing = session.scalar(select(AppListing).where(AppListing.business_id == business_id))
    last = session.scalar(select(func.max(AppBuild.version_code)).where(AppBuild.business_id == business_id, AppBuild.platform == platform,
                                                                        AppBuild.status == "ready")) or 0
    code = last + 1
    build = AppBuild(business_id=business_id, platform=platform, status="queued", version_code=code, version_name=f"1.0.{code}",
                     package=(listing.android_package if listing and listing.android_package else default_package(business)),  # type: ignore[arg-type]
                     requested_by=user.email)
    session.add(build)
    session.commit()
    return build


@router.get("/businesses/{business_id}/app-builds/{build_id}/download")
def download(business_id: uuid.UUID, build_id: uuid.UUID, user: CurrentUser, session: SessionDep) -> FileResponse:
    require_member(session, user, business_id, "admin")
    build = session.scalar(select(AppBuild).where(AppBuild.id == build_id, AppBuild.business_id == business_id))
    if build is None or build.status != "ready" or not build.file:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "That app file isn't ready")
    path = (Path(get_settings().app_builds_dir) / build.file).resolve()
    if not path.is_file() or Path(get_settings().app_builds_dir).resolve() not in path.parents:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "That app file isn't ready")
    slug = session.get(Business, business_id).slug  # type: ignore[union-attr]
    return FileResponse(path, media_type="application/octet-stream", filename=f"{slug}-android-v{build.version_code}.aab")
