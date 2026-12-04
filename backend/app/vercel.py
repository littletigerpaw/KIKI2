"""Vercel: serves every store with HTTPS (Projects API).

KIKI's web app runs as one Vercel project. Domains businesses already own are added to it and
Vercel issues their certificates. Needs KIKI's token (VERCEL_TOKEN, plus VERCEL_TEAM_ID if the
project belongs to a team).
"""

import json
import urllib.error
import urllib.parse
import urllib.request
from app.config import get_settings

API = "https://api.vercel.com"
# Where domains a business already owns should point (Vercel's documented values).
A_RECORD = "76.76.21.21"
CNAME = "cname.vercel-dns.com"


class VercelError(Exception):
    """A failure we can show (no internal details)."""


def enabled() -> bool:
    s = get_settings()
    return bool(s.vercel_token and s.vercel_project)


def _call(method: str, path: str, body: dict | None = None, query: dict | None = None) -> dict:
    s = get_settings()
    params = dict(query or {})
    if s.vercel_team_id:
        params["teamId"] = s.vercel_team_id
    url = API + path + (("?" + urllib.parse.urlencode(params)) if params else "")
    headers = {"Content-Type": "application/json", "Authorization": f"Bearer {s.vercel_token}"}
    req = urllib.request.Request(url, method=method, headers=headers, data=json.dumps(body).encode() if body is not None else None)
    try:
        with urllib.request.urlopen(req, timeout=20) as r:
            raw = r.read()
            return json.loads(raw) if raw else {}
    except urllib.error.HTTPError as e:
        try:
            detail = json.loads(e.read())
            err = detail.get("error", detail)
            message = err.get("message") or err.get("code") or "Request failed"
            code = err.get("code", "")
        except Exception:  # noqa: BLE001
            message, code = "Request failed", ""
        raise VercelError(_friendly(code, message, e.code)) from None
    except (urllib.error.URLError, TimeoutError):
        raise VercelError("We couldn't reach the domain service. Please try again in a minute.") from None


def _friendly(code: str, message: str, status: int) -> str:
    known = {"domain_already_in_use": "That domain is already connected to another site."}
    if code in known:
        return known[code]
    if status == 429:
        return "Too many requests. Please wait a moment and try again."
    return message[:200]


# ---------- Serving a domain from KIKI's project ----------

def attach(domain: str) -> dict:
    """Adds the domain to KIKI's project (Vercel then issues HTTPS). Returns Vercel's view of it;
    `verified` is False when an ownership TXT record is needed (`verification`)."""
    try:
        return _call("POST", f"/v10/projects/{urllib.parse.quote(get_settings().vercel_project)}/domains", {"name": domain})
    except VercelError as e:
        if "already" in str(e).lower() and "project" in str(e).lower():
            return status(domain)
        raise


def status(domain: str) -> dict:
    return _call("GET", f"/v9/projects/{urllib.parse.quote(get_settings().vercel_project)}/domains/{urllib.parse.quote(domain)}")


def verify(domain: str) -> dict:
    return _call("POST", f"/v9/projects/{urllib.parse.quote(get_settings().vercel_project)}/domains/{urllib.parse.quote(domain)}/verify")


def misconfigured(domain: str) -> bool:
    """True while the domain's DNS doesn't point at Vercel yet."""
    return bool(_call("GET", f"/v6/domains/{urllib.parse.quote(domain)}/config").get("misconfigured", True))


def detach(domain: str) -> None:
    try:
        _call("DELETE", f"/v9/projects/{urllib.parse.quote(get_settings().vercel_project)}/domains/{urllib.parse.quote(domain)}")
    except VercelError:
        pass
