"""The business's app (every KIKI store installs like an app): its icon and the short name under it.
The icon is designed in the dashboard (drawn in the browser, so any font, emoji or logo works) and uploaded
as a picture; the design choices are kept so the designer reopens where they left off.
Stored in businesses.module_rules["app"]."""

import uuid
from typing import Annotated, Literal

from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel, Field, field_validator
from sqlalchemy.orm import Session

from app.api.home_visits import _ours
from app.auth import CurrentUser, require_member
from app.db import get_session
from app.models import Business

router = APIRouter(tags=["app"])
SessionDep = Annotated[Session, Depends(get_session)]
HEX = r"^#[0-9a-fA-F]{6}$"


class IconDesign(BaseModel):
    """How the icon was made (for reopening the designer). The picture itself is `icon`."""

    kind: Literal["initials", "symbol", "logo", "upload"] = "initials"
    text: str = Field(default="", max_length=3)
    symbol: str = Field(default="", max_length=8)
    font: Literal["sans", "serif", "rounded", "mono", "script"] = "sans"
    bold: bool = True
    background: str = Field(default="#4f46e5", pattern=HEX)
    background2: str | None = Field(default=None, pattern=HEX)  # a gradient, if set
    foreground: str = Field(default="#ffffff", pattern=HEX)
    scale: int = Field(default=70, ge=30, le=100)  # how big the letters / symbol / logo are, in %
    image: str | None = Field(default=None, max_length=500)  # the logo or uploaded picture used inside


class AppSettings(BaseModel):
    icon: str | None = Field(default=None, max_length=500)  # the finished icon picture (square PNG)
    name: str = Field(default="", max_length=12)  # the short name under the icon ("" = from the business name)
    design: IconDesign = Field(default_factory=IconDesign)

    @field_validator("icon")
    @classmethod
    def _uploaded(cls, v: str | None) -> str | None:
        if v and not _ours(v):
            raise ValueError("Upload the icon first")
        return v


def settings(business: Business) -> AppSettings:
    return AppSettings.model_validate((business.module_rules or {}).get("app") or {})


@router.get("/businesses/{business_id}/app", response_model=AppSettings)
def get_app(business_id: uuid.UUID, user: CurrentUser, session: SessionDep) -> AppSettings:
    require_member(session, user, business_id)
    return settings(session.get(Business, business_id))  # type: ignore[arg-type]


@router.put("/businesses/{business_id}/app", response_model=AppSettings)
def put_app(business_id: uuid.UUID, data: AppSettings, user: CurrentUser, session: SessionDep) -> AppSettings:
    require_member(session, user, business_id, "admin")
    if data.design.image and not _ours(data.design.image):
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, "Upload the picture first")
    business = session.get(Business, business_id)
    business.module_rules = {**(business.module_rules or {}), "app": {**data.model_dump(), "name": data.name.strip()}}  # type: ignore[union-attr]
    session.commit()
    return settings(business)  # type: ignore[arg-type]
