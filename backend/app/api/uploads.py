"""Photo uploads (products, tours, events, menu items, listings, team profiles).

Only real JPEG, PNG, WebP and GIF images are accepted: the file's first bytes are checked, not
its name, and SVG is refused because it can contain scripts. Each photo is then cleaned (hidden
GPS location and other metadata removed, turned upright, shrunk if huge; see images.py) and
stored under a random name, locally or in cloud storage (see storage.py).
"""

import re
import uuid
from datetime import UTC, datetime
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, UploadFile, status
from pydantic import BaseModel
from sqlalchemy.orm import Session

from app import cleanup, images, storage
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


VIDEO_TYPES = {"mp4": "video/mp4", "webm": "video/webm"}
# MP4 "brands" a browser plays as video (audio-only M4A/M4B files are refused here)
VIDEO_BRANDS = (b"isom", b"iso2", b"iso4", b"iso5", b"iso6", b"mp41", b"mp42", b"avc1", b"M4V ", b"dash", b"MSNV")


def video_kind(head: bytes) -> str | None:
    """The video type from the file's first bytes (not its name), or None if it isn't MP4 or WebM."""
    if head[4:8] == b"ftyp" and head[8:12] in VIDEO_BRANDS:
        return "mp4"
    if head.startswith(b"\x1a\x45\xdf\xa3"):
        return "webm"
    return None


@router.post("/video", status_code=status.HTTP_201_CREATED, response_model=UploadOut)
async def upload_video(
    business_id: uuid.UUID, file: UploadFile, user: CurrentUser, session: Annotated[Session, Depends(get_session)]
) -> UploadOut:
    """A short looping video behind a section of the business's KIKI Studio site (MP4 or WebM). Owners and admins."""
    require_member(session, user, business_id, "admin")
    limit = get_settings().max_video_bytes
    data = await file.read(limit + 1)
    if len(data) > limit:
        raise HTTPException(status.HTTP_413_CONTENT_TOO_LARGE, f"Videos can be up to {limit // 1_000_000} MB (a short loop is best)")
    kind = video_kind(data[:16])
    if kind is None:
        raise HTTPException(status.HTTP_415_UNSUPPORTED_MEDIA_TYPE, "Please upload an MP4 or WebM video")
    return UploadOut(url=storage.save(business_id, data, kind, VIDEO_TYPES[kind]))


class MediaOut(BaseModel):
    url: str
    name: str
    kind: str  # image | audio | video
    size: int
    uploaded_at: datetime
    used: bool  # anything (a page, product, post, setting…) still uses it


MEDIA_NAME = re.compile(r"^[0-9a-f]{32}\.(jpg|png|webp|gif|mp3|m4a|ogg|wav|mp4|webm)$")


@router.get("", response_model=list[MediaOut])
def media(business_id: uuid.UUID, user: CurrentUser, session: Annotated[Session, Depends(get_session)]) -> list[MediaOut]:
    """Every photo, music and video file the business uploaded (newest first), and whether it's still used: KIKI Studio's
    media library. Owners and admins."""
    require_member(session, user, business_id, "admin")
    used = cleanup.used_files(session, business_id)
    out = []
    for name, size, modified in storage.list_files(business_id):
        if not MEDIA_NAME.match(name):
            continue
        ext = name.rsplit(".", 1)[1]
        kind = "audio" if ext in AUDIO_TYPES else "video" if ext in VIDEO_TYPES else "image"
        out.append(MediaOut(url=storage.url_for(business_id, name), name=name, kind=kind, size=size,
                            uploaded_at=datetime.fromtimestamp(modified, UTC), used=name in used))
    return sorted(out, key=lambda m: m.uploaded_at, reverse=True)


@router.delete("/{name}", status_code=status.HTTP_204_NO_CONTENT)
def delete_media(business_id: uuid.UUID, name: str, user: CurrentUser, session: Annotated[Session, Depends(get_session)]) -> None:
    """Deletes an uploaded file nothing uses any more (one still in use is refused, so nothing breaks)."""
    require_member(session, user, business_id, "admin")
    if not MEDIA_NAME.match(name):
        raise HTTPException(status.HTTP_404_NOT_FOUND, "File not found")
    if name in cleanup.used_files(session, business_id):
        raise HTTPException(status.HTTP_409_CONFLICT, "This file is still used (on your site, a product, a post or a setting). Remove it there first.")
    if not storage.delete_files(business_id, [name]) and get_settings().storage_mode == "local":
        raise HTTPException(status.HTTP_404_NOT_FOUND, "File not found")
