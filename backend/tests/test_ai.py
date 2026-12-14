"""AI writing help: off until the key is set, Growth and up, owners/admins only, a daily limit, structured answers,
the business's own uploaded photos sent as image data (other photos by https address), never arbitrary addresses."""

import io

import pytest
from fastapi.testclient import TestClient
from PIL import Image
from sqlalchemy import text

from app import ai
from app.config import get_settings
from tests.conftest import auth, owner_engine

OWNER = auth("owner@aiapp.com")


def _png() -> bytes:
    buf = io.BytesIO()
    Image.new("RGB", (8, 8), (200, 80, 40)).save(buf, "PNG")
    return buf.getvalue()


@pytest.fixture
def fake_ai(monkeypatch: pytest.MonkeyPatch) -> list[dict]:
    calls: list[dict] = []

    def complete(system, content, schema, max_tokens=2000):  # type: ignore[no-untyped-def]
        calls.append({"system": system, "content": content, "schema": schema})
        props = schema["properties"]
        if "options" in props:
            return {"options": ['"Fresh bread daily"', "Baked with love", "Your neighborhood bakery", "extra"]}
        if "alt" in props:
            return {"alt": "A loaf of sourdough on a wooden board"}
        if "values" in props:
            return {"headline": "Baked fresh", "intro": "Hi.", "story": ["One", "Two"], "values": [{"title": "Local", "text": "Flour from nearby."}]}
        if "style" in props:
            return {"style": {"primary": "#aa3300", "background": "nothex", "text": "#222222", "fonts": "elegant"},
                    "pages": [{"name": "Home", "intro": "Hi", "sections": [{"kind": "hero", "title": "Bread", "text": "", "button": "", "items": []}]},
                              {"name": "Empty", "intro": "", "sections": [{"kind": "bogus", "title": "", "text": "", "button": "", "items": []}]}]}
        if "items" in props:
            return {"items": [{"id": "0", "text": "Pain frais"}, {"id": "9", "text": "not asked"}, {"id": "1", "text": " "}]}
        if "pages" in props:
            return {"pages": [{"name": "Services", "description": "What we bake"}, {"name": " ", "description": "dropped"}, {"name": "Visit us", "description": "Hours"}]}
        if "sections" in props:
            return {"name": "Summer camp", "intro": "Fun days.", "sections": [
                {"kind": "hero", "title": "Camp", "text": "Join us", "button": "Sign up", "items": []},
                {"kind": "nope", "title": "x", "text": "", "button": "", "items": []},
                {"kind": "faq", "title": "Questions", "text": "", "button": "", "items": [{"title": "Ages?", "text": "5-12"}, {"title": "", "text": "dropped"}]},
            ]}
        if "body" in props:
            return {"title": "Fall menu", "excerpt": "New things.", "body": "## Hello\n\nText."}
        return {"title": "Crumb Bakery | Fresh bread", "description": "Bread."}

    monkeypatch.setattr(ai, "complete", complete)
    return calls


def test_ai_writing(client: TestClient, fake_ai: list[dict], monkeypatch: pytest.MonkeyPatch) -> None:
    bid = client.post("/businesses", json={"name": "Crumb Bakery", "slug": "aiapp", "industry": "restaurant"}, headers=OWNER).json()["id"]
    url = f"/businesses/{bid}/ai"
    monkeypatch.setattr(get_settings(), "anthropic_api_key", "")
    assert client.get(url, headers=OWNER).json()["reason"] == "off"
    assert client.post(f"{url}/write", json={"task": "headline", "text": "bread"}, headers=OWNER).status_code == 503

    monkeypatch.setattr(get_settings(), "anthropic_api_key", "test-key")
    monkeypatch.setattr(get_settings(), "ai_daily_limit", 6)
    assert client.get(url, headers=OWNER).json() == {"available": True, "reason": None, "left": 6}

    r = client.post(f"{url}/write", json={"task": "headline", "text": "We bake bread", "notes": "playful"}, headers=OWNER).json()
    assert r["options"] == ["Fresh bread daily", "Baked with love", "Your neighborhood bakery"] and r["left"] == 5
    prompt = fake_ai[-1]["content"][0]["text"]
    assert "Crumb Bakery" in prompt and "playful" in prompt and "<text>\nWe bake bread\n</text>" in prompt
    assert "Never invent facts" in fake_ai[-1]["system"]
    assert client.post(f"{url}/write", json={"task": "fix", "text": "teh bred"}, headers=OWNER).json()["options"] == ["Fresh bread daily"]
    assert client.post(f"{url}/write", json={"task": "friendlier", "text": ""}, headers=OWNER).status_code == 422
    assert client.post(f"{url}/write", json={"task": "about"}, headers=OWNER).json()["values"][0]["title"] == "Local"
    assert client.post(f"{url}/write", json={"task": "post", "text": "our fall menu"}, headers=OWNER).json()["body"].startswith("## ")
    assert client.post(f"{url}/write", json={"task": "seo", "text": "Home"}, headers=OWNER).json()["title"].startswith("Crumb")
    monkeypatch.setattr(get_settings(), "ai_daily_limit", 7)
    page = client.post(f"{url}/write", json={"task": "page", "text": "kids summer camp", "notes": "Site: Crumb"}, headers=OWNER).json()
    assert page["name"] == "Summer camp" and [x["kind"] for x in page["sections"]] == ["hero", "faq"]
    assert page["sections"][1]["items"] == [{"title": "Ages?", "text": "5-12"}]
    assert "contact-form" in fake_ai[-1]["schema"]["properties"]["sections"]["items"]["properties"]["kind"]["enum"]
    assert "<site>\nSite: Crumb" in fake_ai[-1]["content"][0]["text"]
    assert client.post(f"{url}/write", json={"task": "page", "text": "camp"}, headers=OWNER).status_code == 422
    monkeypatch.setattr(get_settings(), "ai_daily_limit", 8)
    monkeypatch.setattr(get_settings(), "ai_daily_limit", 9)
    tr = client.post(f"{url}/translate", json={"language": "French", "items": [{"id": "0", "text": "Fresh bread"}, {"id": "1", "text": "Order"}]}, headers=OWNER).json()
    assert tr["items"] == [{"id": "0", "text": "Pain frais"}] and "into French" in fake_ai[-1]["content"][0]["text"]
    assert client.post(f"{url}/translate", json={"language": "French", "items": []}, headers=OWNER).status_code == 422
    plan = client.post(f"{url}/write", json={"task": "sitemap", "text": "a bakery", "notes": "Pages already: Home, About"}, headers=OWNER).json()
    assert [p["name"] for p in plan["pages"]] == ["Services", "Visit us"] and "Pages already: Home, About" in fake_ai[-1]["content"][0]["text"]

    # Photos: the business's own upload goes as image data; other https photos by address; nothing else
    photo = client.post(f"/businesses/{bid}/uploads", files={"file": ("bread.png", _png(), "image/png")}, headers=OWNER).json()["url"]
    alt = client.post(f"{url}/describe-image", json={"src": photo}, headers=OWNER).json()
    assert alt["alt"].startswith("A loaf") and alt["left"] == 0
    image = fake_ai[-1]["content"][0]
    assert image["source"]["type"] == "base64" and image["source"]["media_type"] in ("image/png", "image/jpeg", "image/webp")

    # The daily limit
    assert client.post(f"{url}/write", json={"task": "headline", "text": "x"}, headers=OWNER).status_code == 429
    monkeypatch.setattr(get_settings(), "ai_daily_limit", 50)
    rb = client.post(f"{url}/rebuild", json={"images": [photo], "text": "Open 7-3"}, headers=OWNER).json()
    assert rb["style"] == {"primary": "#aa3300", "background": "#ffffff", "text": "#222222", "fonts": "elegant"} and [p["name"] for p in rb["pages"]] == ["Home"]
    assert fake_ai[-1]["content"][0]["source"]["type"] == "base64" and "Open 7-3" in fake_ai[-1]["content"][-1]["text"]
    assert client.post(f"{url}/rebuild", json={}, headers=OWNER).status_code == 422
    assert client.post(f"{url}/rebuild", json={"images": ["file:///etc/passwd"]}, headers=OWNER).status_code == 422
    assert client.post(f"{url}/describe-image", json={"src": "https://images.test/a.jpg"}, headers=OWNER).status_code == 200
    assert fake_ai[-1]["content"][0]["source"] == {"type": "url", "url": "https://images.test/a.jpg"}
    for bad in ("http://localhost:8000/secret", "file:///etc/passwd", f"{get_settings().public_api_url}/uploads/{bid}/../../x.png"):
        assert client.post(f"{url}/describe-image", json={"src": bad}, headers=OWNER).status_code == 422

    # Owners and admins only; strangers see nothing
    client.post(f"/businesses/{bid}/members", json={"email": "staff@aiapp.com", "role": "staff"}, headers=OWNER)
    assert client.post(f"{url}/write", json={"task": "headline", "text": "x"}, headers=auth("staff@aiapp.com")).status_code == 403
    assert client.get(url, headers=auth("stranger@else.com")).status_code == 404


def test_ai_plan_gate(client: TestClient, fake_ai: list[dict], monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(get_settings(), "anthropic_api_key", "test-key")
    bid = client.post("/businesses", json={"name": "Starter Co", "slug": "aistarter", "industry": "retail"}, headers=OWNER).json()["id"]
    with owner_engine.begin() as conn:
        conn.execute(text("UPDATE businesses SET subscription_status = 'active', plan = 'starter' WHERE id = :b"), {"b": bid})
    assert client.get(f"/businesses/{bid}/ai", headers=OWNER).json()["reason"] == "plan"
    assert client.post(f"/businesses/{bid}/ai/write", json={"task": "headline", "text": "x"}, headers=OWNER).status_code == 402
    with owner_engine.begin() as conn:
        conn.execute(text("UPDATE businesses SET plan = 'growth' WHERE id = :b"), {"b": bid})
    assert client.get(f"/businesses/{bid}/ai", headers=OWNER).json()["available"] is True
