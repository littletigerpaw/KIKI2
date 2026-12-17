"""Section background videos: real MP4 or WebM only (checked by the first bytes), owners and admins, size-limited."""

import pytest
from fastapi.testclient import TestClient

from app.api.uploads import video_kind
from app.config import get_settings
from tests.conftest import auth

OWNER = auth("owner@videoapp.com")
MP4 = b"\x00\x00\x00\x20ftypisom\x00\x00\x02\x00" + b"\x00" * 400
WEBM = b"\x1a\x45\xdf\xa3" + b"\x00" * 400


def test_video_kind() -> None:
    assert video_kind(MP4[:16]) == "mp4"
    assert video_kind(WEBM[:16]) == "webm"
    assert video_kind(b"\x00\x00\x00\x20ftypM4A \x00\x00\x02\x00") is None  # music, not video
    assert video_kind(b"<html><script>") is None


def test_video_upload(client: TestClient, monkeypatch: pytest.MonkeyPatch, tmp_path) -> None:
    monkeypatch.setattr(get_settings(), "upload_dir", str(tmp_path))
    bid = client.post("/businesses", json={"name": "Reel", "slug": "videoapp", "industry": "beauty"}, headers=OWNER).json()["id"]
    url = f"/businesses/{bid}/uploads/video"
    ok = client.post(url, files={"file": ("loop.mp4", MP4, "video/mp4")}, headers=OWNER)
    assert ok.status_code == 201 and ok.json()["url"].endswith(".mp4")
    assert client.post(url, files={"file": ("loop.webm", WEBM, "video/webm")}, headers=OWNER).json()["url"].endswith(".webm")
    assert client.post(url, files={"file": ("loop.mp4", b"<html>not a video</html>", "video/mp4")}, headers=OWNER).status_code == 415
    # The media library lists them as videos
    media = client.get(f"/businesses/{bid}/uploads", headers=OWNER).json()
    assert sorted(m["kind"] for m in media) == ["video", "video"]
    client.post(f"/businesses/{bid}/members", json={"email": "staff@videoapp.com", "role": "staff"}, headers=OWNER)
    assert client.post(url, files={"file": ("loop.mp4", MP4, "video/mp4")}, headers=auth("staff@videoapp.com")).status_code == 403
    monkeypatch.setattr(get_settings(), "max_video_bytes", 100)
    assert client.post(url, files={"file": ("loop.mp4", MP4, "video/mp4")}, headers=OWNER).status_code == 413
