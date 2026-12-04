"""Custom domains: adding, DNS instructions, verifying (DNS faked), main address, HTTPS allow-list."""

import pytest
from fastapi.testclient import TestClient

from app import domains
from tests.conftest import auth

OWNER = auth("owner@luna.com")
STAFF = auth("staff@luna.com")
OTHER = auth("leo@other.com")


@pytest.fixture
def luna(client: TestClient) -> str:
    bid = client.post("/businesses", json={"name": "Luna", "slug": "luna", "industry": "retail"}, headers=OWNER).json()["id"]
    client.post(f"/businesses/{bid}/members", json={"email": "staff@luna.com", "role": "staff"}, headers=OWNER)
    return bid


def test_adding_domains_and_dns_instructions(client: TestClient, luna: str) -> None:
    url = f"/businesses/{luna}/domains"
    assert client.post(url, json={"hostname": "www.luna-shop.com"}, headers=STAFF).status_code == 403
    for bad in ["not a domain", "luna.kiki.localhost", "kiki.localhost", "http://"]:
        assert client.post(url, json={"hostname": bad}, headers=OWNER).status_code == 422, bad
    www = client.post(url, json={"hostname": "https://WWW.Luna-Shop.com/products"}, headers=OWNER).json()
    assert (www["hostname"], www["verified"], www["kind"]) == ("www.luna-shop.com", False, "custom")
    cname, txt = www["records"]
    assert (cname["type"], cname["name"], cname["value"]) == ("CNAME", "www", "domains.kiki.localhost")
    assert txt["type"] == "TXT" and txt["name"] == "_kiki-verify.www" and txt["value"].startswith("kiki-")
    bare = client.post(url, json={"hostname": "luna-shop.com"}, headers=OWNER).json()
    assert [(r["type"], r["name"]) for r in bare["records"]] == [("A", "@"), ("TXT", "_kiki-verify")]
    # Someone else can't take an address that's already connected.
    other = client.post("/businesses", json={"name": "Other", "slug": "other", "industry": "retail"}, headers=OTHER).json()["id"]
    assert client.post(f"/businesses/{other}/domains", json={"hostname": "www.luna-shop.com"}, headers=OTHER).status_code == 409
    listed = client.get(url, headers=OWNER).json()
    assert [d["hostname"] for d in listed][0] == "luna.kiki.localhost"  # the main address first


def test_verifying_with_dns(client: TestClient, luna: str, monkeypatch: pytest.MonkeyPatch) -> None:
    dns: dict[tuple[str, str], list[str]] = {}
    monkeypatch.setattr(domains, "_lookup", lambda name, kind: dns.get((name, kind), []))
    added = client.post(f"/businesses/{luna}/domains", json={"hostname": "www.luna-shop.com"}, headers=OWNER).json()
    check = f"/businesses/{luna}/domains/www.luna-shop.com/check"

    assert "can't see either record" in client.post(check, headers=OWNER).json()["problem"]
    dns[("www.luna-shop.com", "CNAME")] = ["domains.kiki.localhost"]
    assert "TXT record" in client.post(check, headers=OWNER).json()["problem"]
    assert client.get("/shop/products", params={"host": "www.luna-shop.com"}).status_code == 404  # not until verified
    assert client.get("/domains/tls-allowed", params={"domain": "www.luna-shop.com"}).status_code == 404

    dns[("_kiki-verify.www.luna-shop.com", "TXT")] = [added["records"][1]["value"]]
    done = client.post(check, headers=OWNER).json()
    assert done["verified"] is True and done["problem"] is None and done["records"] == []
    assert client.get("/domains/tls-allowed", params={"domain": "WWW.luna-shop.com"}).status_code == 200
    assert client.get("/domains/tls-allowed", params={"domain": "random.example.com"}).status_code == 404
    assert client.get("/domains/tls-allowed", params={"domain": "luna.kiki.localhost"}).status_code == 200

    # It becomes the main address; removing it brings the free one back.
    listed = client.post(f"/businesses/{luna}/domains/www.luna-shop.com/primary", headers=OWNER).json()
    assert [(d["hostname"], d["is_primary"]) for d in listed][0] == ("www.luna-shop.com", True)
    assert client.get(f"/businesses/{luna}", headers=OWNER).json()["domains"][0]["hostname"] == "www.luna-shop.com"
    assert client.delete(f"/businesses/{luna}/domains/luna.kiki.localhost", headers=OWNER).status_code == 409
    assert client.delete(f"/businesses/{luna}/domains/www.luna-shop.com", headers=OWNER).status_code == 204
    assert [d["hostname"] for d in client.get(f"/businesses/{luna}/domains", headers=OWNER).json() if d["is_primary"]] == ["luna.kiki.localhost"]


def test_local_domains_verify_without_dns(client: TestClient, luna: str) -> None:
    client.post(f"/businesses/{luna}/domains", json={"hostname": "lunaboutique.localhost"}, headers=OWNER)
    assert client.post(f"/businesses/{luna}/domains/{'lunaboutique.localhost'}/primary", headers=OWNER).status_code == 409  # verify first
    assert client.post(f"/businesses/{luna}/domains/lunaboutique.localhost/check", headers=OWNER).json()["verified"] is True
    assert client.get("/shop/products", params={"host": "lunaboutique.localhost"}).status_code == 200  # the store answers on it

