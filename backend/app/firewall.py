"""KIKI's own firewall, in the API. The first layer in production is Cloudflare (see PLAN.md 8b); this
one knows KIKI's endpoints, so it can limit the ones people could abuse.

- Blocked networks (KIKI admin -> Security, or automatic) get 403 on everything.
- Limits per IP on: store checkouts and forms, guessing discount/gift card codes, error reports,
  failed sign-ins, and an overall ceiling. Going over gets 429 with Retry-After.
- An IP that keeps hitting limits is blocked automatically for a while.
- Every response gets basic security headers.

Counters live in this server's memory, which is right for one API server; when the API runs on several,
they move to Redis (PLAN.md 8b)."""

import hmac
import ipaddress
import re
import threading
import time
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta

from fastapi import Request
from sqlalchemy import func, select

from app.config import get_settings
from app.db import SessionLocal, use_tenant
from app.models import Business, Domain, FirewallBlock, FirewallEvent, PlatformSetting, StoreProtection

FORCE_IN_TESTS = False  # the firewall stays out of the way in tests, except its own (tests/test_firewall.py)


@dataclass(frozen=True)
class Rule:
    name: str
    label: str  # shown in KIKI admin
    method: str | None  # None = any
    path: re.Pattern | None  # None = any path
    limit: int
    seconds: int


RULES = [
    Rule("code_guessing", "Checking discount or gift card codes", "POST", re.compile(r"^/shop/(discount-codes|gift-cards?)/(check|balance)"), 15, 600),
    Rule("customer_uploads", "Customer photo uploads", "POST", re.compile(r"^/shop/uploads$"), 20, 3600),
    Rule("ab_events", "A/B test counts", "POST", re.compile(r"^/shop/ab$"), 60, 600),
    Rule("store_forms", "Store checkouts, bookings and forms", "POST", re.compile(r"^/shop/(?!ab$)"), 40, 600),
    Rule("error_reports", "Browser error reports", "POST", re.compile(r"^/errors$"), 30, 600),
    Rule("everything", "All requests", None, None, 1200, 60),
]
FAILED_SIGN_IN = Rule("failed_sign_in", "Failed sign-ins", None, None, 30, 600)  # counted from 401 answers
STRICT_CHECKOUT = Rule("store_strict", "Store's strict checkout limit", "POST", re.compile(r"^/shop/(?!ab$)"), 10, 600)  # Advanced protection
LABELS = {r.name: r.label for r in [*RULES, FAILED_SIGN_IN]} | {
    "blocked": "Blocked network", "store_ip": "Blocked by the store (IP)", "store_country": "Blocked by the store (country)",
    "store_strict": "Store's strict checkout limit"}
EXEMPT = re.compile(r"^/(health$|cron/)")  # hosting health checks and the scheduled jobs (secret-protected)
DEFAULTS = {"enabled": True, "auto_block": True, "auto_block_after": 20, "auto_block_minutes": 60}

_lock = threading.Lock()
_counts: dict[tuple[str, str, int], int] = {}  # (rule, ip, window) -> requests
_pending: dict[tuple[str, str], list] = {}  # (rule, ip) -> [hits not saved yet, last save, last path]
_blocks: list[tuple[ipaddress.IPv4Network | ipaddress.IPv6Network, datetime | None]] = []
_settings: dict = dict(DEFAULTS)
_loaded_at = 0.0
RELOAD_SECONDS = 30
SAVE_EVERY = 10  # seconds between log writes per IP and rule


def client_ip(request: Request) -> str:
    """The visitor's IP. Behind Cloudflare it comes from CF-Connecting-IP (set FIREWALL_TRUST=cloudflare
    only when the API can't be reached any other way, or anyone could pretend to be any IP)."""
    trust = get_settings().firewall_trust
    if trust == "cloudflare" and request.headers.get("cf-connecting-ip"):
        return request.headers["cf-connecting-ip"].strip()
    if trust == "forwarded" and request.headers.get("x-forwarded-for"):
        return request.headers["x-forwarded-for"].split(",")[0].strip()
    return request.client.host if request.client else "0.0.0.0"


def active() -> bool:
    return get_settings().app_env != "test" or FORCE_IN_TESTS


def reset() -> None:
    """Forget counters and reload blocks and settings now (after an admin change, and in tests)."""
    global _loaded_at
    with _lock:
        _counts.clear()
        _pending.clear()
        _loaded_at = 0.0
        _hosts.clear()
        _stores.clear()


def _reload() -> None:
    """Blocks and settings, at most every RELOAD_SECONDS (runs in a worker thread)."""
    global _loaded_at, _blocks, _settings
    if time.monotonic() - _loaded_at < RELOAD_SECONDS and _loaded_at:
        return
    now = datetime.now(UTC)
    try:
        with SessionLocal() as s:
            rows = s.execute(select(FirewallBlock.network, FirewallBlock.expires_at).where(
                FirewallBlock.removed_at.is_(None), (FirewallBlock.expires_at.is_(None)) | (FirewallBlock.expires_at > now))).all()
            row = s.get(PlatformSetting, "firewall")
            settings = {**DEFAULTS, **(row.value if row else {})}
    except Exception:  # noqa: BLE001 - if the database is down, keep the last known blocks
        _loaded_at = time.monotonic()
        return
    _blocks = [(ipaddress.ip_network(str(n), strict=False), e) for n, e in rows]
    _settings = settings
    _loaded_at = time.monotonic()


def blocked(ip: str) -> bool:
    _reload()
    try:
        addr = ipaddress.ip_address(ip)
    except ValueError:
        return False
    now = datetime.now(UTC)
    return any(addr in net and (until is None or until > now) for net, until in _blocks)


def enabled() -> bool:
    _reload()
    return bool(_settings.get("enabled", True))


def _bump(rule: Rule, ip: str, add: int = 1) -> int:
    window = int(time.time() // rule.seconds)
    key = (rule.name, ip, window)
    with _lock:
        _counts[key] = _counts.get(key, 0) + add
        if len(_counts) > 100_000:  # drop old windows
            for k in [k for k in _counts if k[2] < window - 1]:
                _counts.pop(k, None)
        return _counts[key]


def _count(rule: Rule, ip: str) -> int:
    return _counts.get((rule.name, ip, int(time.time() // rule.seconds)), 0)


def _local(ip: str) -> bool:
    """Your own computer or a private network (local development, the hosting provider's internal traffic)."""
    try:
        addr = ipaddress.ip_address(ip)
    except ValueError:
        return False
    return addr.is_loopback or addr.is_private


def from_web_server(request: Request) -> bool:
    """The web app's own server (loading store pages for shoppers), proven by the shared secret."""
    secret, sent = get_settings().web_server_secret, request.headers.get("x-kiki-web", "")
    return bool(secret) and hmac.compare_digest(secret, sent)


def over_limit(request: Request, ip: str) -> Rule | None:
    """Counts this request against the rules that apply; returns the first one it goes over."""
    path, method = request.url.path, request.method
    web_server = from_web_server(request)
    roomy = 10 if get_settings().app_env == "development" and _local(ip) else 1  # testing on your own computer
    if method == "OPTIONS" or EXEMPT.match(path):
        return None
    if _count(FAILED_SIGN_IN, ip) >= FAILED_SIGN_IN.limit:
        return FAILED_SIGN_IN
    hit = None
    for rule in RULES:  # every rule that applies counts the request; the first one it goes over answers
        if rule.name == "everything" and web_server:
            continue
        if (rule.method is None or rule.method == method) and (rule.path is None or rule.path.match(path)):
            if _bump(rule, ip) > rule.limit * roomy and hit is None:
                hit = rule
    return hit


def failed_sign_in(ip: str) -> None:
    _bump(FAILED_SIGN_IN, ip)


def retry_after(rule: Rule) -> int:
    return rule.seconds - int(time.time() % rule.seconds)


def record(ip: str, rule: str, path: str, business_id: str | None = None) -> None:
    """Logs a limited or blocked request (grouped; saved at most every SAVE_EVERY seconds per IP and
    rule), and blocks IPs that keep coming back. Runs in a worker thread; never raises."""
    key = (f"{rule}:{business_id or ''}", ip)
    with _lock:
        entry = _pending.setdefault(key, [0, 0.0, path])
        entry[0] += 1
        entry[2] = path[:300]
        if time.monotonic() - entry[1] < SAVE_EVERY:
            return
        hits, entry[0], entry[1] = entry[0], 0, time.monotonic()
    now = datetime.now(UTC)
    try:
        with SessionLocal() as s:
            row = s.scalar(select(FirewallEvent).where(FirewallEvent.ip == ip, FirewallEvent.rule == rule, FirewallEvent.business_id == business_id,
                                                       FirewallEvent.last_at > now - timedelta(hours=1)).order_by(FirewallEvent.last_at.desc()).limit(1))
            if row:
                row.count, row.last_at, row.path = row.count + hits, now, path[:300]
            else:
                s.add(FirewallEvent(ip=ip, rule=rule, path=path[:300], count=hits, first_at=now, last_at=now, business_id=business_id))
            s.flush()
            if rule != "blocked" and not rule.startswith("store_") and _settings.get("auto_block", True) and not _local(ip):  # never lock out your own network
                recent = s.scalar(select(func.coalesce(func.sum(FirewallEvent.count), 0)).where(
                    FirewallEvent.ip == ip, FirewallEvent.rule != "blocked", ~FirewallEvent.rule.startswith("store_"),
                    FirewallEvent.last_at > now - timedelta(hours=1))) or 0
                already = s.scalar(select(FirewallBlock.id).where(
                    FirewallBlock.network == ip, FirewallBlock.removed_at.is_(None),
                    (FirewallBlock.expires_at.is_(None)) | (FirewallBlock.expires_at > now)).limit(1))
                if recent >= int(_settings.get("auto_block_after", 20)) and already is None:
                    minutes = int(_settings.get("auto_block_minutes", 60))
                    s.add(FirewallBlock(network=ip, reason=f"Kept going over the limits ({LABELS.get(rule, rule)})",
                                        created_by="auto", expires_at=now + timedelta(minutes=minutes)))
                    global _loaded_at
                    _loaded_at = 0.0  # take effect now
            s.commit()
    except Exception:  # noqa: BLE001
        pass


SECURITY_HEADERS = {
    "X-Content-Type-Options": "nosniff",
    "Referrer-Policy": "strict-origin-when-cross-origin",
    "X-Frame-Options": "DENY",  # the API is never shown inside another page
}


# ---------- Advanced protection: a store's own rules (Pro and Premium) ----------

@dataclass(frozen=True)
class StoreRules:
    business_id: str
    networks: tuple
    countries_mode: str
    countries: frozenset[str]
    strict_checkout: bool


_hosts: dict[str, tuple[str | None, float]] = {}  # store address -> (business id, when looked up)
_stores: dict[str, tuple[StoreRules | None, float]] = {}  # business id -> (its rules if they apply, when loaded)
STORE_CACHE_SECONDS = 30


def forget_store(business_id: str) -> None:
    """After an owner changes their rules: use the new ones right away."""
    _stores.pop(str(business_id), None)


def _store_id(host: str) -> str | None:
    host = host.lower().split(":")[0].rstrip(".")
    hit = _hosts.get(host)
    if hit and time.monotonic() - hit[1] < 300:
        return hit[0]
    try:
        with SessionLocal() as s:
            bid = s.scalar(select(Domain.business_id).where(Domain.hostname == host, Domain.verified))
    except Exception:  # noqa: BLE001
        return None
    _hosts[host] = (str(bid) if bid else None, time.monotonic())
    if len(_hosts) > 50_000:
        _hosts.clear()
    return str(bid) if bid else None


def _rules(business_id: str) -> StoreRules | None:
    hit = _stores.get(business_id)
    if hit and time.monotonic() - hit[1] < STORE_CACHE_SECONDS:
        return hit[0]
    from app import billing  # here, to keep the firewall's imports light

    rules = None
    try:
        with SessionLocal() as s:
            row = s.get(StoreProtection, business_id)
            if row is not None and row.enabled:
                use_tenant(s, business_id=business_id)
                business = s.get(Business, business_id)
                if business is not None and billing.protection_allowed(business):
                    nets = []
                    for n in row.blocked_ips:
                        try:
                            nets.append(ipaddress.ip_network(n, strict=False))
                        except ValueError:
                            pass
                    rules = StoreRules(business_id, tuple(nets), row.countries_mode, frozenset(c.upper() for c in row.countries), row.strict_checkout)
    except Exception:  # noqa: BLE001 - never break a store because its rules couldn't load
        return None
    _stores[business_id] = (rules, time.monotonic())
    return rules


def visitor_country(request: Request) -> str | None:
    """Two-letter country, from Cloudflare (only trusted when KIKI runs behind it). None when unknown."""
    if get_settings().firewall_trust != "cloudflare":
        return None
    c = (request.headers.get("cf-ipcountry") or "").upper()
    return c if len(c) == 2 and c not in ("XX", "T1") else None


def store_check(request: Request, ip: str) -> tuple[int, str, str] | None:
    """A store's own rules, for requests to that store (its pages' data, checkout, forms).
    Returns (status, rule, store id) when the request is stopped. Runs in a worker thread."""
    path = request.url.path
    host = request.query_params.get("host")
    if not host or not (path.startswith("/shop/") or path.startswith("/public/")):
        return None
    bid = _store_id(host)
    rules = _rules(bid) if bid else None
    if rules is None:
        return None
    try:
        addr = ipaddress.ip_address(ip)
        if any(addr in n for n in rules.networks):
            return 403, "store_ip", bid
    except ValueError:
        pass
    country = visitor_country(request)
    if country and rules.countries_mode != "off" and rules.countries:
        if (rules.countries_mode == "block" and country in rules.countries) or (rules.countries_mode == "allow_only" and country not in rules.countries):
            return 403, "store_country", bid
    if rules.strict_checkout and request.method == "POST" and STRICT_CHECKOUT.path.match(path):
        if _bump(Rule(STRICT_CHECKOUT.name, "", None, None, STRICT_CHECKOUT.limit, STRICT_CHECKOUT.seconds), f"{bid}:{ip}") > STRICT_CHECKOUT.limit:
            return 429, "store_strict", bid
    return None
