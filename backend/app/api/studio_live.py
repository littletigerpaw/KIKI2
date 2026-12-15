"""KIKI Studio live editing: several owners and admins in the same site at once. Each editor's changes (block by block)
and where they are (page, selected block) are passed on to the others straight away. Saving is unchanged: every
editor still saves the design through PUT /design, and since they all hold the same design, the saves agree.

The first message must sign in ({"type": "auth", "token": "Bearer …"}), so the token never appears in an address.
Rooms live in this server process: hosting with several API processes needs the Studio connections on one of them
(sticky sessions), see LAUNCH.md.
"""

import asyncio
from collections.abc import Awaitable
import json
import uuid
from dataclasses import dataclass, field

from fastapi import APIRouter, HTTPException, WebSocket, WebSocketDisconnect
from sqlalchemy import select

from app.auth import get_current_user, require_member
from app.db import SessionLocal
from app.models import Site

router = APIRouter(tags=["studio live"])

MAX_MESSAGE = 2_000_000  # a big page pasted in at once still fits
MAX_PEOPLE = 12
COLORS = ["#ef4444", "#f59e0b", "#10b981", "#3b82f6", "#a855f7", "#ec4899", "#14b8a6", "#f97316", "#6366f1", "#84cc16", "#06b6d4", "#e11d48"]


@dataclass(eq=False)
class Person:
    ws: WebSocket
    id: str
    email: str
    color: str
    loop: asyncio.AbstractEventLoop  # the event loop serving this person's connection
    where: dict = field(default_factory=dict)  # {pageId, selectedId}

    def public(self) -> dict:
        return {"id": self.id, "name": self.email.split("@")[0], "email": self.email, "color": self.color, **self.where}


_rooms: dict[str, list[Person]] = {}


def _sign_in(token: str, business_id: uuid.UUID, site_id: uuid.UUID) -> str:
    """The signed-in owner or admin's email, or raises."""
    with SessionLocal() as session:
        user = get_current_user(session, authorization=token)
        require_member(session, user, business_id, "admin")
        if session.scalar(select(Site.id).where(Site.id == site_id, Site.business_id == business_id)) is None:
            raise HTTPException(404, "Site not found")
        return user.email


async def _send(p: Person, message: dict) -> None:
    text = json.dumps(message)
    try:
        if p.loop is asyncio.get_running_loop():
            await p.ws.send_text(text)
        else:  # their connection is served by another event loop (another thread): send it there
            await asyncio.wrap_future(asyncio.run_coroutine_threadsafe(p.ws.send_text(text), p.loop))
    except Exception:  # noqa: BLE001 - a person who just left; they're removed when their loop ends
        pass


_pending: set[asyncio.Future] = set()  # "left" messages on their way (kept so they aren't garbage collected)


async def _quiet(send: Awaitable[None]) -> None:
    try:
        await send
    except Exception:  # noqa: BLE001 - they left too
        pass


async def _everyone_else(room: list[Person], me: Person, message: dict) -> None:
    await asyncio.gather(*(_send(p, message) for p in room if p is not me))


async def _close(ws: WebSocket, code: int, reason: str) -> None:
    """Turns a connection away; if the browser already went (a tab closed or reloaded), there's nothing to close."""
    try:
        await ws.close(code=code, reason=reason)
    except (WebSocketDisconnect, RuntimeError, OSError):
        pass


@router.websocket("/businesses/{business_id}/sites/{site_id}/live")
async def live(ws: WebSocket, business_id: uuid.UUID, site_id: uuid.UUID) -> None:
    await ws.accept()
    try:
        first = json.loads(await asyncio.wait_for(ws.receive_text(), timeout=10))
        email = await asyncio.to_thread(_sign_in, str(first.get("token", "")), business_id, site_id) if first.get("type") == "auth" else None
    except (asyncio.TimeoutError, ValueError, HTTPException, WebSocketDisconnect):
        email = None
    if not email:
        await _close(ws, 4401, "Sign in required")
        return
    room = _rooms.setdefault(str(site_id), [])
    if len(room) >= MAX_PEOPLE:
        await _close(ws, 4429, "Too many people editing this site")
        return
    used = {p.color for p in room}
    me = Person(ws, uuid.uuid4().hex[:10], email, next((c for c in COLORS if c not in used), COLORS[len(room) % len(COLORS)]), asyncio.get_running_loop())
    room.append(me)
    await _send(me, {"type": "welcome", "you": me.public(), "people": [p.public() for p in room if p is not me]})
    await _everyone_else(room, me, {"type": "joined", "person": me.public()})
    try:
        while True:
            raw = await ws.receive_text()
            if len(raw) > MAX_MESSAGE:
                await _send(me, {"type": "error", "message": "That change was too big to share live; it's still saved."})
                continue
            try:
                msg = json.loads(raw)
            except ValueError:
                continue
            kind = msg.get("type")
            if kind == "patch" and isinstance(msg.get("patch"), dict):
                await _everyone_else(room, me, {"type": "patch", "from": me.id, "patch": msg["patch"]})
            elif kind == "where" and isinstance(msg.get("where"), dict):
                w = msg["where"]
                me.where = {k: str(w[k])[:100] for k in ("pageId", "selectedId") if isinstance(w.get(k), str)}
                await _everyone_else(room, me, {"type": "where", "person": me.public()})
            elif kind == "ping":
                await _send(me, {"type": "pong"})
    except WebSocketDisconnect:
        pass
    finally:
        if me in room:
            room.remove(me)
        if not room:
            _rooms.pop(str(site_id), None)
        else:
            # Handed straight to each other person's own connection: this one may be shutting down (its tasks
            # cancelled) as we leave, and "left" must still arrive, or our avatar stays on their screens.
            text = json.dumps({"type": "left", "id": me.id})
            for p in room:
                if p is me:
                    continue
                if p.loop is asyncio.get_running_loop():
                    _pending.add(task := asyncio.ensure_future(_quiet(p.ws.send_text(text))))
                    task.add_done_callback(_pending.discard)
                else:
                    asyncio.run_coroutine_threadsafe(_quiet(p.ws.send_text(text)), p.loop)
