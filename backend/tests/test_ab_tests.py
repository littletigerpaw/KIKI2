"""A/B tests: visitors' views and goals are counted only for tests on the published site; owners see results."""

from fastapi.testclient import TestClient

from tests.conftest import auth

OWNER = auth("owner@abtest.com")
HOST = "abshop.kiki.localhost"


def _event(client: TestClient, body: str, host: str = HOST):
    return client.post("/shop/ab", params={"host": host}, content=body, headers={"Content-Type": "text/plain"})


def test_ab_counts(client: TestClient) -> None:
    bid = client.post("/businesses", json={"name": "AB Shop", "slug": "abshop", "industry": "retail"}, headers=OWNER).json()["id"]
    site = client.get(f"/businesses/{bid}/sites", headers=OWNER).json()[0]
    url = f"/businesses/{bid}/sites/{site['id']}"
    design = {**site["design"], "experiments": [{"id": "exp_1", "name": "Headline", "nodeId": "x", "variantId": "y", "goal": "click", "startedAt": "2026-12-14"}]}
    client.put(f"{url}/design", json={"design": design}, headers=OWNER)
    # Not published yet: nothing counted
    assert _event(client, '{"exp":"exp_1","variant":"a","event":"view"}').status_code == 204
    assert client.get(f"/businesses/{bid}/ab", headers=OWNER).json() == {}
    client.post(f"{url}/publish", headers=OWNER)
    for body in ['{"exp":"exp_1","variant":"a","event":"view"}', '{"exp":"exp_1","variant":"b","event":"view"}',
                 '{"exp":"exp_1","variant":"b","event":"view"}', '{"exp":"exp_1","variant":"b","event":"convert"}',
                 '{"exp":"other","variant":"a","event":"view"}']:
        assert _event(client, body).status_code == 204
    assert client.get(f"/businesses/{bid}/ab", headers=OWNER).json() == {"exp_1": {"a": {"views": 1, "conversions": 0}, "b": {"views": 2, "conversions": 1}}}
    # Junk is refused
    assert _event(client, '{"exp":"exp_1","variant":"c","event":"view"}').status_code == 422
    assert _event(client, "not json").status_code == 422
    assert _event(client, '{"exp":"../x","variant":"a","event":"view"}').status_code == 422
    assert _event(client, "x" * 600).status_code == 413
    # Owners and admins only; reset
    client.post(f"/businesses/{bid}/members", json={"email": "staff@abtest.com", "role": "staff"}, headers=OWNER)
    assert client.get(f"/businesses/{bid}/ab", headers=auth("staff@abtest.com")).status_code == 403
    assert client.delete(f"/businesses/{bid}/ab/exp_1", headers=OWNER).status_code == 204
    assert client.get(f"/businesses/{bid}/ab", headers=OWNER).json() == {}
