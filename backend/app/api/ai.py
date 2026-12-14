"""AI writing help for owners and admins: headlines and rewrites in KIKI Studio, a whole About section, blog posts
and summaries in News & blog, search titles, and photo descriptions (alt text). Uses Claude (app/ai.py).

Growth, Pro and Premium plans; a daily limit per business. Nothing is saved here: the business picks what to use."""

import base64
import re
import uuid
from datetime import UTC, datetime
from typing import Annotated, Any, Literal

from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.orm import Session

from app import ai, billing, storage
from app.api.uploads import image_kind
from app.auth import CurrentUser, require_member
from app.config import get_settings
from app.db import get_session
from app.models import AiUsage, Business

router = APIRouter(prefix="/businesses/{business_id}/ai", tags=["ai"])
SessionDep = Annotated[Session, Depends(get_session)]

Task = Literal["headline", "friendlier", "shorter", "longer", "professional", "fix", "about", "post", "excerpt", "seo", "page", "sitemap"]

# Sections an AI-built page can use in KIKI Studio (AI_SECTION_GUIDE in @kiki-studio/templates): kind -> what it is
PAGE_SECTIONS = {
    "hero": "big headline with a short line, a button and a photo (good first section)",
    "story": "a heading and a paragraph next to a photo",
    "text": "a heading and 1 to 3 paragraphs (separate them with a blank line)",
    "highlights": "a heading and 3 or 4 short points (items: a 2 to 4 word title and one sentence)",
    "cards": "a heading and 3 to 6 things offered, each with a photo (items: name and one sentence)",
    "prices": "a heading and a price list (items: name and what's included; the owner fills in prices)",
    "faq": "a heading and 4 to 8 questions (items: title = the question, text = the answer)",
    "cta": "a short invitation in the brand color with a button",
    "contact-form": "a contact form",
    "map": "a map with the address and directions",
    "contact": "address, phone, email and opening hours (the owner fills them in)",
    "social": "links to social media",
    "gallery": "a grid of photos",
    "slideshow": "a photo slideshow",
    "video": "a video",
    "testimonials": "customer quotes (the owner fills in real ones; never write quotes)",
    "pricing": "plans side by side (the owner fills in prices)",
}

GUIDE = (
    "You write website copy for a small business on KIKI, a platform for websites, online stores and bookings. "
    "Write in plain, warm, confident English that sounds like a real local business, not an advertisement. "
    "Never invent facts that matter to customers (prices, prizes, years in business, addresses, opening hours, guarantees, "
    "awards, numbers of customers); when a detail is unknown, write around it or leave a short [placeholder] in square brackets. "
    "No emojis unless the original text has them. No hashtags. No markdown, except where the instructions ask for it."
)

REWRITES = {
    "friendlier": "Rewrite the text to sound friendlier and more welcoming. Keep its meaning and roughly its length.",
    "shorter": "Rewrite the text to be noticeably shorter and punchier. Keep the key message.",
    "longer": "Expand the text with a little more helpful detail (about twice as long). Don't invent facts; use [placeholders].",
    "professional": "Rewrite the text to sound more polished and professional. Keep its meaning and roughly its length.",
    "fix": "Fix spelling, grammar and punctuation only. Change as little as possible.",
    "headline": "Write short, catchy headlines (2 to 8 words) for this. If the text is already a headline, write fresh alternatives.",
    "excerpt": "Write a one or two sentence summary (under 280 characters) of this blog post for lists and Google.",
}

OPTIONS = {"type": "object", "properties": {"options": {"type": "array", "items": {"type": "string"}}}, "required": ["options"], "additionalProperties": False}
SCHEMAS: dict[str, dict[str, Any]] = {
    "about": {
        "type": "object",
        "properties": {
            "headline": {"type": "string"},
            "intro": {"type": "string"},
            "story": {"type": "array", "items": {"type": "string"}},
            "values": {"type": "array", "items": {"type": "object", "properties": {"title": {"type": "string"}, "text": {"type": "string"}},
                                                  "required": ["title", "text"], "additionalProperties": False}},
        },
        "required": ["headline", "intro", "story", "values"],
        "additionalProperties": False,
    },
    "post": {"type": "object", "properties": {"title": {"type": "string"}, "excerpt": {"type": "string"}, "body": {"type": "string"}},
             "required": ["title", "excerpt", "body"], "additionalProperties": False},
    "seo": {"type": "object", "properties": {"title": {"type": "string"}, "description": {"type": "string"}},
            "required": ["title", "description"], "additionalProperties": False},
    "sitemap": {
        "type": "object",
        "properties": {"pages": {"type": "array", "items": {
            "type": "object", "properties": {"name": {"type": "string"}, "description": {"type": "string"}},
            "required": ["name", "description"], "additionalProperties": False}}},
        "required": ["pages"],
        "additionalProperties": False,
    },
    "page": {
        "type": "object",
        "properties": {
            "name": {"type": "string"},
            "intro": {"type": "string"},
            "sections": {"type": "array", "items": {
                "type": "object",
                "properties": {
                    "kind": {"type": "string", "enum": list(PAGE_SECTIONS)},
                    "title": {"type": "string"}, "text": {"type": "string"}, "button": {"type": "string"},
                    "items": {"type": "array", "items": {"type": "object", "properties": {"title": {"type": "string"}, "text": {"type": "string"}},
                                                         "required": ["title", "text"], "additionalProperties": False}},
                },
                "required": ["kind", "title", "text", "button", "items"],
                "additionalProperties": False,
            }},
        },
        "required": ["name", "intro", "sections"],
        "additionalProperties": False,
    },
}


class WriteIn(BaseModel):
    task: Task
    text: str = Field(default="", max_length=20_000)  # the text to work on, or the topic
    notes: str = Field(default="", max_length=4000)  # anything else the AI should know (tone, facts, who it's for, the site's words)


class TranslateItem(BaseModel):
    id: str = Field(max_length=20)
    text: str = Field(max_length=5000)


class TranslateIn(BaseModel):
    language: str = Field(min_length=2, max_length=40)  # e.g. "French"
    items: list[TranslateItem] = Field(min_length=1, max_length=80)


class RebuildIn(BaseModel):
    images: list[str] = Field(default=[], max_length=5)  # screenshots of the old site's pages (uploaded first)
    text: str = Field(default="", max_length=20_000)  # words copied from the old site, or notes


class DescribeIn(BaseModel):
    src: str = Field(max_length=1000)


def _business(session: Session, user: CurrentUser, business_id: uuid.UUID) -> Business:
    require_member(session, user, business_id, "admin")
    business = session.get(Business, business_id)
    assert business is not None
    return business


def _used_today(session: Session, business_id: uuid.UUID) -> int:
    day = datetime.now(UTC).date()
    return session.scalar(select(AiUsage.count).where(AiUsage.business_id == business_id, AiUsage.day == day)) or 0


def _check(session: Session, business: Business) -> None:
    if not billing.ai_allowed(business):
        raise HTTPException(status.HTTP_402_PAYMENT_REQUIRED, "AI writing help comes with the Growth, Pro and Premium plans")
    if not ai.configured():
        raise HTTPException(status.HTTP_503_SERVICE_UNAVAILABLE, "AI writing help isn't switched on yet")
    if _used_today(session, business.id) >= get_settings().ai_daily_limit:
        raise HTTPException(status.HTTP_429_TOO_MANY_REQUESTS, "You've used today's AI writing help. It resets at midnight (UTC)")


def _count(session: Session, business_id: uuid.UUID) -> int:
    day = datetime.now(UTC).date()
    session.execute(insert(AiUsage).values(business_id=business_id, day=day, count=1)
                    .on_conflict_do_update(index_elements=["business_id", "day"], set_={"count": AiUsage.count + 1}))
    session.commit()
    return max(0, get_settings().ai_daily_limit - _used_today(session, business_id))


def _ask(system: str, content: list[dict[str, Any]], schema: dict[str, Any], max_tokens: int = 2000) -> dict[str, Any]:
    try:
        return ai.complete(system, content, schema, max_tokens)
    except ai.AiUnavailable as e:
        raise HTTPException(status.HTTP_503_SERVICE_UNAVAILABLE, str(e)) from e


def _about_business(b: Business) -> str:
    return f"The business: {b.name} (industry: {b.industry.replace('_', ' ')})."


@router.get("")
def status_(business_id: uuid.UUID, user: CurrentUser, session: SessionDep) -> dict:
    """Whether AI writing help can be used here, and how many requests are left today."""
    business = _business(session, user, business_id)
    reason = None if billing.ai_allowed(business) else "plan"
    if reason is None and not ai.configured():
        reason = "off"
    return {"available": reason is None, "reason": reason, "left": max(0, get_settings().ai_daily_limit - _used_today(session, business_id))}


@router.post("/write")
def write(business_id: uuid.UUID, data: WriteIn, user: CurrentUser, session: SessionDep) -> dict:
    business = _business(session, user, business_id)
    _check(session, business)
    text, notes = data.text.strip(), data.notes.strip()
    context = _about_business(business) + (f"\nNotes from the owner: {notes}" if notes else "")

    if data.task in REWRITES:
        if not text:
            raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, "Write something first, or say what it's about")
        many = 1 if data.task == "fix" else 3
        prompt = (f"{context}\n\n{REWRITES[data.task]} Give {many} option{'s' if many > 1 else ''}, best first, as plain text "
                  f"(no quotation marks around them).\n\n<text>\n{text}\n</text>")
        out = _ask(GUIDE, [{"type": "text", "text": prompt}], OPTIONS, 3000)
        result: dict[str, Any] = {"options": [o.strip().strip('"“”') for o in out.get("options", []) if isinstance(o, str) and o.strip()][:many]}
    elif data.task == "about":
        prompt = (f"{context}\n\nWrite the About section of this business's website: a headline (under 8 words), a one-sentence intro, "
                  "the story in 2 or 3 short paragraphs, and 3 things customers value about it (a 2 to 4 word title and one sentence each)."
                  + (f"\n\nWhat the owner told us:\n<text>\n{text}\n</text>" if text else ""))
        result = _ask(GUIDE, [{"type": "text", "text": prompt}], SCHEMAS["about"], 3000)
    elif data.task == "post":
        if not text:
            raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, "Say what the post is about")
        prompt = (f"{context}\n\nWrite a blog / news post for the business's website about the topic below: a title, a one or two sentence "
                  "summary (under 280 characters), and the body (250 to 450 words). In the body, separate paragraphs with a blank line, "
                  "and you may use these marks only: '## ' at the start of a line for a heading, '- ' for bullet points, **bold**."
                  f"\n\n<topic>\n{text}\n</topic>")
        result = _ask(GUIDE, [{"type": "text", "text": prompt}], SCHEMAS["post"], 4000)
    elif data.task == "page":
        if len(text.split()) < 2:
            raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, "Say a little more about the page")
        kinds = "\n".join(f"- {k}: {v}" for k, v in PAGE_SECTIONS.items())
        prompt = (f"{_about_business(business)}\n\nPlan and write a new page for this business's website, built from these kinds of section:\n{kinds}\n\n"
                  "Choose 3 to 7 sections that suit the page, in a sensible order, usually ending with a cta or contact-form. "
                  "Give the page a short name for the menu (1 to 3 words) and a one-sentence intro. For each section write its title, "
                  "a short text (\"\" when the kind doesn't need one), a button label (\"\" for none) and items only where the kind uses them "
                  "([] otherwise). Keep words short enough for a web page."
                  + (f"\n\nWhat's already on the site, for tone and facts (don't repeat it):\n<site>\n{notes[:3000]}\n</site>" if notes else "")
                  + f"\n\nThe page the owner wants:\n<page>\n{text[:1000]}\n</page>")
        out = _ask(GUIDE, [{"type": "text", "text": prompt}], SCHEMAS["page"], 6000)
        result = _clean_page(out)
    elif data.task == "sitemap":
        prompt = (f"{context}\n\nSuggest the pages this business's website should have besides the home page: 3 to 8 pages, most "
                  "important first. For each, a short menu name (1 to 3 words) and a one or two sentence description of what goes on it, "
                  "written as instructions for whoever builds the page (what sections and topics). Skip pages the site already has."
                  + (f"\n\nWhat the owner wants:\n<text>\n{text[:1000]}\n</text>" if text else ""))
        out = _ask(GUIDE, [{"type": "text", "text": prompt}], SCHEMAS["sitemap"], 2500)
        pages = [{"name": str(p.get("name", "")).strip()[:40], "description": str(p.get("description", "")).strip()[:600]}
                 for p in (out.get("pages") or [])[:8] if isinstance(p, dict) and str(p.get("name", "")).strip()]
        if not pages:
            raise HTTPException(status.HTTP_503_SERVICE_UNAVAILABLE, "The AI couldn't plan the site. Try describing it differently")
        result = {"pages": pages}
    else:  # seo
        prompt = (f"{context}\n\nWrite this web page's search result: a title (under 60 characters, ending with the business name if it fits) "
                  "and a description (under 155 characters) that makes people want to click.\n\n<page>\n" + (text or "(the home page)") + "\n</page>")
        result = _ask(GUIDE, [{"type": "text", "text": prompt}], SCHEMAS["seo"], 1500)
    return {**result, "left": _count(session, business.id)}


def _clean_page(out: dict[str, Any]) -> dict[str, Any]:
    """Only the section kinds Studio knows, with sensible lengths, whatever came back."""
    def s(v: Any, n: int) -> str:
        return str(v or "").strip()[:n]

    sections = []
    for sec in (out.get("sections") or [])[:12]:
        if not isinstance(sec, dict) or sec.get("kind") not in PAGE_SECTIONS:
            continue
        items = [{"title": s(i.get("title"), 120), "text": s(i.get("text"), 600)} for i in (sec.get("items") or [])[:8] if isinstance(i, dict) and s(i.get("title"), 1)]
        sections.append({"kind": sec["kind"], "title": s(sec.get("title"), 120), "text": s(sec.get("text"), 2000), "button": s(sec.get("button"), 40), "items": items})
    if not sections:
        raise HTTPException(status.HTTP_503_SERVICE_UNAVAILABLE, "The AI couldn't plan that page. Try describing it differently")
    return {"name": s(out.get("name"), 40) or "New page", "intro": s(out.get("intro"), 300), "sections": sections}


UPLOAD_NAME = re.compile(r"^[0-9a-f]{32}\.(jpg|png|webp|gif)$")
MEDIA = {"jpg": "image/jpeg", "png": "image/png", "webp": "image/webp", "gif": "image/gif"}


def _image(business_id: uuid.UUID, src: str) -> dict[str, Any]:
    """The photo for Claude: the business's own local uploads are read from disk (Claude can't reach this computer);
    any other https address is passed on for Anthropic to fetch (this server never fetches it)."""
    s = get_settings()
    local = f"{s.public_api_url}/uploads/{business_id}/"
    if s.storage_mode == "local" and src.startswith(local):
        name = src[len(local):].split("?")[0]
        path = storage.upload_root() / str(business_id) / name
        if not UPLOAD_NAME.match(name) or not path.is_file():
            raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, "Couldn't find that photo")
        data = path.read_bytes()
        kind = image_kind(data[:16])
        if kind is None or len(data) > 5_000_000:
            raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, "That photo can't be described (too big or not a photo)")
        return {"type": "image", "source": {"type": "base64", "media_type": MEDIA[kind], "data": base64.standard_b64encode(data).decode()}}
    if not re.match(r"^https://[^\s/]+\.[^\s/]+/", src):
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, "That photo needs a public https:// address to be described")
    return {"type": "image", "source": {"type": "url", "url": src}}


@router.post("/describe-image")
def describe_image(business_id: uuid.UUID, data: DescribeIn, user: CurrentUser, session: SessionDep) -> dict:
    business = _business(session, user, business_id)
    _check(session, business)
    image = _image(business_id, data.src.strip())
    prompt = (f"{_about_business(business)}\n\nWrite alt text for this photo on the business's website: one plain sentence under "
              "125 characters saying what it shows, for people using screen readers. Don't start with 'Image of' or 'Photo of'. "
              "Don't guess people's names or identities.")
    out = _ask(GUIDE, [image, {"type": "text", "text": prompt}],
               {"type": "object", "properties": {"alt": {"type": "string"}}, "required": ["alt"], "additionalProperties": False}, 1000)
    return {"alt": str(out.get("alt", "")).strip()[:250], "left": _count(session, business.id)}


TRANSLATED = {"type": "object", "properties": {"items": {"type": "array", "items": {
    "type": "object", "properties": {"id": {"type": "string"}, "text": {"type": "string"}}, "required": ["id", "text"], "additionalProperties": False}}},
    "required": ["items"], "additionalProperties": False}


@router.post("/translate")
def translate(business_id: uuid.UUID, data: TranslateIn, user: CurrentUser, session: SessionDep) -> dict:
    """Translates a batch of the website's words (headings, buttons, menu links…) into another language."""
    business = _business(session, user, business_id)
    _check(session, business)
    language = re.sub(r"[^\w\s()-]", "", data.language).strip()[:40]
    if not language:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, "Which language?")
    if sum(len(i.text) for i in data.items) > 40_000:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, "Too much text at once")
    lines = "\n".join(f'<item id="{i.id}">{i.text}</item>' for i in data.items)
    prompt = (f"{_about_business(business)}\n\nTranslate these pieces of the business's website into {language}. Write naturally, the way a "
              f"local business in a {language}-speaking place would, not word for word. Keep the business name, brand and product names, "
              "[placeholders] in square brackets, prices, emoji and line breaks as they are. Keep button and menu words short. "
              "Answer with every id and its translation.\n\n" + lines)
    out = _ask(GUIDE.replace("plain, warm, confident English", "plain, warm, confident language"), [{"type": "text", "text": prompt}], TRANSLATED, 8000)
    wanted = {i.id for i in data.items}
    items = [{"id": str(o.get("id")), "text": str(o.get("text", "")).strip()[:5000]} for o in (out.get("items") or [])
             if isinstance(o, dict) and str(o.get("id")) in wanted and str(o.get("text", "")).strip()]
    return {"items": items, "left": _count(session, business.id)}


REBUILD = {
    "type": "object",
    "properties": {
        "style": {"type": "object", "properties": {
            "primary": {"type": "string"}, "background": {"type": "string"}, "text": {"type": "string"},
            "fonts": {"type": "string", "enum": ["modern", "friendly", "elegant", "luxury", "bold", "poster", "storyteller", "editorial", "handmade", "playful", "techy", "classic"]},
        }, "required": ["primary", "background", "text", "fonts"], "additionalProperties": False},
        "pages": {"type": "array", "items": SCHEMAS["page"]},
    },
    "required": ["style", "pages"],
    "additionalProperties": False,
}
HEX = re.compile(r"^#[0-9a-fA-F]{6}$")


@router.post("/rebuild")
def rebuild(business_id: uuid.UUID, data: RebuildIn, user: CurrentUser, session: SessionDep) -> dict:
    """Rebuilds a business's old website from screenshots of its pages (and any words pasted in): its colors and
    style, and each page planned and written with KIKI Studio's sections. Nothing is fetched from the old site."""
    business = _business(session, user, business_id)
    _check(session, business)
    if not data.images and not data.text.strip():
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, "Add screenshots of your old site, or paste its words")
    content: list[dict[str, Any]] = [_image(business_id, src.strip()) for src in data.images]
    kinds = "\n".join(f"- {k}: {v}" for k, v in PAGE_SECTIONS.items())
    prompt = (f"{_about_business(business)}\n\nThe owner wants their current website rebuilt on KIKI. "
              + (f"Above are screenshots of {len(data.images)} of its pages, in order (the first is usually the home page). " if data.images else "")
              + "Work out its style: the brand color, the page background and text colors (as #rrggbb), and which font mood fits. "
              "Then plan each page (home first, at most 6) from these kinds of section:\n" + kinds + "\n\n"
              "Keep the business's real words, facts, prices, opening hours and contact details where you can read them; "
              "tidy the writing but don't invent anything. Pages: a short menu name and a one-sentence intro each; sections in the "
              "order the old page had them (3 to 8 per page); for each section its title, text, button label and items as described."
              + (f"\n\nWords from the old site or notes from the owner:\n<text>\n{data.text.strip()[:15000]}\n</text>" if data.text.strip() else ""))
    content.append({"type": "text", "text": prompt})
    out = _ask(GUIDE, content, REBUILD, 16000)
    st = out.get("style") or {}
    style = {
        "primary": st.get("primary") if HEX.match(str(st.get("primary", ""))) else "#4f46e5",
        "background": st.get("background") if HEX.match(str(st.get("background", ""))) else "#ffffff",
        "text": st.get("text") if HEX.match(str(st.get("text", ""))) else "#111827",
        "fonts": st.get("fonts") if st.get("fonts") in REBUILD["properties"]["style"]["properties"]["fonts"]["enum"] else "modern",
    }
    pages = []
    for p in (out.get("pages") or [])[:6]:
        try:
            pages.append(_clean_page(p))
        except HTTPException:
            continue
    if not pages:
        raise HTTPException(status.HTTP_503_SERVICE_UNAVAILABLE, "The AI couldn't read the old site. Try clearer, full-page screenshots")
    return {"style": style, "pages": pages, "left": _count(session, business.id)}
