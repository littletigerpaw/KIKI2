"""Vercel: buys domains for businesses and serves every store with HTTPS (Vercel Registrar + Projects API).

KIKI's web app runs as one Vercel project; each business's domain is added to it, and Vercel
issues the certificate. Domain search and prices need no login; buying and attaching need
KIKI's token (VERCEL_TOKEN, plus VERCEL_TEAM_ID if the project belongs to a team).
"""

import json
import urllib.error
import urllib.parse
import urllib.request
from dataclasses import dataclass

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


def _call(method: str, path: str, body: dict | None = None, auth: bool = True, query: dict | None = None) -> dict:
    s = get_settings()
    params = dict(query or {})
    if auth and s.vercel_team_id:
        params["teamId"] = s.vercel_team_id
    url = API + path + (("?" + urllib.parse.urlencode(params)) if params else "")
    headers = {"Content-Type": "application/json"}
    if auth:
        headers["Authorization"] = f"Bearer {s.vercel_token}"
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
    known = {
        "expected_price_mismatch": "The price just changed. Please search again.",
        "order_too_expensive": "That domain costs more than we can buy automatically.",
        "additional_contact_info_required": "This kind of domain needs extra registration details. Please choose a .com, .co, .net, .shop or .store.",
        "domain_already_in_use": "That domain is already connected to another site.",
    }
    if code in known:
        return known[code]
    if status == 429:
        return "Too many requests. Please wait a moment and try again."
    return message[:200]


# ---------- Searching and buying ----------

@dataclass
class Offer:
    domain: str
    available: bool
    price_cents: int | None = None  # first year
    renewal_cents: int | None = None
    premium: bool = False


def search(names: list[str]) -> list[Offer]:
    """Availability and prices for up to 200 exact names (no login needed)."""
    if not names:
        return []
    data = _call("POST", "/v1/registrar/domains/search", {"domains": names[:200]}, auth=False)
    out = []
    for r in data.get("results", []):
        price, renewal = r.get("price"), r.get("renewalPrice")
        out.append(Offer(r["domain"], bool(r.get("available")), round(price * 100) if price is not None else None,
                         round(renewal * 100) if renewal is not None else None, bool(r.get("premium"))))
    return out


def price(domain: str) -> tuple[float, float]:
    """(first-year price, renewal price) in dollars, as Vercel will charge it."""
    data = _call("GET", f"/v1/registrar/domains/{urllib.parse.quote(domain)}/price", auth=False)
    return float(data["purchasePrice"]), float(data["renewalPrice"])


def buy(domain: str, expected_price: float, contact: dict) -> str:
    """Registers the domain for a year, renewing automatically. Returns the order id."""
    body = {"autoRenew": True, "years": 1, "expectedPrice": expected_price, "contactInformation": contact}
    data = _call("POST", f"/v1/registrar/domains/{urllib.parse.quote(domain)}/buy", body)
    return data["orderId"]


def order_state(order_id: str) -> str:
    """'done', 'failed' or 'pending' for a registrar order."""
    data = _call("GET", f"/v1/registrar/orders/{urllib.parse.quote(order_id)}")
    status = str(data.get("status") or data.get("state") or "").lower()
    if status in ("completed", "complete", "succeeded", "success", "fulfilled", "done"):
        return "done"
    if status in ("failed", "canceled", "cancelled", "rejected", "error"):
        return "failed"
    domains = data.get("domains") or []
    if domains and all(str(d.get("status", "")).lower() in ("completed", "complete", "succeeded", "active", "registered") for d in domains):
        return "done"
    return "pending"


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
