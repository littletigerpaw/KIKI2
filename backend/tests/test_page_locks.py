"""Password-protected pages: their blocks never reach visitors without the password; the right password gives a
token that brings them back until the password changes; passwords are stored only as hashes."""

import json

from fastapi.testclient import TestClient
from sqlalchemy import select

from app import page_locks
from app.db import SessionLocal
from app.models import PageLock
from tests.conftest import auth

OWNER = auth("owner@locks.com")
HOST = "lockshop.kiki.localhost"
SECRET = "Wholesale prices 4 our partners"


def _design(base: dict) -> dict:
    nodes = dict(base["nodes"])
    nodes |= {
        "lroot": {"id": "lroot", "type": "container", "style": {}, "children": ["lh", "lcol"], "props": {"direction": "column", "gap": 8}},
        "lh": {"id": "lh", "type": "heading", "style": {}, "children": [], "props": {"text": SECRET, "level": 1}},
        "lcol": {"id": "lcol", "type": "collection", "style": {}, "children": [], "props": {"collectionId": "prices", "templateId": "card", "columns": 2, "gap": 8}},
        "card": {"id": "card", "type": "container", "style": {}, "children": ["ct"], "props": {"direction": "column", "gap": 4}},
        "ct": {"id": "ct", "type": "text", "style": {}, "children": [], "props": {"text": "card"}},
        "bvar": {"id": "bvar", "type": "heading", "style": {}, "children": [], "props": {"text": "B version secret", "level": 1}},
    }
    return {
        **base, "nodes": nodes,
        "pages": [*base["pages"], {"id": "pg_wholesale", "name": "Wholesale", "path": "/wholesale", "rootId": "lroot",
                                    "seo": {"title": "Secret title", "description": "Secret description"}, "lock": {"hint": "Ask us for the password"}}],
        "collections": [{"id": "prices", "name": "Price list", "fields": [{"key": "name", "label": "Name", "type": "text"}],
                         "items": [{"id": "i1", "values": {"name": "Secret item 42"}}]}],
        "experiments": [{"id": "e1", "name": "t", "nodeId": "lh", "variantId": "bvar", "goal": "click", "startedAt": "2026-12-15"}],
        "translations": {"fr": {"nodes": {"lh": {"text": "Prix secrets"}}, "pages": {"pg_wholesale": {"name": "Gros", "title": "Titre secret"}}, "items": {"prices/i1": {"name": "Article secret"}}}},
    }


def test_password_protected_pages(client: TestClient) -> None:
    bid = client.post("/businesses", json={"name": "Lock Shop", "slug": "lockshop", "industry": "retail"}, headers=OWNER).json()["id"]
    site = client.get(f"/businesses/{bid}/sites", headers=OWNER).json()[0]
    url = f"/businesses/{bid}/sites/{site['id']}"
    assert client.put(f"{url}/design", json={"design": _design(site["design"])}, headers=OWNER).status_code == 200
    assert client.post(f"{url}/publish", headers=OWNER).status_code == 200

    # Visitors get the page's name and address, but none of what's on it
    pub = client.get("/public/site", params={"host": HOST}).json()
    assert pub["locked"] == ["pg_wholesale"]
    text = json.dumps(pub)
    for secret in (SECRET, "Secret item 42", "Secret title", "Secret description", "B version secret", "Prix secrets", "Titre secret", "Article secret"):
        assert secret not in text, secret
    page = next(p for p in pub["design"]["pages"] if p["id"] == "pg_wholesale")
    assert page["name"] == "Wholesale" and page["path"] == "/wholesale" and page["lock"] == {"hint": "Ask us for the password"}
    assert page["seo"] == {"noindex": True} and page["rootId"] in pub["design"]["nodes"]
    assert all(p["rootId"] in pub["design"]["nodes"] for p in pub["design"]["pages"])  # still a valid design
    assert "experiments" not in pub["design"] and "collections" in pub["design"] and pub["design"]["collections"] == []

    # No password set yet: nobody gets in
    unlock = lambda pw, page="pg_wholesale": client.post("/public/site/unlock", params={"host": HOST}, json={"page_id": page, "password": pw})  # noqa: E731
    assert unlock("anything").status_code == 403
    # Owners set it (6+ characters); staff can't; it's kept only as a hash
    assert client.put(f"{url}/locks/pg_wholesale", json={"password": "short"}, headers=OWNER).status_code == 422
    assert client.put(f"{url}/locks/pg_wholesale", json={"password": "partners2026"}, headers=OWNER).status_code == 204
    client.post(f"/businesses/{bid}/members", json={"email": "staff@locks.com", "role": "staff"}, headers=OWNER)
    assert client.put(f"{url}/locks/pg_wholesale", json={"password": "hijacked1"}, headers=auth("staff@locks.com")).status_code == 403
    assert client.get(f"{url}/locks", headers=OWNER).json() == {"pages": ["pg_wholesale"]}
    with SessionLocal() as s:
        from app.db import use_tenant
        use_tenant(s, business_id=bid)
        stored = s.scalar(select(PageLock.password_hash).where(PageLock.page_id == "pg_wholesale"))
    assert stored and "partners2026" not in stored and stored.startswith("scrypt$")

    # Wrong password, an unprotected page, then the right one
    assert unlock("wrong-guess").status_code == 403
    assert unlock("x", page="nope").status_code == 404
    token = unlock("partners2026").json()["token"]
    full = client.get("/public/site", params={"host": HOST, "unlock": [token]}).json()
    assert full["locked"] == [] and SECRET in json.dumps(full) and "Secret item 42" in json.dumps(full)
    # A forged or tampered token opens nothing
    for bad in (token[:-2] + "00", "pg_wholesale.99999999999.abc", "junk"):
        assert client.get("/public/site", params={"host": HOST, "unlock": [bad]}).json()["locked"] == ["pg_wholesale"]
    # Changing the password signs everyone out
    client.put(f"{url}/locks/pg_wholesale", json={"password": "newpassword9"}, headers=OWNER)
    assert client.get("/public/site", params={"host": HOST, "unlock": [token]}).json()["locked"] == ["pg_wholesale"]
    # Too many guesses in a minute are refused
    page_locks._tries.clear()
    codes = [unlock(f"guess{i}").status_code for i in range(12)]
    assert codes[:10] == [403] * 10 and codes[10:] == [429, 429]
    page_locks._tries.clear()
    # Taking the password away: the page is still protected (marked in the design) and nobody gets in
    assert client.delete(f"{url}/locks/pg_wholesale", headers=OWNER).status_code == 204
    assert unlock("newpassword9").status_code == 403


def test_tokens_and_home_page() -> None:
    h = page_locks.hash_password("hello123")
    assert page_locks.check_password("hello123", h) and not page_locks.check_password("hello124", h)
    t = page_locks.make_token("p1", h, now=1000)
    assert page_locks.token_page(t, {"p1": h}, now=1001) == "p1"
    assert page_locks.token_page(t, {"p1": h}, now=1000 + 31 * 86400) is None  # expired after 30 days
    assert page_locks.token_page(t, {"p2": h}, now=1001) is None
    # The home page and item pages can't be protected
    design = {"pages": [{"id": "home", "path": "/", "rootId": "r", "lock": {}}, {"id": "it", "path": "/team/:item", "collection": "c", "rootId": "r", "lock": {}}], "nodes": {"r": {"children": []}}}
    assert page_locks.locked_pages(design) == [] and page_locks.strip_locked(design) is design
