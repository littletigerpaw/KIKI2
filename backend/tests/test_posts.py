"""News & blog posts: drafts stay private, publishing (now or scheduled) shows them on the store at /news,
addresses are made from titles and kept unique, pinned posts come first, only owners and admins write them."""

from datetime import UTC, datetime, timedelta

from fastapi.testclient import TestClient

from tests.conftest import auth

OWNER = auth("owner@postsapp.com")
HOST = {"host": "postsapp.kiki.localhost"}


def test_posts_from_draft_to_store(client: TestClient) -> None:
    bid = client.post("/businesses", json={"name": "Bean There", "slug": "postsapp", "industry": "restaurant"}, headers=OWNER).json()["id"]
    url = f"/businesses/{bid}/posts"

    draft = client.post(url, json={"title": "Our new fall menu!", "excerpt": "Pumpkin everything.", "body": "## Hello\n\nIt's here."}, headers=OWNER).json()
    assert draft["slug"] == "our-new-fall-menu" and draft["status"] == "draft" and draft["published_at"] is None
    assert client.get("/shop/posts", params=HOST).json() == {"posts": [], "more": False}  # drafts are private
    assert client.get("/shop/posts/our-new-fall-menu", params=HOST).status_code == 404

    same = client.post(url, json={"title": "Our new fall menu", "status": "published"}, headers=OWNER).json()
    assert same["slug"] == "our-new-fall-menu-2" and same["published_at"]  # unique address, published now
    later = (datetime.now(UTC) + timedelta(days=2)).isoformat()
    client.post(url, json={"title": "Holiday hours", "status": "published", "published_at": later}, headers=OWNER)  # scheduled
    pinned = client.post(url, json={"title": "Café café", "slug": "Big News!", "status": "published", "pinned": True,
                                    "published_at": "2026-01-01T09:00:00Z", "cover_image": "https://img.test/a.jpg", "cover_alt": "Latte art"},
                         headers=OWNER).json()
    assert pinned["slug"] == "big-news"

    live = client.get("/shop/posts", params=HOST).json()
    assert [p["slug"] for p in live["posts"]] == ["big-news", "our-new-fall-menu-2"]  # pinned first; the scheduled one waits
    assert "body" not in live["posts"][0]
    assert client.get("/shop/posts", params={**HOST, "limit": 1}).json()["more"] is True

    # Publishing the draft keeps its address; the full post includes the body
    client.put(f"{url}/{draft['id']}", json={**{k: draft[k] for k in ("title", "excerpt", "body")}, "status": "published"}, headers=OWNER)
    full = client.get("/shop/posts/our-new-fall-menu", params=HOST).json()
    assert full["body"] == "## Hello\n\nIt's here." and full["excerpt"] == "Pumpkin everything."

    # Unpublishing hides it again
    client.put(f"{url}/{draft['id']}", json={"title": "Our new fall menu!", "status": "draft"}, headers=OWNER)
    assert client.get("/shop/posts/our-new-fall-menu", params=HOST).status_code == 404

    assert client.post(url, json={"title": "x", "cover_image": "javascript:alert(1)"}, headers=OWNER).status_code == 422
    assert len(client.get(url, headers=OWNER).json()) == 4

    # Staff can't write posts; other businesses can't see them
    client.post(f"/businesses/{bid}/members", json={"email": "staff@postsapp.com", "role": "staff"}, headers=OWNER)
    assert client.post(url, json={"title": "Hi"}, headers=auth("staff@postsapp.com")).status_code == 403
    assert client.get(url, headers=auth("stranger@else.com")).status_code == 404
    assert client.delete(f"{url}/{draft['id']}", headers=OWNER).status_code == 204
    assert len(client.get(url, headers=OWNER).json()) == 3
