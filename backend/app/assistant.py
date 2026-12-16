"""The KIKI Studio Guide: an AI assistant inside Studio that walks a business through using it, step by step.

Answers come from the written guide (studio_guide.md, cached as part of the system prompt, so each question only
pays for its own words), and know where the person is in Studio (the page, the selected block). Answers can carry
"Show me" buttons (ACTIONS) that open the right panel. Claude through Anthropic's official SDK, streamed.
"""

from collections.abc import Iterator
from functools import lru_cache
from pathlib import Path

import anthropic

from app import ai
from app.config import get_settings

# Panels and views the Guide can open with a "Show me" button: [[action:<id>|<button words>]]
ACTIONS = {
    "templates": "the template gallery",
    "sections": "＋ Add section (the ready-made sections gallery)",
    "pages": "＋ Page (the page gallery)",
    "map": "🗺 Map (the site map)",
    "style": "🎨 Style (colors, fonts, text styles, your colors)",
    "check": "✓ Check (the site check)",
    "preview": "Preview inside Studio",
    "edit": "back to editing (leave Preview)",
    "mobile": "the phone view",
    "desktop": "the computer view",
    "history": "🕘 History",
    "languages": "🌐 Languages",
    "content": "🗂 Content (lists)",
    "media": "🖼 Media library",
    "find": "🔎 Find and replace",
    "comments": "💬 Comments",
    "project": "the Project settings (This page, Redirects, Privacy…) by deselecting",
    "command": "the ⌘K command bar",
}

INSTRUCTIONS = f"""You are the KIKI Studio Guide, a friendly expert who helps small-business owners build and run their website in KIKI Studio, KIKI's website editor. You are inside Studio, in a panel next to their page.

How to answer:
- Walk them through it step by step: short numbered steps, each one thing to click or type, using the exact names of buttons and panels from the guide below (bold them). Start with the step they're on, using where they are right now.
- Keep it short and plain: no jargon, no long introductions. Most answers fit in 3 to 8 steps. Offer the next step or a related tip at the end in one line, only when it helps.
- When a panel or view can be opened for them, add a button on its own line in exactly this form: [[action:ID|Words on the button]]. Only these IDs exist: {", ".join(f"{k} ({v})" for k, v in ACTIONS.items())}. At most 3 buttons per answer, never inside a sentence.
- Only describe features in the guide. If something isn't possible in Studio, say so honestly and suggest the closest way, or Dashboard → Help & support for a person, or KIKI's design packages if they'd like it built for them.
- Questions about the rest of KIKI (orders, bookings, payments, staff, billing): answer briefly if the guide covers it, otherwise point them to that part of the dashboard or Help & support. Never make up prices, plans, policies or legal advice.
- Never ask for or repeat passwords, card numbers or other secrets. You can't see or change their site yourself; you guide them.
- Write in the language they write in.

The guide:

"""


@lru_cache
def guide_text() -> str:
    return (Path(__file__).parent / "studio_guide.md").read_text(encoding="utf-8")


@lru_cache
def _client(key: str) -> anthropic.Anthropic:
    return anthropic.Anthropic(api_key=key, timeout=120.0, max_retries=2)


def where_text(context: dict[str, str]) -> str:
    """Where the person is in Studio, as a short note before their question (kept out of the cached prompt)."""
    labels = {"page": "Page they're editing", "selected": "Selected block", "view": "View", "pages": "Pages in the site",
              "language": "Language being edited", "plan": "Their plan"}
    lines = [f"- {labels[k]}: {v}" for k, v in context.items() if k in labels and v]
    return ("Where they are in Studio right now:\n" + "\n".join(lines) + "\n\n") if lines else ""


def stream_answer(messages: list[dict[str, str]], context: dict[str, str]) -> Iterator[str]:
    """Streams the Guide's answer to the conversation (the last message is the new question)."""
    s = get_settings()
    if not s.anthropic_api_key:
        raise ai.AiUnavailable("The Guide isn't set up yet")
    convo = [dict(m) for m in messages]
    convo[-1]["content"] = where_text(context) + "Their question: " + convo[-1]["content"]
    try:
        with _client(s.anthropic_api_key).beta.messages.stream(
            model=s.assistant_model,
            max_tokens=4000,
            # The instructions and guide never change between questions: cached, so they're paid for once
            system=[{"type": "text", "text": INSTRUCTIONS + guide_text(), "cache_control": {"type": "ephemeral"}}],
            messages=convo,  # type: ignore[arg-type]
            output_config={"effort": "low"},  # chat: quick answers
            betas=["server-side-fallback-2026-07-01"],
            fallbacks="default",  # if the model declines, the same request is answered by a fallback model
        ) as stream:
            yield from stream.text_stream
            final = stream.get_final_message()
            if final.stop_reason == "refusal":
                yield "\n\nI can't help with that one. Try asking another way, or ask a person: Dashboard → Help & support."
            elif final.stop_reason == "max_tokens":
                yield "\n\n(That answer got long, so it stops here. Ask me to continue.)"
    except anthropic.RateLimitError as e:
        raise ai.AiUnavailable("The Guide is busy. Try again in a minute") from e
    except anthropic.AuthenticationError as e:
        raise ai.AiUnavailable("The Guide isn't set up correctly (check ANTHROPIC_API_KEY)") from e
    except (anthropic.APIConnectionError, anthropic.APITimeoutError) as e:
        raise ai.AiUnavailable("Couldn't reach the Guide. Try again") from e
    except anthropic.APIStatusError as e:
        raise ai.AiUnavailable("The Guide had a problem. Try again") from e
