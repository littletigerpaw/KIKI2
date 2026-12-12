"""Client galleries: a photographer uploads a shoot and sends a private link; the client hearts up to the
limit and sends their picks; the team is told; expired galleries close; only photographers' stores have it."""

from datetime import date, timedelta

from fastapi.testclient import TestClient

from app.config import get_settings
from app.emails import read_outbox
from tests.conftest import auth

OWNER = auth("owner@goldenhour.com")
HOST = {"host": "goldenhour.kiki.localhost"}
KIM = {"Authorization": "Bearer dev-customer:kim@mail.com"}


def test_gallery_from_upload_to_picks(client: TestClient) -> None:
    bid = client.post("/businesses", json={"name": "Golden Hour", "slug": "goldenhour", "industry": "creative"}, headers=OWNER).json()["id"]
    assert client.get("/public/business", params=HOST).json()["has_galleries"] is True  # creative gets it by default
    url = f"/businesses/{bid}/galleries"
    g = client.post(url, json={"title": "Fall family portraits", "client_name": "Kim Lee", "email": "Kim@Mail.com", "max_picks": 2,
                               "message": "Loved this shoot!"}, headers=OWNER)
    assert g.status_code == 201, g.text
    g = g.json()
    assert g["status"] == "draft" and g["link"].endswith(f"/gallery/{g['link'].rsplit('/', 1)[1]}")
    token = g["link"].rsplit("/", 1)[1]
    assert client.get(f"/shop/galleries/{token}", params=HOST).status_code == 404  # not sent yet
    assert client.post(f"{url}/{g['id']}/send", headers=OWNER).status_code == 409  # no photos

    root = f"{get_settings().public_api_url}/uploads/{bid}"
    assert client.put(f"{url}/{g['id']}/photos", json=[{"url": "https://elsewhere.example/a.jpg"}], headers=OWNER).status_code == 422
    photos = [{"url": f"{root}/{i}.jpg", "caption": f"#{i}"} for i in range(4)] + [{"url": f"{root}/0.jpg"}]
    assert len(client.put(f"{url}/{g['id']}/photos", json=photos, headers=OWNER).json()["photos"]) == 4  # duplicate dropped
    client.post(f"{url}/{g['id']}/send", headers=OWNER)
    mail = next(e for e in read_outbox() if e["kind"] == "gallery_ready")
    assert mail["to"] == ["kim@mail.com"] and "up to 2" in mail["text"] and token in mail["text"]

    picks = f"/shop/galleries/{token}/picks"
    view = client.get(f"/shop/galleries/{token}", params=HOST).json()
    assert view["title"] == "Fall family portraits" and len(view["photos"]) == 4 and view["allow_download"] is False
    assert client.post(f"{picks}/send", params=HOST).status_code == 409  # nothing hearted
    assert client.put(picks, params=HOST, json={"picks": [f"{root}/0.jpg", f"{root}/1.jpg", f"{root}/2.jpg"]}).status_code == 422  # over the limit
    saved = client.put(picks, params=HOST, json={"picks": [f"{root}/1.jpg", "https://evil.example/x.jpg", f"{root}/3.jpg"]}).json()
    assert saved["picks"] == [f"{root}/1.jpg", f"{root}/3.jpg"]
    assert client.post(f"{picks}/send", params=HOST).json()["picks_sent_at"]
    assert any(e["kind"] == "gallery_picks" and "owner@goldenhour.com" in e["to"] for e in read_outbox())

    # In Kim's store account.
    mine = client.get("/shop/galleries", params=HOST, headers=KIM).json()
    assert [m["title"] for m in mine] == ["Fall family portraits"] and mine[0]["photos"] == 4

    # Removing a photo drops it from the picks; expiry closes the link.
    team = client.put(f"{url}/{g['id']}/photos", json=photos[:3], headers=OWNER).json()
    assert team["picks"] == [f"{root}/1.jpg"]
    body = {k: team[k] for k in ("title", "client_name", "email", "max_picks", "allow_download", "message")}
    client.put(f"{url}/{g['id']}", json={**body, "expires_on": (date.today() - timedelta(days=1)).isoformat()}, headers=OWNER)
    assert client.get(f"/shop/galleries/{token}", params=HOST).status_code == 410
    assert client.get("/shop/galleries", params=HOST, headers=KIM).json() == []


def test_only_with_the_tool_on(client: TestClient) -> None:
    client.post("/businesses", json={"name": "Corner Shop", "slug": "cornershop", "industry": "retail"}, headers=OWNER)
    assert client.get("/shop/galleries/whatever", params={"host": "cornershop.kiki.localhost"}).status_code == 404
