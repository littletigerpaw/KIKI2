"""Advanced protection (Pro and Premium): a store's own IP and country rules and strict checkout limits."""

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import text

from app import firewall
from app.config import get_settings
from tests.conftest import auth, owner_engine
from tests.test_classes import DESK, HOST, OWNER, studio  # noqa: F401 (fixture)


@pytest.fixture(autouse=True)
def on(monkeypatch: pytest.MonkeyPatch):
    monkeypatch.setattr(firewall, "FORCE_IN_TESTS", True)
    monkeypatch.setattr(firewall, "SAVE_EVERY", 0)
    monkeypatch.setattr(get_settings(), "firewall_trust", "cloudflare")
    firewall.reset()
    yield
    firewall.reset()


def visitor(ip: str, country: str = "US") -> dict:
    return {"CF-Connecting-IP": ip, "CF-IPCountry": country}


def me(headers: dict) -> dict:
    return {**headers, **visitor("192.0.2.10")}


def test_blocking_ips_and_countries_at_one_store(client: TestClient, studio: dict) -> None:  # noqa: F811
    url = f"/businesses/{studio['id']}/protection"
    got = client.get(url, headers=me(OWNER)).json()
    assert got["available"] and got["countries_work"] and got["rules"]["countries_mode"] == "off" and got["your_ip"] == "192.0.2.10"
    assert client.get(url, headers=me(DESK)).status_code == 403  # managers only

    assert client.put(url, json={"blocked_ips": ["nonsense"]}, headers=me(OWNER)).status_code == 422
    assert client.put(url, json={"blocked_ips": ["192.0.2.0/24"]}, headers=me(OWNER)).status_code == 409  # your own IP
    assert client.put(url, json={"countries_mode": "allow_only"}, headers=me(OWNER)).status_code == 422
    saved = client.put(url, json={"blocked_ips": ["203.0.113.9"], "countries_mode": "block", "countries": ["ru", " kp"]}, headers=me(OWNER)).json()
    assert saved["rules"]["blocked_ips"] == ["203.0.113.9/32"] and saved["rules"]["countries"] == ["KP", "RU"]

    page = {"host": HOST["host"]}
    assert client.get("/public/business", params=page, headers=visitor("198.51.100.1")).status_code == 200
    assert client.get("/public/business", params=page, headers=visitor("203.0.113.9")).status_code == 403
    blocked = client.get("/public/business", params=page, headers=visitor("198.51.100.2", "RU"))
    assert blocked.status_code == 403 and "isn't available" in blocked.json()["detail"]

    # Another store isn't affected by Zen's rules.
    client.post("/businesses", json={"name": "Corner Café", "slug": "corner", "industry": "restaurant"}, headers={**auth("cook@corner.com"), **visitor("192.0.2.11")})
    assert client.get("/public/business", params={"host": "corner.kiki.localhost"}, headers=visitor("203.0.113.9")).status_code == 200

    events = client.get(url, headers=me(OWNER)).json()["events"]
    assert {e["rule"] for e in events} == {"store_ip", "store_country"} and client.get(url, headers=me(OWNER)).json()["stopped_7d"] >= 2

    client.put(url, json={"countries_mode": "allow_only", "countries": ["US", "CA"]}, headers=me(OWNER))
    assert client.get("/public/business", params=page, headers=visitor("198.51.100.3", "FR")).status_code == 403
    assert client.get("/public/business", params=page, headers=visitor("198.51.100.3", "CA")).status_code == 200


def test_strict_checkout_limits(client: TestClient, studio: dict) -> None:  # noqa: F811
    url = f"/businesses/{studio['id']}/protection"
    client.put(url, json={"strict_checkout": True}, headers=me(OWNER))
    codes = [client.post("/shop/newsletter", params=HOST, json={"email": f"a{i}@x.com"}, headers=visitor("198.51.100.40")).status_code for i in range(12)]
    assert all(c < 400 for c in codes[:10]) and codes[10] == 429
    assert client.post("/shop/newsletter", params=HOST, json={"email": "b@x.com"}, headers=visitor("198.51.100.41")).status_code < 400


def test_only_pro_and_premium(client: TestClient, studio: dict) -> None:  # noqa: F811
    url = f"/businesses/{studio['id']}/protection"
    client.put(url, json={"blocked_ips": ["203.0.113.9"]}, headers=me(OWNER))
    with owner_engine.begin() as conn:
        conn.execute(text("UPDATE businesses SET plan = 'growth', subscription_status = 'active' WHERE slug = 'zen'"))
    firewall.reset()
    got = client.get(url, headers=me(OWNER)).json()
    assert got["available"] is False and got["rules"]["blocked_ips"] == ["203.0.113.9/32"]  # kept, but not applied
    assert client.put(url, json={"blocked_ips": []}, headers=me(OWNER)).status_code == 403
    assert client.get("/public/business", params=HOST, headers=visitor("203.0.113.9")).status_code == 200
    with owner_engine.begin() as conn:
        conn.execute(text("UPDATE businesses SET plan = 'pro' WHERE slug = 'zen'"))
    firewall.reset()
    assert client.get("/public/business", params=HOST, headers=visitor("203.0.113.9")).status_code == 403
