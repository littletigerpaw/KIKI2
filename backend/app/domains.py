"""A business's web addresses beyond its free <slug>.<KIKI domain> one.

Two ways to get a real domain:
- **Through KIKI** (the main way): search, pick one, done. KIKI buys it on Vercel in the business's
  name (one is included with every plan), attaches it to KIKI's Vercel project, and Vercel issues
  HTTPS. No DNS for the owner to touch. See `suggest`, `purchase` and `advance`.
- **Connect one they already own**: they add two DNS records where they bought it (pointing it at
  KIKI and proving it's theirs); `check` confirms them.

Without Vercel configured (local development), own domains are checked with plain DNS lookups and a
KIKI TXT token, and purchases are simulated. Any *.localhost name verifies without DNS.
"""

import re
import secrets
from dataclasses import dataclass
from datetime import UTC, datetime

import dns.exception
import dns.resolver

from app import vercel
from app.config import get_settings
from app.models import Domain

HOSTNAME = re.compile(r"^(?=.{4,253}$)([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$")
TXT_PREFIX = "_kiki-verify"


def clean(raw: str) -> str:
    """'https://WWW.Luna.com/shop' -> 'www.luna.com'."""
    host = raw.strip().lower()
    host = re.sub(r"^[a-z]+://", "", host).split("/")[0].split(":")[0].rstrip(".")
    return host


def problem_with(host: str) -> str | None:
    """Why this can't be a custom domain, or None."""
    platform = get_settings().platform_domain
    if not HOSTNAME.match(host) and not (local(host) and re.match(r"^[a-z0-9.-]+\.localhost$", host)):
        return "That doesn't look like a web address. Enter something like www.yourbusiness.com"
    if host == platform or host.endswith("." + platform):
        return f"Addresses ending in {platform} are already free with KIKI"
    return None


def local(host: str) -> bool:
    return host.endswith(".localhost") and get_settings().app_env != "production"


def apex(host: str) -> bool:
    """A bare domain (luna.com) can't have a CNAME; it needs an A record. A rough rule that's right
    for the common cases (it treats two-part country domains like luna.co.uk as subdomains)."""
    return host.count(".") == 1


@dataclass
class Record:
    type: str
    name: str  # what to type in the "Name"/"Host" box
    value: str
    purpose: str


def records(domain: Domain) -> list[Record]:
    """The DNS records the owner adds at their domain provider (own domains only)."""
    s = get_settings()
    host = domain.hostname
    sub = host.split(".")[0]
    a_value, cname_value = (vercel.A_RECORD, vercel.CNAME) if vercel.enabled() else (s.domains_ip, s.domains_cname)
    point = Record("A", "@", a_value, "Sends visitors to your KIKI site") if apex(host) else \
        Record("CNAME", sub, cname_value, "Sends visitors to your KIKI site")
    if vercel.enabled():
        proofs = [Record(v.get("type", "TXT"), _relative(v.get("domain", ""), host), v.get("value", ""), "Proves the domain is yours")
                  for v in (domain.verification or [])]
        return [point, *proofs]
    prove = Record("TXT", f"{TXT_PREFIX}.{sub}" if not apex(host) else TXT_PREFIX, domain.verify_token or "", "Proves the domain is yours")
    return [point, prove]


def _relative(name: str, host: str) -> str:
    """'_vercel.luna.com' -> '_vercel' (what goes in the provider's Name box)."""
    root = ".".join(host.split(".")[-2:])
    return name[: -len(root) - 1] if name.endswith("." + root) else name


def new_token() -> str:
    return "kiki-" + secrets.token_hex(12)


def _lookup(name: str, kind: str) -> list[str]:
    try:
        answer = dns.resolver.resolve(name, kind, lifetime=5)
    except (dns.resolver.NXDOMAIN, dns.resolver.NoAnswer, dns.resolver.NoNameservers, dns.exception.Timeout):
        return []
    if kind == "TXT":
        return [b"".join(r.strings).decode(errors="ignore") for r in answer]
    return [r.to_text().rstrip(".").lower() for r in answer]


def check(domain: Domain) -> bool:
    """Looks the domain up; marks it verified, or records what's missing."""
    domain.checked_at = datetime.now(UTC)
    if local(domain.hostname):
        problem = None
    elif vercel.enabled():
        problem = _check_vercel(domain)
    else:
        problem = _check_dns(domain)
    domain.problem = problem
    if problem is None and not domain.verified:
        domain.verified, domain.verified_at = True, domain.checked_at
    return problem is None


def _check_vercel(domain: Domain) -> str | None:
    try:
        state = vercel.verify(domain.hostname) if domain.verification else vercel.status(domain.hostname)
        if not state.get("verified"):
            domain.verification = state.get("verification") or domain.verification
            return "The TXT record (proving it's yours) isn't showing yet. DNS changes can take a few minutes, sometimes up to a day."
        if vercel.misconfigured(domain.hostname):
            return f"The {'A' if apex(domain.hostname) else 'CNAME'} record isn't pointing to KIKI yet. DNS changes can take a few minutes, sometimes up to a day."
    except vercel.VercelError as e:
        return str(e)
    return None


def _check_dns(domain: Domain) -> str | None:
    s = get_settings()
    txt = _lookup(f"{TXT_PREFIX}.{domain.hostname}", "TXT")
    if apex(domain.hostname):
        points = s.domains_ip in _lookup(domain.hostname, "A")
    else:
        points = s.domains_cname in _lookup(domain.hostname, "CNAME") or s.domains_ip in _lookup(domain.hostname, "A")
    if domain.verify_token not in txt and not points:
        return "We can't see either record yet. DNS changes can take a few minutes (sometimes up to a day)."
    if domain.verify_token not in txt:
        return "The address points to KIKI, but the TXT record (proving it's yours) isn't there yet."
    if not points:
        return f"The TXT record is there, but the address doesn't point to KIKI yet ({'A record' if apex(domain.hostname) else 'CNAME'} missing)."
    return None


def connect_own(domain: Domain) -> None:
    """Registers a domain the business already owns with Vercel (it then waits for their DNS)."""
    if vercel.enabled() and not local(domain.hostname):
        state = vercel.attach(domain.hostname)
        domain.verification = state.get("verification") or []


# ---------- Getting a domain through KIKI ----------

ENDINGS = ["com", "co", "net", "shop", "store", "us", "biz", "online", "site"]


def suggest(query: str) -> list[str]:
    """Names to look up for what the owner typed: 'Austin Adventures' -> austinadventures.com, getaustinadventures.com..."""
    raw = clean(query).removeprefix("www.")
    if "." in raw and HOSTNAME.match(raw):
        base, exact = raw.split(".")[0], [raw]
    else:
        base, exact = re.sub(r"[^a-z0-9-]", "", raw.replace(" ", "")), []
    base = base.strip("-")[:50]
    if len(base) < 2:
        return exact
    names = exact + [f"{base}.{e}" for e in ENDINGS] + [f"{v}.com" for v in (f"get{base}", f"{base}hq", f"the{base}", f"shop{base}")]
    return list(dict.fromkeys(names))


def included(offer: "vercel.Offer", already_used: bool) -> bool:
    """Free with the plan: available, not premium, and cheap enough every year (renewals included)."""
    cap = get_settings().free_domain_cap_cents
    return (offer.available and not offer.premium and not already_used and offer.price_cents is not None
            and offer.renewal_cents is not None and offer.price_cents <= cap and offer.renewal_cents <= cap)


def purchase(domain: Domain, contact: dict) -> None:
    """Buys the domain on Vercel in the business's name (or simulates it locally)."""
    if not vercel.enabled():
        domain.purchase_status, domain.verified, domain.verified_at = "test", True, datetime.now(UTC)
        return
    first, renewal = vercel.price(domain.hostname)
    cap = get_settings().free_domain_cap_cents
    if round(first * 100) > cap or round(renewal * 100) > cap:
        raise vercel.VercelError("That domain's price changed and it's no longer included. Please pick another.")
    domain.price_cents, domain.renewal_cents = round(first * 100), round(renewal * 100)
    domain.order_id = vercel.buy(domain.hostname, first, contact)
    domain.purchase_status = "pending"


def advance(domain: Domain) -> bool:
    """Moves a bought domain along: once registered, it's attached to KIKI's project (HTTPS follows).
    True when it just became ready."""
    if domain.purchase_status != "pending" or not domain.order_id:
        return False
    try:
        state = vercel.order_state(domain.order_id)
        if state == "failed":
            domain.purchase_status, domain.problem = "failed", "The registration didn't go through. You haven't used your included domain; please pick another."
            return False
        if state != "done":
            return False
        vercel.attach(domain.hostname)  # our own registration: Vercel trusts it straight away
    except vercel.VercelError as e:
        domain.problem = str(e)
        return False
    domain.purchase_status, domain.problem = "active", None
    domain.verified, domain.verified_at = True, datetime.now(UTC)
    return True
