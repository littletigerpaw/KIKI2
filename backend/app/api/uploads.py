"""Photo uploads (products, tours, events, menu items, listings, team profiles).

Only real JPEG, PNG, WebP and GIF images are accepted: the file's first bytes are checked, not
its name, and SVG is refused because it can contain scripts. Each photo is then cleaned (hidden
GPS location and other metadata removed, turned upright, shrunk if huge; see images.py) and
stored under a random name, locally or in cloud storage (see storage.py).
"""

import uuid
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, UploadFile, status
from pydantic import BaseModel
from sqlalchemy.orm import Session

from app import images, storage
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


upload_root = storage.upload_root  # (the API serves local uploads from here)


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

    try:
        cleaned = images.clean(data, kind)
    except images.BadImage as e:
        raise HTTPException(status.HTTP_415_UNSUPPORTED_MEDIA_TYPE, str(e)) from None
    return UploadOut(url=storage.save(business_id, cleaned, kind, images.CONTENT_TYPES[kind]))


AUDIO_TYPES = {"mp3": "audio/mpeg", "m4a": "audio/mp4", "ogg": "audio/ogg", "wav": "audio/wav"}


def audio_kind(head: bytes) -> str | None:
    """The audio type from the file's first bytes (not its name), or None if it isn't supported audio."""
    if head.startswith(b"ID3") or (len(head) > 1 and head[0] == 0xFF and (head[1] & 0xE0) == 0xE0):
        return "mp3"
    if head[4:8] == b"ftyp" and head[8:12] in (b"M4A ", b"mp42", b"isom", b"M4B ", b"mp41", b"dash"):
        return "m4a"
    if head.startswith(b"OggS"):
        return "ogg"
    if head[:4] == b"RIFF" and head[8:12] == b"WAVE":
        return "wav"
    return None


@router.post("/audio", status_code=status.HTTP_201_CREATED, response_model=UploadOut)
async def upload_audio(
    business_id: uuid.UUID, file: UploadFile, user: CurrentUser, session: Annotated[Session, Depends(get_session)]
) -> UploadOut:
    """Background music for the business's KIKI Studio site (MP3, M4A, OGG or WAV). Owners and admins."""
    require_member(session, user, business_id, "admin")
    limit = get_settings().max_audio_bytes
    data = await file.read(limit + 1)
    if len(data) > limit:
        raise HTTPException(status.HTTP_413_CONTENT_TOO_LARGE, f"Music files can be up to {limit // 1_000_000} MB")
    kind = audio_kind(data[:16])
    if kind is None:
        raise HTTPException(status.HTTP_415_UNSUPPORTED_MEDIA_TYPE, "Please upload an MP3, M4A, OGG or WAV file")
    return UploadOut(url=storage.save(business_id, data, kind, AUDIO_TYPES[kind]))
