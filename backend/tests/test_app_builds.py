"""App builds: the business queues its Android app build (needs its icon), one at a time, each with the next
version number; only owners and managers start or download builds; files stay private; signing keys are
stored encrypted."""

from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from app.config import get_settings
from app.db import SessionLocal
from app.models import AppBuild
from app.secrets_box import seal, unseal
from tests.conftest import auth

OWNER = auth("owner@buildapp.com")
STAFF = auth("staff@buildapp.com")


def test_android_build_queue_and_download(client: TestClient, tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(get_settings(), "app_builds_dir", str(tmp_path))
    bid = client.post("/businesses", json={"name": "Glow Beauty Studio", "slug": "buildapp", "industry": "beauty"}, headers=OWNER).json()["id"]
    client.post(f"/businesses/{bid}/members", json={"email": "staff@buildapp.com", "role": "staff"}, headers=OWNER)
    url = f"/businesses/{bid}/app-builds"
    assert "app icon" in client.post(f"{url}/android", headers=OWNER).json()["detail"]
    client.put(f"/businesses/{bid}/app", json={"icon": f"{get_settings().public_api_url}/uploads/{bid}/icon.png", "name": "Glow"}, headers=OWNER)
    assert client.post(f"{url}/android", headers=STAFF).status_code == 403
    assert client.post(f"{url}/ios", headers=OWNER).status_code == 422  # not yet

    first = client.post(f"{url}/android", headers=OWNER).json()
    assert first["status"] == "queued" and first["version_code"] == 1 and first["package"] == "com.buildapp.app"
    assert client.post(f"{url}/android", headers=OWNER).status_code == 409  # one at a time
    assert client.get(f"{url}/{first['id']}/download", headers=OWNER).status_code == 404  # not ready

    # The builder finishes it
    (tmp_path / bid).mkdir()
    (tmp_path / bid / "app.aab").write_bytes(b"PK fake bundle")
    with SessionLocal() as s:
        b = s.get(AppBuild, first["id"])
        b.status, b.file, b.size_bytes = "ready", f"{bid}/app.aab", 14
        s.commit()
    got = client.get(f"{url}/{first['id']}/download", headers=OWNER)
    assert got.status_code == 200 and got.content == b"PK fake bundle" and "buildapp-android-v1.aab" in got.headers["content-disposition"]
    assert client.get(f"{url}/{first['id']}/download", headers=STAFF).status_code == 403
    assert client.post(f"{url}/android", headers=OWNER).json()["version_code"] == 2  # updates get the next number


def test_signing_keys_are_encrypted() -> None:
    sealed = seal(b"keystore bytes")
    assert b"keystore" not in sealed.encode() and unseal(sealed) == b"keystore bytes"
