"""Photo uploads (product photos, team profile photos).

Only real JPEG, PNG, WebP and GIF images are accepted: the file's first bytes are checked,
not its name, and it's saved under a random name with the matching extension. SVG is refused
because it can contain scripts.
"""

import uuid
from pathlib import Path
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, UploadFile, status
from pydantic import BaseModel
from sqlalchemy.orm import Session

from app.auth import CurrentUser, require_member
from app.config import get_settings
from app.db import get_session

router = APIRouter(prefix="/businesses/{business_id}/uploads", tags=["uploads"])


class UploadOut(BaseModel):
    url: str


def image_kind(head: bytes) -> str | None:
    """The image type from the file's first bytes, or None if it isn't a supported image."""
    if head.startswith(b"\xff\xd8\xff"):
        return "jpg"
    if head.startswith(b"\x89PNG\r\n\x1a\n"):
        return "png"
    if head[:4] == b"RIFF" and head[8:12] == b"WEBP":
        return "webp"
    if head[:6] in (b"GIF87a", b"GIF89a"):
        return "gif"
    return None


def upload_root() -> Path:
    return Path(get_settings().upload_dir).resolve()


@router.post("", status_code=status.HTTP_201_CREATED, response_model=UploadOut)
async def upload(
    business_id: uuid.UUID, file: UploadFile, user: CurrentUser, session: Annotated[Session, Depends(get_session)]
) -> UploadOut:
    # Anyone on the team (staff upload their own profile photo; product photos need admin to save).
    require_member(session, user, business_id)
    settings = get_settings()
    data = await file.read(settings.max_upload_bytes + 1)
    if len(data) > settings.max_upload_bytes:
        raise HTTPException(status.HTTP_413_CONTENT_TOO_LARGE, f"Photos can be up to {settings.max_upload_bytes // 1_000_000} MB")
    kind = image_kind(data[:16])
    if kind is None:
        raise HTTPException(status.HTTP_415_UNSUPPORTED_MEDIA_TYPE, "Please upload a JPEG, PNG, WebP or GIF photo")

    folder = upload_root() / str(business_id)
    folder.mkdir(parents=True, exist_ok=True)
    name = f"{uuid.uuid4().hex}.{kind}"
    (folder / name).write_bytes(data)
    return UploadOut(url=f"{settings.public_api_url}/uploads/{business_id}/{name}")
