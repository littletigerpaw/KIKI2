"""KIKI Studio saves: owners and admins save the draft (staff can't); once Studio launches, only businesses
with Studio access (bought, a KIKI design, or Premium) can; publishing makes the draft live."""

import pytest
from fastapi.testclient import TestClient

from app.config import get_settings
from tests.conftest import auth

OWNER = auth("owner@studio.com")


def test_save_and_publish_rules(client: TestClient, monkeypatch: pytest.MonkeyPatch) -> None:
    bid = client.post("/businesses", json={"name": "Studio Shop", "slug": "studioshop", "industry": "retail"}, headers=OWNER).json()["id"]
    client.post(f"/businesses/{bid}/members", json={"email": "staff@studio.com", "role": "staff"}, headers=OWNER)
    site = client.get(f"/businesses/{bid}/sites", headers=OWNER).json()[0]
    url = f"/businesses/{bid}/sites/{site['id']}"
    design = {**site["design"], "name": "Redesigned"}

    assert client.put(f"{url}/design", json={"design": design}, headers=auth("staff@studio.com")).status_code == 403
    saved = client.put(f"{url}/design", json={"design": design}, headers=OWNER).json()
    assert saved["has_changes"] is True
    assert client.post(f"{url}/publish", headers=OWNER).json()["has_changes"] is False

    monkeypatch.setattr(get_settings(), "studio_live", True)  # after launch, Studio is a purchase
    res = client.put(f"{url}/design", json={"design": design}, headers=OWNER)
    assert res.status_code == 402 and "KIKI Studio" in res.json()["detail"]


def test_version_history(client: TestClient) -> None:
    bid = client.post("/businesses", json={"name": "History Shop", "slug": "historyshop", "industry": "retail"}, headers=OWNER).json()["id"]
    site = client.get(f"/businesses/{bid}/sites", headers=OWNER).json()[0]
    url = f"/businesses/{bid}/sites/{site['id']}"
    for name in ["First look", "Second look"]:
        client.put(f"{url}/design", json={"design": {**site["design"], "name": name}}, headers=OWNER)
        client.post(f"{url}/publish", headers=OWNER)
    client.put(f"{url}/design", json={"design": {**site["design"], "name": "Work in progress"}}, headers=OWNER)
    history = client.get(f"{url}/versions", headers=OWNER).json()
    assert len(history) == 2 and history[0]["live"] and not history[1]["live"] and history[0]["published_by"] == "owner@studio.com"

    back = client.post(f"{url}/versions/{history[1]['id']}/restore", headers=OWNER).json()
    assert back["design"]["name"] == "First look" and back["has_changes"] is True  # in the editor, not live yet
    assert client.get("/public/site", params={"host": "historyshop.kiki.localhost"}).json()["design"]["name"] == "Second look"

    # Named checkpoints of the working copy, listed with publishes; any version's design can be loaded to compare
    cp = client.post(f"{url}/versions", json={"label": "Before the big change"}, headers=OWNER)
    assert cp.status_code == 201 and cp.json()["kind"] == "checkpoint" and cp.json()["label"] == "Before the big change"
    history = client.get(f"{url}/versions", headers=OWNER).json()
    assert [v["kind"] for v in history] == ["checkpoint", "publish", "publish"] and history[1]["live"] and not history[0]["live"]
    assert client.get(f"{url}/versions/{cp.json()['id']}", headers=OWNER).json()["design"]["name"] == "First look"
    assert client.post(f"{url}/versions", json={"label": ""}, headers=OWNER).status_code == 422

    client.post(f"/businesses/{bid}/members", json={"email": "staff@studio.com", "role": "staff"}, headers=OWNER)
    assert client.get(f"{url}/versions", headers=auth("staff@studio.com")).status_code == 403
    assert client.get(f"{url}/versions/{cp.json()['id']}", headers=auth("staff@studio.com")).status_code == 403
    assert client.post(f"{url}/versions", json={"label": "x"}, headers=auth("staff@studio.com")).status_code == 403


def test_saved_sections(client: TestClient) -> None:
    bid = client.post("/businesses", json={"name": "Saver", "slug": "saver", "industry": "retail"}, headers=OWNER).json()["id"]
    url = f"/businesses/{bid}/saved-sections"
    fragment = {"rootId": "a", "nodes": {"a": {"id": "a", "type": "container", "props": {"direction": "column", "gap": 8}, "style": {}, "children": []}}}
    assert client.post(url, json={"name": "Bad", "fragment": {"rootId": "x", "nodes": {}}}, headers=OWNER).status_code == 422
    made = client.post(url, json={"name": "Spring promo", "fragment": fragment}, headers=OWNER).json()
    assert made["name"] == "Spring promo" and made["fragment"]["rootId"] == "a"
    assert [s["name"] for s in client.get(url, headers=OWNER).json()] == ["Spring promo"]
    client.post(f"/businesses/{bid}/members", json={"email": "staff@studio.com", "role": "staff"}, headers=OWNER)
    assert client.get(url, headers=auth("staff@studio.com")).status_code == 403
    assert client.delete(f"{url}/{made['id']}", headers=OWNER).status_code == 204
    assert client.get(url, headers=OWNER).json() == []
