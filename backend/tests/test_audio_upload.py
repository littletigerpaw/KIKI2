"""Background music uploads: real audio only (checked by its first bytes), owners and admins, size-limited."""

import pytest
from fastapi.testclient import TestClient

from app.config import get_settings
from tests.conftest import auth

OWNER = auth("owner@musicapp.com")
MP3 = b"ID3\x04\x00\x00\x00\x00\x00\x00" + b"\xff\xfb\x90\x00" * 200


def test_music_upload(client: TestClient, monkeypatch: pytest.MonkeyPatch, tmp_path) -> None:
    monkeypatch.setattr(get_settings(), "upload_dir", str(tmp_path))
    bid = client.post("/businesses", json={"name": "Glow", "slug": "musicapp", "industry": "beauty"}, headers=OWNER).json()["id"]
    url = f"/businesses/{bid}/uploads/audio"
    ok = client.post(url, files={"file": ("song.mp3", MP3, "audio/mpeg")}, headers=OWNER)
    assert ok.status_code == 201 and ok.json()["url"].endswith(".mp3")
    assert client.post(url, files={"file": ("song.mp3", b"<html>not music</html>", "audio/mpeg")}, headers=OWNER).status_code == 415
    client.post(f"/businesses/{bid}/members", json={"email": "staff@musicapp.com", "role": "staff"}, headers=OWNER)
    assert client.post(url, files={"file": ("song.mp3", MP3, "audio/mpeg")}, headers=auth("staff@musicapp.com")).status_code == 403
    monkeypatch.setattr(get_settings(), "max_audio_bytes", 100)
    assert client.post(url, files={"file": ("song.mp3", MP3, "audio/mpeg")}, headers=OWNER).status_code == 413
