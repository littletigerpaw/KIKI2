"""Password-protected pages of a KIKI Studio site.

A page is protected when the published design marks it (`page.lock`). Its password is set separately and kept
here only as a salted scrypt hash, never in the design. Visitors get the published design with protected pages'
blocks taken out; the right password earns an unlock token (signed with that page's password hash, so changing
the password signs everyone out) that brings the page's blocks back.
"""

import base64
import hashlib
import hmac
import secrets
import time
import uuid
from collections import defaultdict, deque
from copy import deepcopy
from typing import Any

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models import PageLock

UNLOCK_DAYS = 30
_N, _R, _P = 2**14, 8, 1


def hash_password(password: str) -> str:
    salt = secrets.token_bytes(16)
    digest = hashlib.scrypt(password.encode(), salt=salt, n=_N, r=_R, p=_P, dklen=32)
    return f"scrypt${_N}${_R}${_P}${base64.b64encode(salt).decode()}${base64.b64encode(digest).decode()}"


def check_password(password: str, stored: str) -> bool:
    try:
        _, n, r, p, salt, digest = stored.split("$")
        got = hashlib.scrypt(password.encode(), salt=base64.b64decode(salt), n=int(n), r=int(r), p=int(p), dklen=32)
        return hmac.compare_digest(got, base64.b64decode(digest))
    except (ValueError, TypeError):
        return False


def _sign(stored_hash: str, page_id: str, expires: int) -> str:
    return hmac.new(stored_hash.encode(), f"{page_id}:{expires}".encode(), hashlib.sha256).hexdigest()


def make_token(page_id: str, stored_hash: str, now: float | None = None) -> str:
    expires = int((now or time.time()) + UNLOCK_DAYS * 86400)
    return f"{page_id}.{expires}.{_sign(stored_hash, page_id, expires)}"


def token_page(token: str, hashes: dict[str, str], now: float | None = None) -> str | None:
    """The page a token unlocks, if it's genuine, not expired, and its password hasn't changed since."""
    try:
        page_id, expires_s, sig = token.rsplit(".", 2)
        expires = int(expires_s)
    except ValueError:
        return None
    stored = hashes.get(page_id)
    if not stored or expires < (now or time.time()):
        return None
    return page_id if hmac.compare_digest(sig, _sign(stored, page_id, expires)) else None


# Guessing passwords: at most this many tries per page per minute (per server)
TRIES_PER_MINUTE = 10
_tries: dict[tuple[str, str], deque[float]] = defaultdict(deque)


def allow_try(business_id: uuid.UUID, page_id: str, now: float | None = None) -> bool:
    t = now or time.time()
    q = _tries[(str(business_id), page_id)]
    while q and q[0] < t - 60:
        q.popleft()
    if len(q) >= TRIES_PER_MINUTE:
        return False
    q.append(t)
    return True


def hashes_for(session: Session, site_id: uuid.UUID) -> dict[str, str]:
    return {lock.page_id: lock.password_hash for lock in session.scalars(select(PageLock).where(PageLock.site_id == site_id))}


def lockable(page: dict[str, Any]) -> bool:
    """The home page and item pages can't be protected (the home page holds the sections shown on every page)."""
    return page.get("path") != "/" and not page.get("collection")


def locked_pages(design: dict[str, Any]) -> list[str]:
    return [p["id"] for p in design.get("pages", []) if isinstance(p, dict) and p.get("lock") is not None and lockable(p)]


def _reach(nodes: dict[str, Any], roots: list[str], seen: set[str]) -> None:
    stack = [r for r in roots if isinstance(r, str)]
    while stack:
        nid = stack.pop()
        if nid in seen or nid not in nodes:
            continue
        seen.add(nid)
        node = nodes[nid]
        stack.extend(c for c in node.get("children", []) if isinstance(c, str))
        if node.get("type") == "collection":
            stack.append((node.get("props") or {}).get("templateId"))


def strip_locked(design: dict[str, Any], unlocked: set[str] = frozenset()) -> dict[str, Any]:  # type: ignore[assignment]
    """The design as a visitor may see it: protected pages (other than those unlocked) keep their name and address
    but none of their blocks, words, search texts or the lists only they show."""
    hidden = [pid for pid in locked_pages(design) if pid not in unlocked]
    if not hidden:
        return design
    out = deepcopy(design)
    nodes: dict[str, Any] = out.get("nodes", {})
    hidden_set = set(hidden)
    # Everything the open pages, components and A/B versions of open blocks can show stays
    keep: set[str] = set()
    open_roots = [p.get("rootId") for p in out["pages"] if p.get("id") not in hidden_set]
    open_roots += [c.get("rootId") for c in out.get("components") or []]
    _reach(nodes, open_roots, keep)
    for exp in out.get("experiments") or []:
        if exp.get("nodeId") in keep:
            _reach(nodes, [exp.get("variantId")], keep)
    out["experiments"] = [e for e in out.get("experiments") or [] if e.get("nodeId") in keep] or None
    if out["experiments"] is None:
        out.pop("experiments")
    out["nodes"] = {k: v for k, v in nodes.items() if k in keep}
    # Each protected page becomes an empty page (its name and address stay, for menus and the password screen)
    for page in out["pages"]:
        if page.get("id") in hidden_set:
            empty = f"locked-{page['id']}"
            out["nodes"][empty] = {"id": empty, "type": "container", "style": {}, "children": [], "props": {"direction": "column", "gap": 0}}
            page["rootId"] = empty
            page["seo"] = {"noindex": True}
            page.pop("music", None)
    # Lists that only protected pages show
    used = {n.get("props", {}).get("collectionId") for n in out["nodes"].values() if n.get("type") == "collection"}
    used |= {p.get("collection") for p in out["pages"]}
    if out.get("collections"):
        out["collections"] = [c for c in out["collections"] if c.get("id") in used]
    # Translations of blocks that aren't there, and protected pages' translated search texts
    for words in (out.get("translations") or {}).values():
        if isinstance(words.get("nodes"), dict):
            words["nodes"] = {k: v for k, v in words["nodes"].items() if k in out["nodes"]}
        if isinstance(words.get("items"), dict):
            ids = {c.get("id") for c in out.get("collections") or []}
            words["items"] = {k: v for k, v in words["items"].items() if k.split("/")[0] in ids}
        for pid in hidden_set:
            if isinstance(words.get("pages"), dict) and pid in words["pages"]:
                words["pages"][pid] = {k: v for k, v in words["pages"][pid].items() if k == "name"}
    return out
