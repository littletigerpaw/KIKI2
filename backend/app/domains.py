"""Custom domains: a business connects its own web address to its KIKI site.

1. The owner adds e.g. www.lunaboutique.com. KIKI gives them two DNS records to add where they
   bought the domain: one pointing the address at KIKI (CNAME, or an A record for a bare domain),
   and a TXT record with a secret token that proves they own it.
2. `check` looks the records up. Once both are right the domain is verified: the site answers on it,
   HTTPS certificates may be issued for it (see `tls_allowed`), and Apple Pay / Google Pay are
   registered on it.

Locally, any *.localhost name verifies without DNS (browsers send *.localhost to this computer).
"""

import re
import secrets
from dataclasses import dataclass
from datetime import UTC, datetime

import dns.exception
import dns.resolver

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
    """The DNS records the owner adds at their domain provider."""
    s = get_settings()
    host = domain.hostname
    point = Record("A", "@", s.domains_ip, "Sends visitors to your KIKI site") if apex(host) else \
        Record("CNAME", host.split(".")[0], s.domains_cname, "Sends visitors to your KIKI site")
    prove = Record("TXT", f"{TXT_PREFIX}.{host.split('.')[0]}" if not apex(host) else TXT_PREFIX, domain.verify_token or "",
                   "Proves the domain is yours")
    return [point, prove]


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
    """Looks up the DNS records; marks the domain verified, or records what's missing."""
    s = get_settings()
    domain.checked_at = datetime.now(UTC)
    if local(domain.hostname):
        problem = None
    else:
        txt = _lookup(f"{TXT_PREFIX}.{domain.hostname}", "TXT")
        if apex(domain.hostname):
            points = s.domains_ip in _lookup(domain.hostname, "A")
        else:
            points = s.domains_cname in _lookup(domain.hostname, "CNAME") or s.domains_ip in _lookup(domain.hostname, "A")
        if domain.verify_token not in txt and not points:
            problem = "We can't see either record yet. DNS changes can take a few minutes (sometimes up to a day)."
        elif domain.verify_token not in txt:
            problem = "The address points to KIKI, but the TXT record (proving it's yours) isn't there yet."
        elif not points:
            problem = f"The TXT record is there, but the address doesn't point to KIKI yet ({'A record' if apex(domain.hostname) else 'CNAME'} missing)."
        else:
            problem = None
    domain.problem = problem
    if problem is None and not domain.verified:
        domain.verified, domain.verified_at = True, domain.checked_at
    return problem is None
