"""KIKI admin roles: super admins (KIKI_ADMINS) manage the team; support, designer and read-only roles
can only do their part. Anything not allowed is refused by the server."""

from fastapi.testclient import TestClient

from tests.conftest import auth
from tests.test_admin import ADMIN
from tests.test_classes import studio  # noqa: F401 (fixture)

SUPPORT, DESIGNER, VIEWER = auth("sam@kiki.dev"), auth("dee@kiki.dev"), auth("val@kiki.dev")


def _team(client: TestClient) -> None:
    for email, role in (("sam@kiki.dev", "support"), ("dee@kiki.dev", "designer"), ("val@kiki.dev", "viewer")):
        assert client.put("/admin/team", json={"email": email, "role": role}, headers=ADMIN).status_code == 200


def test_team_is_managed_by_super_admins(client: TestClient) -> None:
    _team(client)
    t = client.get("/admin/team", headers=ADMIN).json()
    assert [(m["email"], m["role"], m["locked"]) for m in t["members"]][0] == ("admin@kiki.dev", "super", True)
    assert {m["email"] for m in t["members"]} == {"admin@kiki.dev", "sam@kiki.dev", "dee@kiki.dev", "val@kiki.dev"}
    assert client.get("/me", headers=SUPPORT).json()["kiki_role"] == "support"
    assert client.get("/admin/team", headers=SUPPORT).status_code == 403
    assert client.put("/admin/team", json={"email": "x@kiki.dev", "role": "super"}, headers=SUPPORT).status_code == 403
    assert client.put("/admin/team", json={"email": "admin@kiki.dev", "role": "viewer"}, headers=ADMIN).status_code == 409
    client.delete("/admin/team/val@kiki.dev", headers=ADMIN)
    assert client.get("/admin/businesses", headers=VIEWER).status_code == 404  # off the team
    assert client.get("/me", headers=VIEWER).json()["kiki_admin"] is False


def test_each_role_does_only_its_part(client: TestClient, studio: dict) -> None:  # noqa: F811
    _team(client)
    bid = studio["id"]
    # Everyone can look.
    for who in (SUPPORT, DESIGNER, VIEWER):
        assert client.get("/admin/businesses", headers=who).status_code == 200
        assert client.get(f"/admin/businesses/{bid}", headers=who).status_code == 200
    # Support: support views, notes, errors; not suspending, firewall, keys or announcements.
    assert client.post(f"/admin/businesses/{bid}/support", json={"reason": "Help request"}, headers=SUPPORT).status_code == 201
    assert client.get(f"/businesses/{bid}", headers=SUPPORT).json()["support_until"]
    assert client.post(f"/admin/businesses/{bid}/notes", json={"body": "Called"}, headers=SUPPORT).status_code == 201
    for path, body in ((f"/admin/businesses/{bid}/suspend", {"reason": "nope"}), ("/admin/security/blocks", {"network": "1.2.3.4", "reason": "x" * 5}),
                       ("/admin/keys", {"name": "k"}), ("/admin/announcements", {"kind": "news", "subject": "Hi all", "body": "Hello"})):
        res = client.post(path, json=body, headers=SUPPORT)
        assert res.status_code == 403 and "Support" in res.json()["detail"], path
    # Designer: designs only. No support view (so no dashboard access either).
    assert client.post("/admin/designs", json={"business_id": bid, "kind": "quick", "reason": "Comped"}, headers=DESIGNER).status_code == 201
    assert client.post(f"/admin/businesses/{bid}/support", json={"reason": "Peek"}, headers=DESIGNER).status_code == 403
    assert client.post(f"/admin/businesses/{bid}/notes", json={"body": "x"}, headers=DESIGNER).status_code == 403
    # Read-only: nothing.
    assert client.post(f"/admin/businesses/{bid}/notes", json={"body": "x"}, headers=VIEWER).status_code == 403
    assert client.post("/admin/announcements/preview", json={}, headers=VIEWER).status_code == 200  # just counting
    assert client.get("/admin/keys", headers=VIEWER).status_code == 403
