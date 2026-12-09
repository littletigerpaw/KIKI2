"""Industry starter templates: every industry (and style) starts with content that works."""

import pytest
from fastapi.testclient import TestClient

from app.catalog import DEFAULT_MODULES, INDUSTRIES
from app.starters import INDUSTRY_STYLES, STARTER_NOTES, TEMPLATES
from tests.conftest import auth

OWNER = auth("owner@biz.com")

CASES = [(i, s) for i in INDUSTRIES for s in (INDUSTRY_STYLES.get(i) or {None: None})]


@pytest.mark.parametrize(("industry", "style"), CASES)
def test_every_industry_starts_with_working_content(client: TestClient, industry: str, style: str | None) -> None:
    res = client.post("/businesses", json={"name": "Test Biz", "slug": "testbiz", "industry": industry, "style": style}, headers=OWNER)
    assert res.status_code == 201, res.text
    url, host = f"/businesses/{res.json()['id']}", {"host": "testbiz.kiki.localhost"}
    on = {m["module"] for m in client.get(url, headers=OWNER).json()["modules"] if m["enabled"]}
    assert on == set(DEFAULT_MODULES[industry])

    template = (TEMPLATES.get(industry) or {}).get(style or "", {})
    services = client.get(f"{url}/services", headers=OWNER).json() if "bookings" in on else []
    assert len(services) == len(template.get("services", [])) or industry == "fitness"
    for s in services:  # every service can be shown and booked from the store
        assert client.get(f"/shop/services/{s['id']}/days", params=host).status_code == 200
    if template.get("events"):
        assert len(client.get("/shop/events", params=host).json()) == len(template["events"])
    if template.get("rentals"):
        assert len(client.get("/shop/rentals", params=host).json()) == len(template["rentals"])
    if template.get("packs"):
        assert len(client.get("/shop/packs", params=host).json()) == len(template["packs"])
    if template.get("plans"):
        assert len(client.get(f"{url}/member-plans", headers=OWNER).json()) == len(template["plans"])
    if template.get("waiver"):
        assert len(client.get(f"{url}/waiver-forms", headers=OWNER).json()) == 1
    if template.get("hours"):
        assert client.get(f"{url}/hours", headers=OWNER).json()["hours"]
    assert client.get("/public/business", params=host).status_code == 200
    if industry in TEMPLATES or industry == "fitness":
        assert STARTER_NOTES[industry]


def test_styles_are_checked(client: TestClient) -> None:
    assert client.post("/businesses", json={"name": "Bar", "slug": "bar1", "industry": "nightlife", "style": "yoga"}, headers=OWNER).status_code == 422
    assert client.post("/businesses", json={"name": "Shop", "slug": "shop1", "industry": "retail", "style": "bar"}, headers=OWNER).status_code == 422
    cat = client.get("/catalog").json()
    assert cat["styles"]["nightlife"]["comedy"] == "Comedy club" and "kids" in cat["industries"] and cat["starter_notes"]["stays"]
