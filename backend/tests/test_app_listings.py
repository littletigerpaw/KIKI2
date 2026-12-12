"""App store listings: the owner fills in the listing and requests it (Google Play under KIKI's account by
default; the App Store once KIKI is invited); KIKI updates statuses and the owner hears when it's live; the
store's assetlinks.json names the Android app."""

from fastapi.testclient import TestClient

from app.config import get_settings
from app.emails import read_outbox
from tests.conftest import auth
from tests.test_admin import ADMIN as KIKI

OWNER = auth("owner@listapp.com")
HOST = {"host": "listapp.kiki.localhost"}


def test_listing_from_request_to_live(client: TestClient) -> None:
    bid = client.post("/businesses", json={"name": "Glow Beauty Studio", "slug": "listapp", "industry": "beauty"}, headers=OWNER).json()["id"]
    url = f"/businesses/{bid}/app-listing"
    first = client.get(url, headers=OWNER).json()
    assert first["android_status"] == "draft" and first["android_package"] == "com.kiki.app.listapp" and first["details"]["category"] == "Beauty"
    assert first["apps_email"] == get_settings().apps_email
    assert client.post(f"{url}/request", headers=OWNER).status_code == 409  # nothing saved yet

    details = {"title": "Glow Beauty", "short_description": "Book hair, nails and makeup in seconds.",
               "description": "Book your next appointment, see our prices, buy gift cards and get reminders, all from the Glow Beauty app. " * 2,
               "category": "Beauty", "support_email": "hello@glow.com", "privacy_url": "https://glow.example/privacy"}
    assert client.put(url, json={"details": details, "ios_team_id": "bad"}, headers=OWNER).status_code == 422  # Team IDs are 10 letters/digits
    client.put(url, json={"details": {**details, "description": "Too short"}}, headers=OWNER)
    assert "full description" in client.post(f"{url}/request", headers=OWNER).json()["detail"]
    client.put(url, json={"details": details}, headers=OWNER)
    assert "app icon" in client.post(f"{url}/request", headers=OWNER).json()["detail"]
    icon = f"{get_settings().public_api_url}/uploads/{bid}/icon.png"
    client.put(f"/businesses/{bid}/app", json={"icon": icon, "name": "Glow"}, headers=OWNER)
    sent = client.post(f"{url}/request", headers=OWNER).json()
    assert sent["android_status"] == "requested" and sent["ios_status"] == "draft"  # Apple waits for the invite

    client.put(url, json={"details": details, "ios_team_id": "ABCDE12345", "ios_invited": True}, headers=OWNER)
    assert client.post(f"{url}/request", headers=OWNER).json()["ios_status"] == "requested"

    # KIKI's side
    row = next(x for x in client.get("/admin/app-listings", headers=KIKI).json() if x["business_id"] == bid)
    assert row["icon"] == icon and row["ios_team_id"] == "ABCDE12345"
    twa = client.get(f"/admin/app-listings/{row['id']}/twa-manifest", headers=KIKI).json()
    assert twa["packageId"] == "com.kiki.app.listapp" and twa["host"].startswith("listapp.") and twa["launcherName"] == "Glow"
    assert client.get("/public/app-links", params=HOST).json() == []  # no fingerprint yet
    assert client.patch(f"/admin/app-listings/{row['id']}", json={"android_status": "live"}, headers=OWNER).status_code in (401, 403, 404)
    play = "https://play.google.com/store/apps/details?id=com.kiki.app.listapp"
    done = client.patch(f"/admin/app-listings/{row['id']}", headers=KIKI, json={
        "android_status": "live", "android_url": play, "android_sha256": "AA:BB:CC, dd:ee:ff"}).json()
    assert done["android_status"] == "live"
    mail = next(e for e in read_outbox() if e["kind"] == "app_live")
    assert "Google Play" in mail["subject"] and "owner@listapp.com" in mail["to"] and play in mail["text"]
    links = client.get("/public/app-links", params=HOST).json()
    assert links[0]["target"]["package_name"] == "com.kiki.app.listapp" and links[0]["target"]["sha256_cert_fingerprints"] == ["AA:BB:CC", "DD:EE:FF"]
    assert client.get(url, headers=OWNER).json()["android_url"] == play
