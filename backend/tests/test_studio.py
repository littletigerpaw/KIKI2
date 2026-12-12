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
