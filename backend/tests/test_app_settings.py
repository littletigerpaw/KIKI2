"""The business's app: an icon picture (designed in the dashboard and uploaded) and a short name, shown to stores."""

from fastapi.testclient import TestClient

from app.config import get_settings
from tests.conftest import auth

OWNER = auth("owner@glowapp.com")
HOST = {"host": "glowapp.kiki.localhost"}


def test_app_icon_and_name(client: TestClient) -> None:
    bid = client.post("/businesses", json={"name": "Glow Beauty Studio", "slug": "glowapp", "industry": "beauty"}, headers=OWNER).json()["id"]
    assert client.get(f"/businesses/{bid}/app", headers=OWNER).json()["design"]["kind"] == "initials"
    assert client.get("/public/business", params=HOST).json()["app_icon"] is None

    icon = f"{get_settings().public_api_url}/uploads/{bid}/icon.png"
    body = {"icon": icon, "name": "Glow", "design": {"kind": "symbol", "symbol": "✨", "background": "#be185d", "background2": "#9333ea", "foreground": "#ffffff", "scale": 60}}
    assert client.put(f"/businesses/{bid}/app", json={**body, "icon": "https://elsewhere.example/x.png"}, headers=OWNER).status_code == 422
    assert client.put(f"/businesses/{bid}/app", json={**body, "design": {**body["design"], "background": "red"}}, headers=OWNER).status_code == 422
    saved = client.put(f"/businesses/{bid}/app", json=body, headers=OWNER).json()
    assert saved["name"] == "Glow" and saved["design"]["symbol"] == "✨"

    public = client.get("/public/business", params=HOST).json()
    assert public["app_icon"] == icon and public["app_name"] == "Glow"

    client.post(f"/businesses/{bid}/members", json={"email": "staff@glowapp.com", "role": "staff"}, headers=OWNER)
    assert client.put(f"/businesses/{bid}/app", json=body, headers=auth("staff@glowapp.com")).status_code == 403
