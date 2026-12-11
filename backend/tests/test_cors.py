"""CORS: KIKI's app, store addresses and connected custom domains may call the API from a browser; others can't."""

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import text

from app import cors
from app.config import get_settings
from tests.conftest import owner_engine
from tests.test_classes import studio  # noqa: F401 (fixture)


def allowed(client: TestClient, origin: str) -> bool:
    res = client.options("/public/business", headers={"Origin": origin, "Access-Control-Request-Method": "GET"})
    return res.headers.get("access-control-allow-origin") == origin


def test_local_development(client: TestClient) -> None:
    assert allowed(client, "http://localhost:3000") and allowed(client, "http://zen.kiki.localhost:3000")
    assert not allowed(client, "https://evil.example")


def test_production_origins(client: TestClient, studio: dict, monkeypatch: pytest.MonkeyPatch) -> None:  # noqa: F811
    s = get_settings()
    monkeypatch.setattr(s, "app_env", "production")
    monkeypatch.setattr(s, "platform_domain", "kiki.shop")
    monkeypatch.setattr(s, "dashboard_url", "https://app.kiki.shop")
    monkeypatch.setattr(s, "app_origins", "https://kiki.shop")
    cors._domains.clear()
    assert allowed(client, "https://app.kiki.shop") and allowed(client, "https://kiki.shop")
    assert allowed(client, "https://zen.kiki.shop")
    assert not allowed(client, "http://zen.kiki.shop")  # not HTTPS
    assert not allowed(client, "http://localhost:3000")
    assert not allowed(client, "https://www.zenyoga.com")  # not connected yet
    with owner_engine.begin() as conn:
        conn.execute(text("INSERT INTO domains (id, business_id, hostname, kind, verified, is_primary) "
                          "SELECT gen_random_uuid(), id, 'www.zenyoga.com', 'custom', true, false FROM businesses WHERE slug = 'zen'"))
    cors._domains.clear()
    assert allowed(client, "https://www.zenyoga.com")
    assert not allowed(client, "https://zen.kiki.shop.evil.example")
