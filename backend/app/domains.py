"""Connecting a domain a business already owns (e.g. joesbakery.com) to its KIKI site.

Every business's main address is its free <slug>.<KIKI domain>. Owners who already have a domain
can also connect it: they add two DNS records where they bought it (one pointing it at KIKI, one
proving it's theirs) and `check` confirms them. The domain is added to KIKI's Vercel project,
which issues HTTPS. KIKI doesn't buy domains.

Without Vercel configured (local development), domains are checked with plain DNS lookups and a
KIKI TXT token. Any *.localhost name verifies without DNS.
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
