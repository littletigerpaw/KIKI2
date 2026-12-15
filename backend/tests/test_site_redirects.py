"""The front door's redirect list: only from the published design, with page addresses and extra languages."""

from fastapi.testclient import TestClient

from tests.conftest import auth

OWNER = auth("owner@redirects.com")
HOST = "redirshop.kiki.localhost"


def test_site_redirects(client: TestClient) -> None:
    bid = client.post("/businesses", json={"name": "Redir Shop", "slug": "redirshop", "industry": "retail"}, headers=OWNER).json()["id"]
    site = client.get(f"/businesses/{bid}/sites", headers=OWNER).json()[0]
    url = f"/businesses/{bid}/sites/{site['id']}"
    assert client.get("/public/site/redirects", params={"host": HOST}).json() == {"redirects": [], "pages": [], "languages": []}
    design = {**site["design"], "redirects": [{"from": "/old", "to": "/"}], "languages": {"main": "en", "others": ["fr"]}}
    client.put(f"{url}/design", json={"design": design}, headers=OWNER)
    # Not published yet: nothing
    assert client.get("/public/site/redirects", params={"host": HOST}).json()["redirects"] == []
    client.post(f"{url}/publish", headers=OWNER)
    got = client.get("/public/site/redirects", params={"host": HOST}).json()
    assert got["redirects"] == [{"from": "/old", "to": "/"}] and "/" in got["pages"] and got["languages"] == ["fr"]
    assert client.get("/public/site/redirects", params={"host": "nobody.kiki.localhost"}).status_code == 404
