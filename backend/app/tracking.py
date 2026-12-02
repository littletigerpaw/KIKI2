"""Carriers and their public tracking pages."""

from urllib.parse import quote

CARRIERS: dict[str, tuple[str, str | None]] = {
    # key: (name shown to people, tracking page with {number})
    "usps": ("USPS", "https://tools.usps.com/go/TrackConfirmAction?tLabels={number}"),
    "ups": ("UPS", "https://www.ups.com/track?tracknum={number}"),
    "fedex": ("FedEx", "https://www.fedex.com/fedextrack/?trknbr={number}"),
    "dhl": ("DHL", "https://www.dhl.com/global-en/home/tracking/tracking-express.html?submit=1&tracking-id={number}"),
    "other": ("Other carrier", None),  # the store pastes its carrier's tracking link
}


def carrier_name(carrier: str | None) -> str | None:
    return CARRIERS[carrier][0] if carrier in CARRIERS else None


def tracking_url(carrier: str | None, number: str | None, link: str | None) -> str | None:
    """Where a customer can follow their package."""
    if carrier == "other":
        return link
    template = CARRIERS.get(carrier or "", (None, None))[1]
    if template and number:
        return template.format(number=quote(number.replace(" ", ""), safe=""))
    return None
