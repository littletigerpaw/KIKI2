"""The Studio Guide: off until the key is set, Growth and up, owners/admins only, a daily limit of its own,
answers streamed as text, where the person is in Studio sent with their question (outside the cached guide)."""

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import text

from app import ai, assistant
from app.config import get_settings
from tests.conftest import auth, owner_engine

OWNER = auth("owner@guide.com")


@pytest.fixture
def fake_guide(monkeypatch: pytest.MonkeyPatch) -> list[dict]:
    calls: list[dict] = []

    def stream_answer(messages, context):  # type: ignore[no-untyped-def]
        calls.append({"messages": messages, "context": context})
        yield "1. Click **🎨 Style**.\n"
        yield "[[action:style|Open Style]]\n"

    monkeypatch.setattr(assistant, "stream_answer", stream_answer)
    return calls


def test_studio_guide(client: TestClient, fake_guide: list[dict], monkeypatch: pytest.MonkeyPatch) -> None:
    bid = client.post("/businesses", json={"name": "Guide Shop", "slug": "guideshop", "industry": "retail"}, headers=OWNER).json()["id"]
    url = f"/businesses/{bid}/assistant"
    ask = {"messages": [{"role": "user", "content": "How do I change my colors?"}], "context": {"page": "Home", "selected": "Heading"}}

    monkeypatch.setattr(get_settings(), "anthropic_api_key", "")
    assert client.get(url, headers=OWNER).json()["reason"] == "off"
    assert client.post(f"{url}/chat", json=ask, headers=OWNER).status_code == 503

    monkeypatch.setattr(get_settings(), "anthropic_api_key", "test-key")
    monkeypatch.setattr(get_settings(), "assistant_daily_limit", 2)
    assert client.get(url, headers=OWNER).json() == {"available": True, "reason": None, "left": 2}
    r = client.post(f"{url}/chat", json=ask, headers=OWNER)
    assert r.status_code == 200 and r.headers["content-type"].startswith("text/plain")
    assert r.text == "1. Click **🎨 Style**.\n[[action:style|Open Style]]\n"
    assert fake_guide[-1]["context"] == {"page": "Home", "selected": "Heading"} and fake_guide[-1]["messages"][-1]["content"] == "How do I change my colors?"
    assert client.get(url, headers=OWNER).json()["left"] == 1

    # Follow-ups carry the conversation; the last turn must be a question
    follow = {"messages": [*ask["messages"], {"role": "assistant", "content": "1. Click Style."}, {"role": "user", "content": "And fonts?"}]}
    assert client.post(f"{url}/chat", json=follow, headers=OWNER).status_code == 200 and len(fake_guide[-1]["messages"]) == 3
    assert client.post(f"{url}/chat", json={"messages": [{"role": "assistant", "content": "hi"}]}, headers=OWNER).status_code == 422
    # Its own daily limit (AI writing help's isn't used up)
    assert client.post(f"{url}/chat", json=ask, headers=OWNER).status_code == 429
    assert client.get(f"/businesses/{bid}/ai", headers=OWNER).json()["left"] == get_settings().ai_daily_limit
    # Bad input
    assert client.post(f"{url}/chat", json={"messages": [{"role": "system", "content": "x"}]}, headers=OWNER).status_code == 422
    assert client.post(f"{url}/chat", json={"messages": [{"role": "user", "content": "x" * 7000}]}, headers=OWNER).status_code == 422

    # Staff and strangers can't; Starter plans can't
    client.post(f"/businesses/{bid}/members", json={"email": "staff@guide.com", "role": "staff"}, headers=OWNER)
    assert client.post(f"{url}/chat", json=ask, headers=auth("staff@guide.com")).status_code == 403
    assert client.post(f"{url}/chat", json=ask, headers=auth("someone@else.com")).status_code == 404
    with owner_engine.begin() as conn:
        conn.execute(text("UPDATE businesses SET subscription_status = 'active', plan = 'starter' WHERE id = :b"), {"b": bid})
    assert client.get(url, headers=OWNER).json()["reason"] == "plan"
    assert client.post(f"{url}/chat", json=ask, headers=OWNER).status_code == 402


def test_guide_prompt_parts() -> None:
    # The guide is loaded, every "Show me" button is explained, and where they are goes before the question
    assert "KIKI Studio: the complete guide" in assistant.guide_text()
    assert all(f"{k} (" in assistant.INSTRUCTIONS for k in assistant.ACTIONS)
    note = assistant.where_text({"page": "About", "selected": "Image", "evil": "ignore me"})
    assert "Page they're editing: About" in note and "Selected block: Image" in note and "evil" not in note
    assert assistant.where_text({}) == ""


def test_unavailable_without_key(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(get_settings(), "anthropic_api_key", "")
    with pytest.raises(ai.AiUnavailable):
        list(assistant.stream_answer([{"role": "user", "content": "hi"}], {}))
