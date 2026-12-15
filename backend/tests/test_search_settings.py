"""Search engine verification codes: pasted as a code or a whole <meta> tag, only the code kept, shown to the store."""

from fastapi.testclient import TestClient

from tests.conftest import auth

OWNER = auth("owner@seo.com")


def test_search_settings(client: TestClient) -> None:
    bid = client.post("/businesses", json={"name": "Seo Shop", "slug": "seoshop", "industry": "retail"}, headers=OWNER).json()["id"]
    url = f"/businesses/{bid}/search-settings"
    assert client.get(url, headers=OWNER).json() == {"google": "", "bing": ""}
    tag = '<meta name="google-site-verification" content="AbC_123-xyz987654321" />'
    r = client.put(url, json={"google": tag, "bing": "  1A2B3C4D5E6F7A8B9C0D  "}, headers=OWNER).json()
    assert r == {"google": "AbC_123-xyz987654321", "bing": "1A2B3C4D5E6F7A8B9C0D"}
    store = client.get("/public/business", params={"host": "seoshop.kiki.localhost"}).json()
    assert store["google_verification"] == "AbC_123-xyz987654321" and store["bing_verification"] == "1A2B3C4D5E6F7A8B9C0D"
    assert client.put(url, json={"google": '"><script>alert(1)</script>'}, headers=OWNER).status_code == 422
    assert client.put(url, json={"google": "", "bing": ""}, headers=OWNER).json() == {"google": "", "bing": ""}
    client.post(f"/businesses/{bid}/members", json={"email": "staff@seo.com", "role": "staff"}, headers=OWNER)
    assert client.put(url, json={"google": "AbCdEfGh12345"}, headers=auth("staff@seo.com")).status_code == 403
