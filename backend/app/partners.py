"""Reselling other operators' tours: building the tracked booking link.

An agency earns commission when the customer books through a link carrying its affiliate id:
- FareHarbor: the agency's affiliate short name ("asn") on the operator's FareHarbor booking link.
- Viator: the agency's partner id ("pid", plus an optional campaign "mcid") on a viator.com link.
- Other: the link exactly as the operator or platform gave it (it usually carries its own id).

Links are checked so a "FareHarbor" link really goes to fareharbor.com, and only https links
are used. The agency should confirm the parameters with each program's dashboard.
"""

from urllib.parse import parse_qsl, urlencode, urlsplit, urlunsplit

PROVIDER_HOSTS = {"fareharbor": "fareharbor.com", "viator": "viator.com"}
PROVIDER_NAMES = {"fareharbor": "FareHarbor", "viator": "Viator", "other": "Partner"}


def check_link(provider: str, url: str) -> str | None:
    """None if fine, else what's wrong."""
    parts = urlsplit(url.strip())
    if parts.scheme != "https" or not parts.netloc:
        return "Use the full https:// booking link"
    host = parts.hostname or ""
    expected = PROVIDER_HOSTS.get(provider)
    if expected and not (host == expected or host.endswith("." + expected)):
        return f"A {PROVIDER_NAMES[provider]} link should start with https://{'www.' if provider == 'viator' else ''}{expected}"
    return None


def tracked_link(provider: str, url: str, profile: dict) -> str:
    """The booking link with the agency's affiliate id added (never overriding one already there)."""
    parts = urlsplit(url.strip())
    query = dict(parse_qsl(parts.query, keep_blank_values=True))
    if provider == "fareharbor" and profile.get("fareharbor_asn"):
        query.setdefault("asn", profile["fareharbor_asn"])
    elif provider == "viator" and profile.get("viator_pid"):
        query.setdefault("pid", profile["viator_pid"])
        if profile.get("viator_mcid"):
            query.setdefault("mcid", profile["viator_mcid"])
        query.setdefault("medium", "link")
    return urlunsplit((parts.scheme, parts.netloc, parts.path, urlencode(query), parts.fragment))


def footer_lines(profile: dict) -> list[str]:
    """Accreditation shown on the store (some states require Seller of Travel numbers on the site)."""
    if not profile.get("show_on_site", True):
        return []
    lines = []
    for key, label in (("iata_number", "IATA"), ("iatan_number", "IATAN"), ("clia_number", "CLIA")):
        if profile.get(key):
            lines.append(f"{label} {profile[key]}")
    for reg in profile.get("seller_of_travel", []):
        lines.append(f"Seller of Travel ({reg['state']}) #{reg['number']}")
    return lines


def lightframe_url(provider: str, url: str, profile: dict) -> str | None:
    """For FareHarbor booking links: the tracked link FareHarbor's overlay script opens on top of
    the page. Only FareHarbor's /embeds/book/ links work in the overlay."""
    if provider != "fareharbor" or not urlsplit(url).path.startswith("/embeds/book/"):
        return None
    return tracked_link(provider, url, profile)
