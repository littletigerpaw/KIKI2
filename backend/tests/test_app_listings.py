"""App store listings, published by each business under its own Google Play and Apple accounts: KIKI suggests
an app ID and keeps the listing text; the business records its progress, fingerprint and store links; the store
serves assetlinks.json and shows store badges once live; KIKI admin has an overview."""

from fastapi.testclient import TestClient

from tests.conftest import auth
from tests.test_admin import ADMIN as KIKI

OWNER = auth("owner@listapp.com")
HOST = {"host": "listapp.kiki.localhost"}
PLAY = "https://play.google.com/store/apps/details?id=com.listapp.app"
APPLE = "https://apps.apple.com/us/app/glow-beauty/id1234567890"


def test_business_publishes_its_own_apps(client: TestClient) -> None:
    bid = client.post("/businesses", json={"name": "Glow Beauty Studio", "slug": "listapp", "industry": "beauty"}, headers=OWNER).json()["id"]
    url = f"/businesses/{bid}/app-listing"
    first = client.get(url, headers=OWNER).json()
    assert first["android_account"] == "own" and first["android_package"] == "com.listapp.app" and first["details"]["category"] == "Beauty"
    assert client.post(f"{url}/request", headers=OWNER).status_code in (404, 405)  # nothing is sent to KIKI any more

    details = {"title": "Glow Beauty", "short_description": "Book hair, nails and makeup in seconds.", "description": "Book, buy and get reminders.",
               "category": "Beauty", "support_email": "hello@glow.com", "privacy_url": "https://glow.example/privacy"}
    body = {"details": details, "android_package": "com.listapp.app", "android_status": "building"}
    assert client.put(url, json={**body, "android_package": "not a package"}, headers=OWNER).status_code == 422
    assert client.put(url, json={**body, "android_url": "https://evil.example/app"}, headers=OWNER).status_code == 422
    assert client.put(url, json={**body, "android_sha256": "<script>"}, headers=OWNER).status_code == 422
    assert client.put(url, json=body, headers=OWNER).json()["android_status"] == "building"
    assert client.get("/public/app-links", params=HOST).json() == []  # no fingerprint yet

    # Submitted, then live: the fingerprint names the app; the badge shows only once live
    client.put(url, json={**body, "android_status": "in_review", "android_sha256": "aa:bb:cc, DD:EE:FF", "android_url": PLAY}, headers=OWNER)
    links = client.get("/public/app-links", params=HOST).json()
    assert links[0]["target"]["package_name"] == "com.listapp.app" and links[0]["target"]["sha256_cert_fingerprints"] == ["AA:BB:CC", "DD:EE:FF"]
    assert client.get("/public/business", params=HOST).json()["play_url"] is None
    client.put(url, json={**body, "android_status": "live", "android_sha256": "AA:BB:CC", "android_url": PLAY, "ios_status": "live", "ios_url": APPLE}, headers=OWNER)
    public = client.get("/public/business", params=HOST).json()
    assert public["play_url"] == PLAY and public["app_store_url"] == APPLE
    assert client.put(url, json={**body, "ios_url": "https://play.google.com/x"}, headers=OWNER).status_code == 422  # wrong store

    # Staff can't change it; KIKI sees it for support
    client.post(f"/businesses/{bid}/members", json={"email": "staff@listapp.com", "role": "staff"}, headers=OWNER)
    assert client.put(url, json=body, headers=auth("staff@listapp.com")).status_code == 403
    row = next(x for x in client.get("/admin/app-listings", headers=KIKI).json() if x["business_id"] == bid)
    assert row["android_account"] == "own" and row["ios_url"] == APPLE
