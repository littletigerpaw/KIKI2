"""Claude, through Anthropic's official SDK, for AI writing help (app/api/ai.py).

Off until ANTHROPIC_API_KEY is set. Every answer comes back as JSON matching a schema (structured output),
so callers never have to pick text apart. Tests replace `complete`.
"""

import json
from functools import lru_cache
from typing import Any

import anthropic

from app.config import get_settings


class AiUnavailable(Exception):
    """AI writing help can't answer right now (not set up, busy, or the request was refused)."""


def configured() -> bool:
    return bool(get_settings().anthropic_api_key)


@lru_cache
def _client(key: str) -> anthropic.Anthropic:
    return anthropic.Anthropic(api_key=key, timeout=60.0, max_retries=2)


def complete(system: str, content: list[dict[str, Any]], schema: dict[str, Any], max_tokens: int = 2000) -> dict[str, Any]:
    """Asks Claude and returns its answer as a dict shaped by `schema`."""
    s = get_settings()
    if not s.anthropic_api_key:
        raise AiUnavailable("AI writing help isn't set up yet")
    try:
        response = _client(s.anthropic_api_key).messages.create(
            model=s.ai_model,
            max_tokens=max_tokens,
            system=system,
            messages=[{"role": "user", "content": content}],
            output_config={"effort": "low", "format": {"type": "json_schema", "schema": schema}},
        )
    except anthropic.RateLimitError as e:
        raise AiUnavailable("AI writing help is busy. Try again in a minute") from e
    except anthropic.AuthenticationError as e:
        raise AiUnavailable("AI writing help isn't set up correctly (check ANTHROPIC_API_KEY)") from e
    except (anthropic.APIConnectionError, anthropic.APITimeoutError) as e:
        raise AiUnavailable("Couldn't reach the AI service. Try again") from e
    except anthropic.BadRequestError as e:
        raise AiUnavailable("The AI couldn't work with that. Try different text or another photo") from e
    except anthropic.APIStatusError as e:
        raise AiUnavailable("AI writing help had a problem. Try again") from e
    if response.stop_reason == "refusal":
        raise AiUnavailable("The AI won't write that. Try rewording it")
    if response.stop_reason == "max_tokens":
        raise AiUnavailable("That was too long for the AI to finish. Try a shorter piece")
    text = next((b.text for b in response.content if b.type == "text"), "")
    try:
        return json.loads(text)
    except json.JSONDecodeError as e:
        raise AiUnavailable("The AI's answer came back garbled. Try again") from e
