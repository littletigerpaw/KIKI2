"""KIKI's own firewall: limits per IP, the block list, automatic blocks, security headers."""

import pytest
from fastapi.testclient import TestClient

from app import firewall
from app.config import get_settings
from tests.test_admin import ADMIN


def ip(addr: str) -> dict:
    return {"X-Forwarded-For": addr}


@pytest.fixture(autouse=True)
def on(monkeypatch: pytest.MonkeyPatch):
    monkeypatch.setattr(firewall, "FORCE_IN_TESTS", True)
    monkeypatch.setattr(firewall, "SAVE_EVERY", 0)  # log every hit right away
    monkeypatch.setattr(get_settings(), "firewall_trust", "forwarded")
    firewall.reset()
    yield
    firewall.reset()


def test_security_headers(client: TestClient) -> None:
    res = client.get("/health")
    assert res.headers["X-Content-Type-Options"] == "nosniff" and res.headers["X-Frame-Options"] == "DENY"


def test_error_reports_are_limited_per_ip(client: TestClient) -> None:
    body = {"message": "boom", "url": "http://localhost:3000/x"}
    codes = [client.post("/errors", json=body, headers=ip("198.51.100.7")).status_code for _ in range(32)]
    assert codes[:30] == [204] * 30 and codes[30] == 429
    res = client.post("/errors", json=body, headers=ip("198.51.100.7"))
    assert int(res.headers["Retry-After"]) > 0
    assert client.post("/errors", json=body, headers=ip("198.51.100.8")).status_code == 204  # someone else is fine
    sec = client.get("/admin/security", headers={**ADMIN, **ip("192.0.2.1")}).json()
    ev = next(e for e in sec["events"] if e["ip"] == "198.51.100.7")
    assert ev["rule"] == "error_reports" and ev["count"] >= 2 and ev["label"] == "Browser error reports"


def test_block_list(client: TestClient) -> None:
    me = {**ADMIN, **ip("192.0.2.1")}
    bad = client.post("/admin/security/blocks", json={"network": "not an ip", "reason": "x" * 5}, headers=me)
    assert bad.status_code == 422
    assert client.post("/admin/security/blocks", json={"network": "192.0.2.0/24", "reason": "Testing"}, headers=me).status_code == 409  # yourself
    b = client.post("/admin/security/blocks", json={"network": "203.0.113.0/24", "reason": "Card testing", "minutes": 60}, headers=me)
    assert b.status_code == 201 and b.json()["network"] == "203.0.113.0/24"
    res = client.get("/public/business", params={"host": "x"}, headers=ip("203.0.113.50"))
    assert res.status_code == 403 and "blocked" in res.json()["detail"]
    assert client.get("/health", headers=ip("198.51.100.9")).status_code == 200
    assert any(e["rule"] == "blocked" for e in client.get("/admin/security", headers=me).json()["events"])
    assert client.delete(f"/admin/security/blocks/{b.json()['id']}", headers=me).status_code == 204
    assert client.get("/public/business", params={"host": "x"}, headers=ip("203.0.113.50")).status_code == 404  # through again
    actions = [a["action"] for a in client.get("/admin/activity", headers=me).json()]
    assert "firewall.block" in actions and "firewall.unblock" in actions


def test_repeat_offenders_are_blocked_automatically(client: TestClient) -> None:
    me = {**ADMIN, **ip("192.0.2.1")}
    client.put("/admin/security/settings", json={"auto_block_after": 3, "auto_block_minutes": 30}, headers=me)
    body = {"message": "boom", "url": "http://localhost:3000/x"}
    for _ in range(34):
        client.post("/errors", json=body, headers=ip("1.2.3.20"))
    assert client.get("/health", headers=ip("1.2.3.20")).status_code == 200  # health checks are never limited
    assert client.get("/public/business", params={"host": "x"}, headers=ip("1.2.3.20")).status_code == 403
    blocks = client.get("/admin/security", headers=me).json()["blocks"]
    assert blocks[0]["created_by"] == "auto" and blocks[0]["network"] == "1.2.3.20/32" and blocks[0]["expires_at"]


def test_failed_sign_ins_and_switching_off(client: TestClient) -> None:
    me = {**ADMIN, **ip("192.0.2.1")}
    for _ in range(30):
        client.get("/admin/whoami", headers={"Authorization": "Bearer kiki_adm_wrong", **ip("198.51.100.30")})
    assert client.get("/admin/whoami", headers={"Authorization": "Bearer kiki_adm_wrong", **ip("198.51.100.30")}).status_code == 429
    client.put("/admin/security/settings", json={"enabled": False}, headers=me)
    assert client.get("/admin/whoami", headers={"Authorization": "Bearer kiki_adm_wrong", **ip("198.51.100.30")}).status_code == 401


def test_web_server_page_loads_skip_the_overall_limit(client: TestClient, monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(get_settings(), "web_server_secret", "s3cret")
    rules = [*firewall.RULES[:-1], firewall.Rule("everything", "All requests", None, None, 5, 60)]
    monkeypatch.setattr(firewall, "RULES", rules)
    shared = ip("10.0.0.5")
    assert [client.get("/nothing-here", headers=shared).status_code for _ in range(6)][-1] == 429
    trusted = {**ip("10.0.0.6"), "x-kiki-web": "s3cret"}
    assert all(client.get("/notice", headers=trusted).status_code == 200 for _ in range(10))
    faked = {**ip("10.0.0.7"), "x-kiki-web": "guess"}
    assert [client.get("/notice", headers=faked).status_code for _ in range(6)][-1] == 429
