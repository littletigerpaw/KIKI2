"""The iPhone app: the business connects its own Apple account with an App Store Connect API key (checked,
stored encrypted, never shown again; the app's ID is registered in their account), then queues builds that
KIKI's builder signs and uploads to their App Store Connect."""

import pytest
from cryptography.hazmat.primitives.asymmetric import ec
from cryptography.hazmat.primitives.serialization import Encoding, NoEncryption, PrivateFormat
from fastapi.testclient import TestClient

from app import apple_connect
from app.config import get_settings
from app.db import SessionLocal
from app.models import AppSigningKey
from tests.conftest import auth

OWNER = auth("owner@iosapp.com")
P8 = ec.generate_private_key(ec.SECP256R1()).private_bytes(Encoding.PEM, PrivateFormat.PKCS8, NoEncryption()).decode()
BODY = {"issuer_id": "69a6de70-1234-47e3-e053-5b8c7c11a4d1", "key_id": "ABC123DEF4", "team_id": "TEAM123456", "private_key": P8}


def test_connect_apple_then_build(client: TestClient, monkeypatch: pytest.MonkeyPatch) -> None:
    calls: list[tuple] = []

    def fake_register(issuer: str, key_id: str, p8: str, bundle: str, name: str) -> str:
        assert apple_connect.token(issuer, key_id, p8).count(".") == 2  # a real signed token
        calls.append((issuer, key_id, bundle))
        return "registered"

    monkeypatch.setattr(apple_connect, "register_bundle_id", fake_register)
    bid = client.post("/businesses", json={"name": "Glow Beauty Studio", "slug": "iosapp", "industry": "beauty"}, headers=OWNER).json()["id"]
    url = f"/businesses/{bid}/apple-connect"
    assert client.get(url, headers=OWNER).json() == {"connected": False, "key_id": None, "team_id": None, "bundle_id": "com.iosapp.app", "note": None}

    client.put(f"/businesses/{bid}/app", json={"icon": f"{get_settings().public_api_url}/uploads/{bid}/icon.png"}, headers=OWNER)
    assert "Apple account" in client.post(f"/businesses/{bid}/app-builds/ios", headers=OWNER).json()["detail"]

    assert client.put(url, json={**BODY, "private_key": "not a key " * 20}, headers=OWNER).json()["detail"].startswith("That isn't the .p8")
    assert client.put(url, json={**BODY, "key_id": "short"}, headers=OWNER).status_code == 422
    done = client.put(url, json=BODY, headers=OWNER).json()
    assert done["connected"] and done["team_id"] == "TEAM123456" and "com.iosapp.app" in done["note"] and calls[-1][2] == "com.iosapp.app"
    assert "private_key" not in client.get(url, headers=OWNER).json()  # never shown again
    with SessionLocal() as s:
        row = s.get(AppSigningKey, (bid, "ios"))
        assert "BEGIN PRIVATE KEY" not in row.keystore and "ABC123DEF4" not in row.password  # stored encrypted

    build = client.post(f"/businesses/{bid}/app-builds/ios", headers=OWNER).json()
    assert build["platform"] == "ios" and build["status"] == "queued" and build["package"] == "com.iosapp.app"

    def apple_says_no(*args: object) -> str:
        raise apple_connect.AppleError("Apple didn't accept that key")

    monkeypatch.setattr(apple_connect, "register_bundle_id", apple_says_no)
    assert "didn't accept" in client.put(url, json=BODY, headers=OWNER).json()["detail"]
    assert client.delete(url, headers=OWNER).status_code == 204
    assert client.get(url, headers=OWNER).json()["connected"] is False
