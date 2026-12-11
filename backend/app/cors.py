"""Which web pages may call the API from a browser (CORS).

Allowed: KIKI's own app (DASHBOARD_URL and APP_ORIGINS), every store's free address
(https://<slug>.<PLATFORM_DOMAIN>), and every custom domain a business has connected and verified.
Locally, anything on *.localhost too. Custom domains are looked up in the database and remembered
for a few minutes, so a newly connected domain works within that time."""

import re
import time
from urllib.parse import urlsplit

from sqlalchemy import select
from starlette.middleware.cors import CORSMiddleware

from app.config import get_settings
from app.db import SessionLocal
from app.models import Domain

LOCAL = re.compile(r"^http://([a-z0-9-]+\.)*localhost(:\d+)?$")
CACHE_SECONDS = 300
_domains: dict[str, tuple[bool, float]] = {}


def _origin_host(origin: str) -> tuple[str, str]:
    parts = urlsplit(origin)
    return parts.scheme, (parts.hostname or "").lower()


def _connected(host: str) -> bool:
    hit = _domains.get(host)
    if hit and time.monotonic() - hit[1] < CACHE_SECONDS:
        return hit[0]
    try:
        with SessionLocal() as s:
            ok = s.scalar(select(Domain.id).where(Domain.hostname == host, Domain.verified)) is not None
    except Exception:  # noqa: BLE001 - if the database is down, refuse rather than fail open
        return False
    _domains[host] = (ok, time.monotonic())
    if len(_domains) > 50_000:
        _domains.clear()
    return ok


def allowed(origin: str) -> bool:
    s = get_settings()
    if s.app_env != "production" and LOCAL.match(origin):
        return True
    scheme, host = _origin_host(origin)
    if not host:
        return False
    app_origins = {o.strip().rstrip("/").lower() for o in [s.dashboard_url, *s.app_origins.split(",")] if o.strip()}
    if origin.rstrip("/").lower() in app_origins:
        return True
    if scheme != "https" and s.app_env == "production":
        return False
    platform = s.platform_domain.lower()
    if host == platform or host.endswith(f".{platform}"):
        return True
    return _connected(host)


class KikiCORS(CORSMiddleware):
    def is_allowed_origin(self, origin: str) -> bool:
        return allowed(origin)
