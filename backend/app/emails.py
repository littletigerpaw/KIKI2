"""Emails to customers and store teams.

Each email is built during the request (so it uses the data as it was then) and handed to
`deliver()`, which runs after the response is sent. Locally, delivery saves the email in the
outbox folder for the /dev/outbox page. A failed email never undoes an order.
"""

import json
import logging
import re
import uuid
from contextvars import ContextVar
from dataclasses import asdict, dataclass, field
from datetime import UTC, date, datetime
from html import escape
from pathlib import Path
from typing import TYPE_CHECKING
from zoneinfo import ZoneInfo

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.config import get_settings
from app.models import Business, Domain, Membership, Site, User
from app.schemas import OrderOut

if TYPE_CHECKING:
    from app.api.bookings import BookingOut
    from app.api.listings import InquiryOut
    from app.api.tickets import OrderOut
    from app.api.menu import FoodOrderOut

log = logging.getLogger(__name__)


@dataclass
class Email:
    to: list[str]
    subject: str
    html: str
    text: str
    kind: str
    business: str
    reply_to: str | None = None  # replies go here (e.g. the customer who wrote in)


def deliver(email: Email) -> None:
    if not any(email.to):  # e.g. a walk-in who gave no email
        return
    try:
        if get_settings().email_mode == "outbox":
            folder = Path(get_settings().outbox_dir).resolve()
            folder.mkdir(parents=True, exist_ok=True)
            now = datetime.now(UTC)
            record = {"id": uuid.uuid4().hex, "sent_at": now.isoformat(), **asdict(email)}
            (folder / f"{now.strftime('%Y%m%d%H%M%S%f')}-{record['id'][:8]}.json").write_text(json.dumps(record))
    except Exception:  # an email problem must never break checkout or order handling
        log.exception("Could not deliver %s email to %s", email.kind, email.to)


def read_outbox(limit: int = 100) -> list[dict]:
    folder = Path(get_settings().outbox_dir).resolve()
    if not folder.exists():
        return []
    files = sorted(folder.glob("*.json"), reverse=True)[:limit]
    return [json.loads(f.read_text()) for f in files]


def clear_outbox() -> None:
    for f in Path(get_settings().outbox_dir).resolve().glob("*.json"):
        f.unlink()


# ---------- Building the emails ----------

def _money(cents: int) -> str:
    return f"${cents / 100:,.2f}"


@dataclass
class Brand:
    """How a business's emails look: its logo, color and contact details (Store profile)."""

    name: str
    url: str
    color: str = "#0f172a"
    logo_url: str | None = None
    contact: list[str] = field(default_factory=list)  # address, phone, email
    socials: list[tuple[str, str]] = field(default_factory=list)  # (name, link)


# The business whose email is being written. Set by `store_url`, which every customer email calls
# first, so the shared layout can brand all of them without each one passing it along.
_brand: ContextVar[Brand | None] = ContextVar("email_brand", default=None)
HEX = re.compile(r"^#[0-9a-fA-F]{6}$")
SOCIAL_NAMES = {"instagram": "Instagram", "facebook": "Facebook", "tiktok": "TikTok", "x": "X", "youtube": "YouTube"}


def brand_for(session: Session, business: Business, url: str) -> Brand:
    site = session.scalar(select(Site).where(Site.business_id == business.id).order_by(Site.name).limit(1))
    design = (site.published_design or site.design) if site else {}
    color = (design.get("theme") or {}).get("primaryColor")
    prof = business.profile or {}
    a = prof.get("address") if prof.get("show_address", True) else None
    contact = [x for x in [
        ", ".join(p for p in [a.get("line1"), a.get("city"), " ".join(filter(None, [a.get("region"), a.get("postal_code")]))] if p) if a else None,
        prof.get("phone"), prof.get("email"),
    ] if x]
    socials = [(SOCIAL_NAMES.get(k, k), v) for k, v in (prof.get("socials") or {}).items() if v and str(v).startswith("http")]
    logo = prof.get("logo_url")
    return Brand(name=business.name, url=url, color=color if isinstance(color, str) and HEX.match(color) else "#4f46e5",
                 logo_url=logo if isinstance(logo, str) and logo.startswith("http") else None, contact=contact, socials=socials)


def store_url(session: Session, business: Business) -> str:
    host = session.scalar(select(Domain.hostname).where(Domain.business_id == business.id, Domain.is_primary))
    url = get_settings().storefront_url.format(host=host or "")
    _brand.set(brand_for(session, business, url))
    return url


def _text_on(color: str) -> str:
    """White or near-black text, whichever reads better on this background."""
    r, g, b = (int(color[i:i + 2], 16) for i in (1, 3, 5))
    return "#0f172a" if (0.299 * r + 0.587 * g + 0.114 * b) > 170 else "#ffffff"


def team_emails(session: Session, business_id: uuid.UUID) -> list[str]:
    """Owners and admins: the people who hear about new orders."""
    return list(
        session.scalars(
            select(User.email)
            .join(Membership, Membership.user_id == User.id)
            .where(Membership.business_id == business_id, Membership.role.in_(["owner", "admin"]))
            .order_by(User.email)
        )
    )


def _items_table(order: OrderOut) -> tuple[str, str]:
    rows, lines = [], []
    for item in order.items:
        name = item.name + (f" ({item.variant_label})" if item.variant_label else "")
        total = _money(item.unit_price_cents * item.quantity)
        rows.append(
            f'<tr><td style="padding:6px 0">{escape(name)} × {item.quantity}</td>'
            f'<td style="padding:6px 0;text-align:right">{total}</td></tr>'
        )
        lines.append(f"{name} x {item.quantity}  {total}")
    if order.discount_cents:
        rows.append(
            f'<tr><td style="padding:6px 0;color:#15803d">Discount ({escape(order.discount_code or "")})</td>'
            f'<td style="padding:6px 0;text-align:right;color:#15803d">−{_money(order.discount_cents)}</td></tr>'
        )
        lines.append(f"Discount ({order.discount_code})  -{_money(order.discount_cents)}")
    if order.tax_cents:
        rows.append(f'<tr><td style="padding:6px 0">Sales tax</td><td style="padding:6px 0;text-align:right">{_money(order.tax_cents)}</td></tr>')
        lines.append(f"Sales tax  {_money(order.tax_cents)}")
    if order.source != "pos":
        label = "Pickup in store" if order.delivery == "pickup" else "Shipping"
        cost = _money(order.shipping_cents) if order.shipping_cents else "Free"
        rows.append(f'<tr><td style="padding:6px 0">{label}</td><td style="padding:6px 0;text-align:right">{cost}</td></tr>')
        lines.append(f"{label}  {cost}")
    rows.append(
        '<tr><td style="padding:10px 0;border-top:1px solid #e5e7eb;font-weight:600">Total</td>'
        f'<td style="padding:10px 0;border-top:1px solid #e5e7eb;text-align:right;font-weight:600">{_money(order.total_cents)}</td></tr>'
    )
    lines.append(f"Total  {_money(order.total_cents)}")
    return f'<table style="width:100%;border-collapse:collapse;font-size:14px">{"".join(rows)}</table>', "\n".join(lines)


def _tracking_html(order: OrderOut) -> str:
    if not order.carrier:
        return ""
    number = f" · {escape(order.tracking_number)}" if order.tracking_number else ""
    button = (
        f'<p style="margin:12px 0 0"><a href="{escape(order.tracking_url)}" style="color:#4f46e5;font-weight:600">Track your package →</a></p>'
        if order.tracking_url
        else ""
    )
    return (
        '<div style="margin:0 0 20px;padding:14px 16px;background:#f1f5f9;border-radius:8px;font-size:14px">'
        f"<strong>{escape(order.carrier_name or '')}</strong>{number}{button}</div>"
    )


def _layout(store: str, heading: str, body_html: str, link: str, link_label: str) -> str:
    """The shared email: the store's logo and name, the message, a button in its brand color, and
    its address, phone, email and social links at the bottom (when it has set them)."""
    b = _brand.get()
    if b is None or b.name != store:
        b = Brand(name=store, url="", color="#0f172a")
    name = escape(store)
    top = (f'<img src="{escape(b.logo_url)}" alt="{name}" height="44" style="display:block;max-height:44px;max-width:200px;margin:0 0 24px">'
           if b.logo_url else f'<p style="font-weight:700;font-size:18px;margin:0 0 24px">{name}</p>')
    if b.url:
        top = f'<a href="{escape(b.url)}" style="color:#0f172a;text-decoration:none">{top}</a>'
    button = (f'<p style="margin:24px 0 0"><a href="{escape(link)}" style="display:inline-block;background:{b.color};color:{_text_on(b.color)};'
              f'text-decoration:none;padding:10px 18px;border-radius:8px;font-weight:600;font-size:14px">{escape(link_label)}</a></p>') if link else ""
    contact = "".join(f'<p style="margin:0 0 2px">{escape(c)}</p>' for c in b.contact)
    socials = " · ".join(f'<a href="{escape(u)}" style="color:{b.color};text-decoration:none">{escape(n)}</a>' for n, u in b.socials)
    social_line = f'<p style="margin:6px 0 0">{socials}</p>' if socials else ""
    footer = (f'<div style="color:#64748b;font-size:12px;margin-top:20px;line-height:1.5"><p style="margin:0 0 2px;font-weight:600;color:#334155">{name}</p>'
              f'{contact}{social_line}</div>') if contact or socials else ""
    return f"""<!doctype html><html><body style="margin:0;background:#f8fafc;font-family:system-ui,sans-serif;color:#0f172a">
<div style="max-width:520px;margin:0 auto;padding:32px 20px">
{top}
<div style="background:#fff;border:1px solid #e2e8f0;border-top:4px solid {b.color};border-radius:12px;padding:28px">
<h1 style="font-size:22px;margin:0 0 12px">{escape(heading)}</h1>
{body_html}
{button}
</div>
{footer}
<p style="color:#94a3b8;font-size:12px;margin-top:16px">Sent by {name} · Powered by KIKI</p>
</div></body></html>"""


def _address(order: OrderOut) -> str:
    a = order.shipping_address
    parts = [order.name, a.get("line1"), a.get("line2"), f"{a.get('city', '')} {a.get('region') or ''} {a.get('postal_code', '')}".strip(), a.get("country")]
    return "<br>".join(escape(str(p)) for p in parts if p)


def order_confirmation(store: str, url: str, order: OrderOut) -> Email:
    table, text = _items_table(order)
    first = order.name.split(" ")[0]
    body = (
        f'<p style="margin:0 0 20px;color:#475569">Thanks, {escape(first)}! We\'ve received order #{order.number} '
        f"and will let you know when it {'is ready to pick up' if order.delivery == 'pickup' else 'ships'}.</p>"
        + (f'{table}<p style="margin:20px 0 4px;font-weight:600;font-size:14px">Pick up in store</p>'
           f'<p style="margin:0;color:#475569;font-size:14px">We\'ll let you know when it\'s ready. Bring your order number (#{order.number}).</p>'
           if order.delivery == "pickup" else
           f'{table}<p style="margin:20px 0 4px;font-weight:600;font-size:14px">Shipping to</p>'
           f'<p style="margin:0;color:#475569;font-size:14px">{_address(order)}</p>')
    )
    return Email(
        to=[order.email],
        subject=f"Order #{order.number} confirmed – {store}",
        html=_layout(store, f"Order #{order.number} confirmed", body, url, f"Visit {store}"),
        text=f"Thanks, {first}! We've received order #{order.number}.\n\n{text}\n\n{url}",
        kind="order_confirmation",
        business=store,
    )


def new_order_alert(store: str, dashboard_url: str, order: OrderOut, to: list[str]) -> Email:
    table, text = _items_table(order)
    body = f'<p style="margin:0 0 20px;color:#475569">{escape(order.name)} ({escape(order.email)}) just placed an order.</p>{table}'
    return Email(
        to=to,
        subject=f"New order #{order.number} · {_money(order.total_cents)}",
        html=_layout(store, f"New order #{order.number}", body, dashboard_url, "Open orders"),
        text=f"New order #{order.number} from {order.name} ({order.email}).\n\n{text}\n\n{dashboard_url}",
        kind="new_order",
        business=store,
    )


def order_status_email(store: str, url: str, order: OrderOut) -> Email | None:
    """Tells the customer their order shipped (with tracking), was delivered, or was cancelled."""
    tracking = ""
    pickup = order.delivery == "pickup"
    if order.status == "fulfilled" and pickup:
        heading, line = f"Order #{order.number} is ready to pick up", f"Your order is ready. Bring your order number (#{order.number}) when you come in."
    elif order.status == "fulfilled":
        heading, line = f"Order #{order.number} is on its way", "Good news: your order has shipped."
        tracking = _tracking_html(order)
    elif order.status == "delivered":
        heading, line = (f"Order #{order.number} was picked up", "Thanks for picking up your order. We hope you love it!") if pickup else \
            (f"Order #{order.number} was delivered", "Your order has been delivered. We hope you love it!")
    elif order.status == "cancelled":
        heading, line = f"Order #{order.number} was cancelled", "Your order has been cancelled. If you have questions, reply to this email."
    else:
        return None
    table, text = _items_table(order)
    return Email(
        to=[order.email],
        subject=f"{heading} – {store}",
        html=_layout(store, heading, f'<p style="margin:0 0 20px;color:#475569">{escape(line)}</p>{tracking}{table}', url, f"Visit {store}"),
        text=f"{line}\n\n" + (f"Track your package: {order.tracking_url}\n\n" if tracking and order.tracking_url else "") + f"{text}\n\n{url}",
        kind=f"order_{order.status}",
        business=store,
    )


# ---------- Bookings ----------

def _when(b: "BookingOut") -> str:
    """e.g. "Friday, December 5 at 2:30 PM" in the business's time zone (bookings arrive in it)."""
    return b.starts_at.strftime("%A, %B %-d at %-I:%M %p")


def _booking_details(b: "BookingOut") -> str:
    rows = [("When", _when(b)), ("Service", b.service_name)]
    if b.add_ons:
        rows.append(("Add-ons", ", ".join(a["name"] for a in b.add_ons)))
    if b.profile_summary:
        rows.append(("For", b.profile_summary))
    if b.staff_name:
        rows.append(("With", b.staff_name))
    if b.party_size > 1:
        rows.append(("People", str(b.party_size)))
    left = b.price_cents - b.paid_cents if not b.pack_credits else 0
    if b.discount_cents:
        rows.append((f"Discount ({b.discount_code})", f"-{_money(b.discount_cents)}"))
    if b.pack_credits:
        rows.append(("Paid", f"{b.pack_credits} class pack credit{'s' if b.pack_credits > 1 else ''}"))
    elif b.paid_cents and left <= 0:
        rows.append(("Paid", _money(b.paid_cents) + (f" ({b.card_label})" if b.card_label else "")))
    elif b.paid_cents:
        rows.append(("Deposit paid", _money(b.paid_cents)))
        rows.append(("Due at your visit", _money(left)))
    else:
        rows.append(("Price", _money(b.price_cents) + (" (pay at your visit)" if b.price_cents else "")))
    if b.refunded_cents:
        rows.append(("Refunded", _money(b.refunded_cents)))
    cells = "".join(
        f'<tr><td style="padding:4px 12px 4px 0;color:#64748b">{escape(k)}</td><td style="padding:4px 0;font-weight:600">{escape(v)}</td></tr>'
        for k, v in rows
    )
    return f'<table style="font-size:14px;border-collapse:collapse">{cells}</table>'


def booking_email(store: str, url: str, b: "BookingOut", kind: str, was: str | None = None, series: list | None = None) -> Email:
    """To the customer: their booking is confirmed, moved to a new time (`was`: the old one), or was cancelled."""
    if kind == "confirmed":
        heading, line = "You're booked!", f"See you {_when(b)}."
    elif kind == "moved":
        heading, line = "Your booking has a new time", f"We'll see you {_when(b)} instead of {was}." if was else f"See you {_when(b)}."
    else:
        heading, line = "Your booking was cancelled", "If you'd like another time, you can book again anytime."
    body = f'<p style="margin:0 0 16px;color:#475569">{escape(line)}</p>{_booking_details(b)}'
    if series:
        dates = "".join(f"<li>{escape(d.strftime('%A, %B %-d at %-I:%M %p'))}</li>" for d in series)
        title = f"All {len(series)} cancelled" if kind == "cancelled" else f"All {len(series)} bookings"
        body += f'<p style="margin:16px 0 4px;font-weight:600;font-size:14px">{title}</p><ul style="margin:0;padding-left:18px;color:#475569;font-size:14px">{dates}</ul>'
    return Email(
        to=[b.email],
        subject=f"{heading} {b.service_name}, {_when(b)}{f' (+{len(series) - 1} more)' if series else ''} – {store}",
        html=_layout(store, heading, body, f"{url}/book" if kind == "cancelled" else f"{url}/account", "Book again" if kind == "cancelled" else "See your bookings"),
        text=f"{heading}\n{b.service_name}, {_when(b)}\n{url}",
        kind=f"booking_{kind}",
        business=store,
    )


def new_booking_alert(store: str, b: "BookingOut", to: list[str]) -> Email:
    body = f'<p style="margin:0 0 16px;color:#475569">{escape(b.name)} ({escape(b.email)}) booked:</p>{_booking_details(b)}'
    return Email(
        to=to,
        subject=f"New booking: {b.service_name}, {_when(b)}",
        html=_layout(store, "New booking", body, f"{get_settings().dashboard_url}/dashboard", "Open schedule"),
        text=f"New booking from {b.name}: {b.service_name}, {_when(b)}",
        kind="new_booking",
        business=store,
    )


def booking_cancelled_alert(store: str, b: "BookingOut", to: list[str]) -> Email:
    body = f'<p style="margin:0 0 16px;color:#475569">{escape(b.name)} cancelled:</p>{_booking_details(b)}'
    return Email(
        to=to,
        subject=f"Booking cancelled: {b.service_name}, {_when(b)}",
        html=_layout(store, "Booking cancelled", body, f"{get_settings().dashboard_url}/dashboard", "Open schedule"),
        text=f"{b.name} cancelled {b.service_name}, {_when(b)}",
        kind="booking_cancelled_alert",
        business=store,
    )


# ---------- Restaurant orders ----------

def _food_lines(order: "FoodOrderOut") -> str:
    rows = []
    for item in order.items:
        extras = ", ".join(c["option"] for c in item["choices"])
        detail = f'<br><span style="color:#64748b;font-size:13px">{escape(extras)}</span>' if extras else ""
        note = f'<br><span style="color:#64748b;font-size:13px">“{escape(item["notes"])}”</span>' if item.get("notes") else ""
        rows.append(
            f'<tr><td style="padding:6px 0">{item["quantity"]} × {escape(item["name"])}{detail}{note}</td>'
            f'<td style="padding:6px 0;text-align:right;vertical-align:top">{_money(item["unit_price_cents"] * item["quantity"])}</td></tr>'
        )
    for label, cents in (("Delivery", order.delivery_fee_cents), ("Tip", order.tip_cents)):
        if cents:
            rows.append(f'<tr><td style="padding:6px 0;color:#64748b">{label}</td><td style="padding:6px 0;text-align:right">{_money(cents)}</td></tr>')
    rows.append(
        '<tr><td style="padding:10px 0;border-top:1px solid #e5e7eb;font-weight:600">Total</td>'
        f'<td style="padding:10px 0;border-top:1px solid #e5e7eb;text-align:right;font-weight:600">{_money(order.total_cents)}</td></tr>'
    )
    return f'<table style="width:100%;border-collapse:collapse;font-size:14px">{"".join(rows)}</table>'


def _food_when(order: "FoodOrderOut") -> str:
    if order.scheduled_for:
        return f"for {order.scheduled_for.strftime('%A at %-I:%M %p')}"
    return "as soon as possible"


def food_received(store: str, url: str, order: "FoodOrderOut", key: str) -> Email:
    link = f"{url}/order/{order.id}?key={key}"
    kind = {"pickup": "pickup", "delivery": "delivery"}.get(order.kind, "")
    got = (f"We got your order #{order.number} for table {order.table_label}. We'll bring it over as soon as it's ready."
           if order.kind == "table" else f"We got your {kind} order #{order.number}, {_food_when(order)}. Follow it live with the button below.")
    body = (
        f'<p style="margin:0 0 16px;color:#475569">Thanks, {escape(order.name.split(" ")[0])}! {escape(got)}</p>'
        f"{_food_lines(order)}"
    )
    return Email(
        to=[order.email],
        subject=f"Order #{order.number} received – {store}",
        html=_layout(store, f"Order #{order.number} received", body, link, "Follow your order"),
        text=f"We got your order #{order.number}. Follow it: {link}",
        kind="food_received",
        business=store,
    )


def new_food_order_alert(store: str, order: "FoodOrderOut", to: list[str]) -> Email:
    body = (
        f'<p style="margin:0 0 16px;color:#475569">{escape(f"Table {order.table_label}" if order.kind == "table" else order.kind.title())} order from {escape(order.name)}'
        f"{escape(f' ({order.phone})' if order.phone else '')}, {escape(_food_when(order))}.</p>{_food_lines(order)}"
    )
    return Email(
        to=to,
        subject=f"New {f'table {order.table_label}' if order.kind == 'table' else order.kind} order #{order.number} · {_money(order.total_cents)}",
        html=_layout(store, f"New order #{order.number}", body, f"{get_settings().dashboard_url}/dashboard", "Open kitchen"),
        text=f"New {order.kind} order #{order.number} from {order.name}",
        kind="new_food_order",
        business=store,
    )


def food_status_email(store: str, url: str, order: "FoodOrderOut", key: str) -> Email | None:
    """Tells the customer when their order is ready, on its way, or cancelled."""
    messages = {
        "ready": ("Your order is ready!", "Come pick it up whenever you're ready." if order.kind == "pickup"
                  else "It's on its way to your table." if order.kind == "table" else "It's packed and about to head out."),
        "out_for_delivery": ("Your order is on its way!", "Your food has left the kitchen."),
        "cancelled": ("Your order was cancelled", "Sorry, we couldn't make this order. If you were charged, you'll be refunded."),
    }
    if order.status not in messages or (order.status == "ready" and order.kind == "delivery"):
        return None
    heading, line = messages[order.status]
    link = f"{url}/order/{order.id}?key={key}"
    return Email(
        to=[order.email],
        subject=f"{heading} Order #{order.number} – {store}",
        html=_layout(store, heading, f'<p style="margin:0 0 16px;color:#475569">{escape(line)}</p>{_food_lines(order)}', link, "See your order"),
        text=f"{heading} {line} {link}",
        kind=f"food_{order.status}",
        business=store,
    )


# ---------- Real estate leads ----------

def inquiry_received(store: str, url: str, lead: "InquiryOut") -> Email:
    what = "showing request" if lead.kind == "showing" else "question"
    about = f" about {lead.property_title}" if lead.property_title else ""
    body = (
        f'<p style="margin:0 0 16px;color:#475569">Thanks, {escape(lead.name.split(" ")[0])}! We got your {what}{escape(about)} '
        "and an agent will get back to you soon.</p>"
        + (f'<p style="margin:0;color:#64748b;font-size:14px">“{escape(lead.message)}”</p>' if lead.message else "")
    )
    return Email(
        to=[lead.email],
        subject=f"We got your {what} – {store}",
        html=_layout(store, f"We got your {what}", body, f"{url}/listings", "See more homes"),
        text=f"We got your {what}{about}. An agent will be in touch.",
        kind="inquiry_received",
        business=store,
    )


def new_lead_alert(store: str, lead: "InquiryOut", to: list[str]) -> Email:
    what = "Showing request" if lead.kind == "showing" else "New question"
    rows = [("From", f"{lead.name} · {lead.email}" + (f" · {lead.phone}" if lead.phone else ""))]
    if lead.property_title:
        rows.append(("Listing", lead.property_title))
    if lead.preferred_times:
        rows.append(("Preferred times", lead.preferred_times))
    if lead.message:
        rows.append(("Message", lead.message))
    cells = "".join(
        f'<tr><td style="padding:4px 12px 4px 0;color:#64748b;vertical-align:top">{escape(k)}</td><td style="padding:4px 0">{escape(v)}</td></tr>'
        for k, v in rows
    )
    return Email(
        to=to,
        subject=f"{what}: {lead.property_title or 'general'} – {lead.name}",
        html=_layout(store, what, f'<table style="font-size:14px;border-collapse:collapse">{cells}</table>', f"{get_settings().dashboard_url}/dashboard", "Open leads"),
        text=f"{what} from {lead.name} ({lead.email})",
        kind="new_lead",
        business=store,
    )


# ---------- Tickets (tours, events) ----------

def _ticket_when(order: "OrderOut", tz: str) -> str:
    return order.starts_at.astimezone(ZoneInfo(tz)).strftime("%A, %B %-d at %-I:%M %p")


def _ticket_lines(order: "OrderOut") -> str:
    rows = "".join(
        f'<tr><td style="padding:4px 0">{line["quantity"]} × {escape(line["type"])}</td>'
        f'<td style="padding:4px 0;text-align:right">{_money(line["quantity"] * line["unit_price_cents"])}</td></tr>'
        for line in order.lines
    )
    rows += (
        '<tr><td style="padding:8px 0;border-top:1px solid #e5e7eb;font-weight:600">Total</td>'
        f'<td style="padding:8px 0;border-top:1px solid #e5e7eb;text-align:right;font-weight:600">{_money(order.total_cents)}</td></tr>'
    )
    return f'<table style="width:100%;border-collapse:collapse;font-size:14px">{rows}</table>'


def tickets_confirmed(store: str, url: str, order: "OrderOut", key: str, tz: str) -> Email:
    link = f"{url}/ticket/{order.id}?key={key}"
    codes = "".join(
        f'<span style="display:inline-block;margin:4px 6px 4px 0;padding:6px 10px;border:1px solid #cbd5e1;border-radius:6px;font-family:monospace;font-size:15px">{escape(t.code)} <span style="color:#64748b;font-size:12px">{escape(t.type_name)}</span></span>'
        for t in order.tickets
    )
    body = (
        f'<p style="margin:0 0 12px;color:#475569">{escape(order.parent_name)}<br><strong>{escape(_ticket_when(order, tz))}</strong></p>'
        f"{_ticket_lines(order)}"
        f'<p style="margin:16px 0 6px;font-weight:600;font-size:14px">Your ticket codes</p><div>{codes}</div>'
        '<p style="margin:8px 0 0;color:#64748b;font-size:13px">Show these (or the page below) when you arrive.</p>'
    )
    if order.supplier_confirmation:
        body += f'<p style="margin:12px 0 0;color:#475569;font-size:14px">Operator confirmation: <strong>{escape(order.supplier_confirmation)}</strong></p>'
    return Email(
        to=[order.email],
        subject=f"You're booked: {order.parent_name}, {_ticket_when(order, tz)} – {store}",
        html=_layout(store, "You're booked!", body, link, "See your tickets"),
        text=f"You're booked for {order.parent_name}, {_ticket_when(order, tz)}. Codes: {', '.join(t.code for t in order.tickets)}. {link}",
        kind="tickets_confirmed",
        business=store,
    )


def new_tickets_alert(store: str, order: "OrderOut", to: list[str], tz: str) -> Email:
    request = order.status == "requested"
    action = (
        f' <strong>Confirm it with the operator by {escape(order.confirm_by.astimezone(ZoneInfo(tz)).strftime("%a %-I:%M %p"))}</strong> (Tours → Requests).'
        if request and order.confirm_by
        else ""
    )
    body = f'<p style="margin:0 0 12px;color:#475569">{escape(order.name)} ({escape(order.email)}) {"requested" if request else "booked"} {escape(order.parent_name)}, {escape(_ticket_when(order, tz))}.{action}</p>{_ticket_lines(order)}'
    return Email(
        to=to,
        subject=f"{'Booking request' if request else 'New booking'}: {order.parent_name} · {order.quantity} {'ticket' if order.quantity == 1 else 'tickets'}",
        html=_layout(store, "New booking", body, f"{get_settings().dashboard_url}/dashboard", "Open dashboard"),
        text=f"{order.name} booked {order.quantity} for {order.parent_name}",
        kind="new_tickets",
        business=store,
    )


def tickets_cancelled(store: str, url: str, order: "OrderOut", reason: str, to: list[str] | None = None) -> Email:
    body = (
        f'<p style="margin:0 0 12px;color:#475569">Booking #{order.number} for {escape(order.parent_name)} was cancelled ({escape(reason)}).'
        + (" If you paid, you'll be refunded." if to is None and order.total_cents else "")
        + f"</p>{_ticket_lines(order)}"
    )
    return Email(
        to=to or [order.email],
        subject=f"Booking cancelled: {order.parent_name} – {store}",
        html=_layout(store, "Booking cancelled", body, url, f"Visit {store}"),
        text=f"Booking #{order.number} for {order.parent_name} was cancelled ({reason}).",
        kind="tickets_cancelled",
        business=store,
    )


def tickets_requested(store: str, url: str, order: "OrderOut", key: str, tz: str) -> Email:
    link = f"{url}/ticket/{order.id}?key={key}"
    by = order.confirm_by.astimezone(ZoneInfo(tz)).strftime("%A, %B %-d at %-I:%M %p") if order.confirm_by else "soon"
    body = (
        f'<p style="margin:0 0 12px;color:#475569">{escape(order.parent_name)}<br><strong>{escape(_ticket_when(order, tz))}</strong></p>'
        f"{_ticket_lines(order)}"
        f'<p style="margin:16px 0 0;color:#475569;font-size:14px">We\'re confirming your spots with the tour operator and will email you by '
        f"<strong>{escape(by)}</strong>. You're only charged if it's confirmed.</p>"
    )
    return Email(
        to=[order.email],
        subject=f"Request received: {order.parent_name} – {store}",
        html=_layout(store, "Request received", body, link, "See your request"),
        text=f"We got your request for {order.parent_name}, {_ticket_when(order, tz)}. We'll confirm by {by}. {link}",
        kind="tickets_requested",
        business=store,
    )


def tickets_declined(store: str, url: str, order: "OrderOut") -> Email:
    reason = order.decline_reason or "Not available on that date"
    body = (
        f'<p style="margin:0 0 12px;color:#475569">Sorry, we couldn\'t confirm {escape(order.parent_name)} ({escape(reason)}). '
        "You haven't been charged.</p>"
    )
    return Email(
        to=[order.email],
        subject=f"Not available: {order.parent_name} – {store}",
        html=_layout(store, "We couldn't confirm your booking", body, f"{url}/tours", "Choose another date"),
        text=f"Sorry, we couldn't confirm {order.parent_name} ({reason}). You haven't been charged.",
        kind="tickets_declined",
        business=store,
    )


# ---------- Gift cards ----------

def gift_card_email(store: str, url: str, code: str, amount_cents: int, to: str, to_name: str | None, from_name: str | None, message: str | None) -> Email:
    """The gift card itself: the code and how to use it."""
    greeting = f"Hi {escape(to_name)}," if to_name else "Hi,"
    who = f"{escape(from_name)} sent you" if from_name else "Here's"
    note = f'<p style="margin:12px 0;padding:12px 14px;background:#f8fafc;border-radius:8px;color:#334155;font-style:italic">“{escape(message)}”</p>' if message else ""
    body = (
        f'<p style="margin:0 0 12px;color:#475569">{greeting} {who} a <strong>{_money(amount_cents)}</strong> gift card for {escape(store)}.</p>'
        f"{note}"
        '<p style="margin:16px 0 6px;font-weight:600;font-size:14px">Your gift card code</p>'
        f'<p style="margin:0;font-family:monospace;font-size:22px;letter-spacing:2px;font-weight:700">{escape(code)}</p>'
        '<p style="margin:8px 0 0;color:#64748b;font-size:13px">Enter it at checkout on our website, or show it when you visit. It doesn\'t expire.</p>'
    )
    return Email(
        to=[to],
        subject=f"{'A gift for you' if from_name else 'Your gift card'}: {_money(amount_cents)} at {store}",
        html=_layout(store, "You've got a gift card!", body, f"{url}/gift-cards?code={code}", "Check your balance"),
        text=f"{'From ' + from_name + ': ' if from_name else ''}{_money(amount_cents)} gift card for {store}. Code: {code}. {url}",
        kind="gift_card",
        business=store,
    )


def gift_card_receipt(store: str, url: str, amount_cents: int, to: str, recipient: str | None) -> Email:
    """For the buyer, when the card went to someone else."""
    body = f'<p style="margin:0;color:#475569">Thanks! Your <strong>{_money(amount_cents)}</strong> gift card was emailed to <strong>{escape(recipient or "")}</strong>.</p>'
    return Email(
        to=[to], subject=f"Your {_money(amount_cents)} gift card is on its way – {store}",
        html=_layout(store, "Gift card sent", body, f"{url}/gift-cards", "Visit the store"),
        text=f"Your {_money(amount_cents)} gift card was emailed to {recipient}.", kind="gift_card_receipt", business=store,
    )



# ---------- Reviews ----------

def review_request(store: str, url: str, to: str, name: str, link: str, subjects: list[str]) -> Email:
    """Asks a customer to review what they bought (one email per finished purchase)."""
    first = name.split()[0] if name.split() else "there"
    what = subjects[0] if len(subjects) == 1 else f"your {len(subjects)} items"
    body = (
        f'<p style="margin:0 0 12px;color:#475569">Hi {escape(first)}, thanks for choosing {escape(store)}! How was {escape(what)}?</p>'
        '<p style="margin:0;font-size:28px;letter-spacing:4px;color:#f59e0b">★★★★★</p>'
        '<p style="margin:8px 0 0;color:#64748b;font-size:13px">It takes 30 seconds and really helps a small business.</p>'
    )
    return Email(
        to=[to], subject=f"How was it? Rate {what} – {store}", html=_layout(store, "How did we do?", body, link, "Leave a review"),
        text=f"How was {what}? Leave a review: {link}", kind="review_request", business=store,
    )


def new_review_alert(store: str, dashboard: str, reviews: list[tuple[str, int, str]], who: str, to: list[str]) -> Email:
    """Tells the team a review came in: [(what, stars, text)]. Low ratings say so in the subject."""
    lowest = min(r[1] for r in reviews)
    rows = "".join(
        f'<p style="margin:0 0 10px"><strong>{escape(what)}</strong> <span style="color:#f59e0b">{"★" * stars}{"☆" * (5 - stars)}</span>'
        + (f'<br><span style="color:#475569">“{escape(text)}”</span>' if text else "") + "</p>"
        for what, stars, text in reviews
    )
    return Email(
        to=to, subject=f"{'⚠️ ' if lowest <= 2 else ''}New {lowest}-star review from {who} – {store}" if len(reviews) == 1 else f"New reviews from {who} – {store}",
        html=_layout(store, "New review", rows + ('<p style="margin:8px 0 0;color:#64748b;font-size:13px">A quick, kind reply shows future customers you care.</p>' if lowest <= 3 else ""), dashboard, "Reply in the dashboard"),
        text=f"New review from {who}: " + "; ".join(f"{w} {s}/5" for w, s, _ in reviews), kind="new_review", business=store,
    )


# ---------- Quotes & invoices ----------

def document_email(store: str, kind: str, label: str, title: str, total_cents: int, due_cents: int, link: str, to: str, name: str,
                   due_date: str | None = None, reminder: bool = False) -> Email:
    """A quote or invoice sent to the customer (or a friendly reminder for an unpaid invoice)."""
    first = name.split()[0] if name.split() else "there"
    what = title or ("your quote" if kind == "quote" else "your invoice")
    if kind == "quote":
        body = f'<p style="margin:0 0 12px;color:#475569">Hi {escape(first)}, here\'s your quote from {escape(store)} for <strong>{escape(what)}</strong>: <strong>{_money(total_cents)}</strong>.</p>' \
               '<p style="margin:0;color:#64748b;font-size:13px">You can review it, accept it online and ask any questions.</p>'
        heading, button, subject = f"Quote {label}", "View and accept", f"Your quote {label} from {store}"
    else:
        lead = "Just a friendly reminder: " if reminder else ""
        body = f'<p style="margin:0 0 12px;color:#475569">Hi {escape(first)}, {lead}your invoice from {escape(store)} for <strong>{escape(what)}</strong> ' \
               f'has <strong>{_money(due_cents)}</strong> due{f" by {escape(due_date)}" if due_date else ""}.</p>' \
               '<p style="margin:0;color:#64748b;font-size:13px">You can pay securely online by card, Apple Pay or Google Pay.</p>'
        heading, button = f"Invoice {label}", "View and pay"
        subject = f"{'Reminder: ' if reminder else ''}Invoice {label} from {store}, {_money(due_cents)} due"
    return Email(to=[to], subject=subject, html=_layout(store, heading, body, link, button), text=f"{subject}. {link}", kind=f"{kind}_sent", business=store)


def document_team_alert(store: str, dashboard: str, label: str, event: str, detail: str, to: list[str]) -> Email:
    """Tells the team a quote was accepted/declined or a payment came in."""
    body = f'<p style="margin:0;color:#475569">{escape(detail)}</p>'
    return Email(to=to, subject=f"{label} {event} – {store}", html=_layout(store, f"{label} {event}", body, dashboard, "Open in the dashboard"),
                 text=f"{label} {event}: {detail}", kind="document_alert", business=store)


# ---------- Waivers ----------

def waiver_request(store: str, to: str, name: str, label: str, link: str, needed: int) -> Email:
    """Asks the customer (and their group) to sign the forms before they arrive."""
    first = name.split()[0] if name.split() else "there"
    group = f"Everyone in your group ({needed} people) needs to sign. Share this link with them; each person signs once." if needed > 1 else ""
    body = (
        f'<p style="margin:0 0 12px;color:#475569">Hi {escape(first)}, before <strong>{escape(label)}</strong>, please sign the form {escape(store)} needs. It takes about a minute.</p>'
        + (f'<p style="margin:0;color:#64748b;font-size:13px">{escape(group)}</p>' if group else "")
    )
    return Email(to=[to], subject=f"Please sign before you arrive – {store}", html=_layout(store, "One quick step", body, link, "Sign now"),
                 text=f"Please sign before {label}: {link}", kind="waiver_request", business=store)


# ---------- Rentals ----------

def rental_confirmed(store: str, to: str, name: str, item: str, when: str, link: str, deposit_cents: int, location: str | None) -> Email:
    first = name.split()[0] if name.split() else "there"
    body = (
        f'<p style="margin:0 0 12px;color:#475569">Hi {escape(first)}, your rental is booked: <strong>{escape(item)}</strong><br>{escape(when)}</p>'
        + (f'<p style="margin:0 0 8px;color:#475569">Pick up at: {escape(location)}</p>' if location else "")
        + (f'<p style="margin:0;color:#64748b;font-size:13px">Your card is kept on file for a {_money(deposit_cents)} damage deposit. It\'s only charged if something comes back damaged.</p>' if deposit_cents else "")
    )
    return Email(to=[to], subject=f"Rental confirmed: {item} – {store}", html=_layout(store, "You're all set!", body, link, "See your rental"),
                 text=f"Rental confirmed: {item}, {when}. {link}", kind="rental_confirmed", business=store)


# ---------- Reminders ----------

def reminder_email(store: str, to: str, name: str, what: str, at: str, where: str | None, link: str | None, waiver: str | None) -> Email:
    """A friendly 'see you soon' before an appointment, reservation, tour, event or rental pickup."""
    first = name.split()[0] if name.split() else "there"
    body = (
        f'<p style="margin:0 0 12px;color:#475569">Hi {escape(first)}, just a reminder: <strong>{escape(what)}</strong> is <strong>{escape(at)}</strong>.</p>'
        + (f'<p style="margin:0 0 12px;color:#475569">Where: {escape(where)}</p>' if where else "")
        + (f'<p style="margin:0 0 12px;padding:10px 12px;background:#fffbeb;border-radius:8px;color:#92400e">Please sign your waiver before you arrive: <a href="{escape(waiver)}">sign now</a>.</p>' if waiver else "")
        + '<p style="margin:0;color:#64748b;font-size:13px">See you soon! If your plans changed, please let us know.</p>'
    )
    return Email(to=[to], subject=f"Reminder: {what}, {at} – {store}", html=_layout(store, "See you soon!", body, waiver or link or "", "Sign your waiver" if waiver else "See details"),
                 text=f"Reminder: {what}, {at}." + (f" Where: {where}." if where else ""), kind="reminder", business=store)


def pos_receipt(store: str, to: str, number: int, total_cents: int, tip_cents: int, lines: list[tuple[str, int, int]], tax_cents: int = 0, tax_label: str = "Sales tax") -> Email:
    """A receipt for an in-person sale (when the customer asked for one)."""
    rows = "".join(f'<tr><td style="padding:4px 0">{escape(n)}{f" × {q}" if q > 1 else ""}</td><td style="text-align:right">{_money(p * q)}</td></tr>' for n, q, p in lines)
    if tax_cents:
        rows += f'<tr><td style="padding:4px 0">{escape(tax_label)}</td><td style="text-align:right">{_money(tax_cents)}</td></tr>'
    body = (f'<table style="width:100%;font-size:14px;color:#334155">{rows}'
            f'<tr><td style="padding-top:8px;border-top:1px solid #e2e8f0;font-weight:700">Total</td><td style="padding-top:8px;border-top:1px solid #e2e8f0;text-align:right;font-weight:700">{_money(total_cents)}</td></tr></table>')
    return Email(to=[to], subject=f"Your receipt from {store} (order #{number})", html=_layout(store, "Thanks for visiting!", body, "", ""),
                 text=f"Receipt #{number}: {_money(total_cents)}", kind="pos_receipt", business=store)


def refund_email(store: str, to: str, number: int, amount_cents: int, to_card: int, to_gift: int, by_hand: int, card: str | None) -> Email:
    """Tells the customer about a refund and where the money went."""
    where = []
    if to_card:
        where.append(f"{_money(to_card)} back to your {escape(card) if card else 'card'} (it can take 5–10 business days to show up)")
    if to_gift:
        where.append(f"{_money(to_gift)} back on your gift card")
    if by_hand:
        where.append(f"{_money(by_hand)} given back in person")
    body = f'<p style="margin:0 0 12px;color:#475569">We\'ve refunded <strong>{_money(amount_cents)}</strong> for order #{number}:</p>' + "".join(
        f'<p style="margin:0 0 6px;color:#475569">• {w}</p>' for w in where)
    return Email(to=[to], subject=f"Refund of {_money(amount_cents)} for order #{number} – {store}", html=_layout(store, "Your refund", body, "", ""),
                 text=f"We've refunded {_money(amount_cents)} for order #{number}.", kind="refund", business=store)


def dispute_alert(store: str, to: list[str], amount_cents: int, reason: str, due: "datetime | None") -> Email:
    """A customer disputed a charge with their bank: the business must respond in Stripe in time."""
    deadline = f" by <strong>{due:%B %-d, %Y}</strong>" if due else " soon"
    body = (f'<p style="margin:0 0 12px;color:#475569">A customer disputed a <strong>{_money(amount_cents)}</strong> charge with their bank '
            f'(reason: {escape(reason.replace("_", " "))}). The money is held until it\'s resolved.</p>'
            f'<p style="margin:0;color:#475569">Respond with evidence (receipt, proof of delivery or attendance, messages){deadline} in your Stripe dashboard, '
            'or the bank will side with the customer.</p>')
    return Email(to=to, subject=f"⚠️ Action needed: a {_money(amount_cents)} payment was disputed – {store}",
                 html=_layout(store, "A payment was disputed", body, "https://dashboard.stripe.com/disputes", "Respond in Stripe"),
                 text=f"A {_money(amount_cents)} charge was disputed ({reason}). Respond in Stripe{f' by {due:%B %-d}' if due else ''}.", kind="dispute", business=store)


def pack_email(store: str, url: str, pack_name: str, credits: int, expires_at: datetime | None, to: str, to_name: str, tz: str) -> Email:
    """A class pack was added to the customer's account."""
    until = f" Use them by <strong>{expires_at.astimezone(ZoneInfo(tz)).strftime('%B %-d, %Y')}</strong>." if expires_at else " They don't expire."
    body = (
        f'<p style="margin:0 0 12px;color:#475569">Hi {escape(to_name)}, your <strong>{escape(pack_name)}</strong> is ready: '
        f"<strong>{credits} {'credit' if credits == 1 else 'credits'}</strong> on your account.{until}</p>"
        '<p style="margin:0;color:#64748b;font-size:14px">When you book, sign in and choose <em>Use my class pack</em>. '
        "One credit per person. If you cancel in time, the credit comes back.</p>"
    )
    return Email(
        to=[to], subject=f"Your {pack_name} at {store}",
        html=_layout(store, "Your class pack is ready", body, f"{url}/account", "See my credits"),
        text=f"Your {pack_name} at {store}: {credits} credits. Book at {url}", kind="pack", business=store,
    )


def pack_sold_alert(store: str, pack_name: str, name: str, email: str, price_cents: int, to: list[str]) -> Email:
    body = f'<p style="margin:0;color:#475569">{escape(name)} ({escape(email)}) bought <strong>{escape(pack_name)}</strong> for {_money(price_cents)}.</p>'
    return Email(
        to=to, subject=f"Class pack sold: {pack_name}", html=_layout(store, "Class pack sold", body, f"{get_settings().dashboard_url}/dashboard", "Open dashboard"),
        text=f"{name} bought {pack_name} for {_money(price_cents)}", kind="pack_sold", business=store,
    )


def _at(when: datetime, tz: str) -> str:
    return when.astimezone(ZoneInfo(tz)).strftime("%a %b %-d, %-I:%M %p")


def waitlist_joined(store: str, url: str, label: str, starts_at: datetime, party: int, place: int, to: str, name: str, tz: str) -> Email:
    who = "you" if party == 1 else f"your group of {party}"
    body = (
        f'<p style="margin:0 0 12px;color:#475569">Hi {escape(name)}, {who} {"is" if party > 1 else "are"} on the waitlist for '
        f"<strong>{escape(label)}</strong>, {_at(starts_at, tz)}. You're <strong>#{place}</strong> in line.</p>"
        '<p style="margin:0;color:#64748b;font-size:14px">If a spot opens, we\'ll email you and hold it for you for a few hours. '
        "First come, first served, so keep an eye on your inbox.</p>"
    )
    return Email(to=[to], subject=f"You're on the waitlist: {label}", html=_layout(store, "You're on the waitlist", body, url, "See your spot or leave"),
                 text=f"You're #{place} on the waitlist for {label}, {_at(starts_at, tz)}. {url}", kind="waitlist_joined", business=store)


def waitlist_offer(store: str, url: str, label: str, starts_at: datetime, party: int, expires: datetime, to: str, name: str, tz: str) -> Email:
    spots = "A spot" if party == 1 else f"{party} spots"
    body = (
        f'<p style="margin:0 0 12px;color:#475569">Hi {escape(name)}, good news! {spots} opened up for <strong>{escape(label)}</strong>, '
        f"{_at(starts_at, tz)}.</p>"
        f'<p style="margin:0;color:#475569">We\'re holding {"it" if party == 1 else "them"} for you until <strong>{_at(expires, tz)}</strong>. '
        "After that it goes to the next person in line.</p>"
    )
    return Email(to=[to], subject=f"A spot opened: {label}", html=_layout(store, "A spot opened up!", body, url, "Claim my spot"),
                 text=f"A spot opened for {label}, {_at(starts_at, tz)}. Claim it by {_at(expires, tz)}: {url}", kind="waitlist_offer", business=store)


def class_cancelled(store: str, url: str, b: "BookingOut", reason: str | None, credits: int) -> Email:
    """The business cancelled a class session someone was booked on."""
    why = f" ({escape(reason)})" if reason else ""
    back = f" Your {credits} class pack {'credit is' if credits == 1 else 'credits are'} back on your account." if credits else ""
    body = (f'<p style="margin:0 0 16px;color:#475569">We\'re sorry: this class won\'t be happening{why}.{back} '
            "We'd love to see you at another one.</p>" + _booking_details(b))
    return Email(
        to=[b.email], subject=f"Class cancelled: {b.service_name}, {_when(b)} – {store}",
        html=_layout(store, "Class cancelled", body, f"{url}/schedule", "See the schedule"),
        text=f"{b.service_name}, {_when(b)} is cancelled{' (' + reason + ')' if reason else ''}.{back} {url}/schedule",
        kind="class_cancelled", business=store,
    )


# ---------- Newsletters ----------

_URL = re.compile(r"(https?://[^\s<]+)")


def _paragraphs(text: str) -> str:
    """Plain text the owner wrote: blank lines make paragraphs, links become clickable."""
    out = []
    for para in [p.strip() for p in text.replace("\r\n", "\n").split("\n\n") if p.strip()]:
        html = escape(para).replace("\n", "<br>")
        html = _URL.sub(lambda m: f'<a href="{m.group(1)}" style="color:#4f46e5">{m.group(1)}</a>', html)
        out.append(f'<p style="margin:0 0 14px;color:#334155;line-height:1.6">{html}</p>')
    return "".join(out)


def _unsubscribe_footer(store: str, link: str) -> str:
    return (f'<p style="margin:20px 0 0;color:#94a3b8;font-size:12px">You get these because you signed up for emails from {escape(store)}. '
            f'<a href="{escape(link)}" style="color:#64748b">Unsubscribe</a></p>')


def newsletter(store: str, to: str, subject: str, body: str, button_label: str | None, button_url: str | None, unsubscribe_url: str) -> Email:
    html = _layout(store, subject, _paragraphs(body), button_url or "", button_label or "")
    html = html.replace("</div></body></html>", f"{_unsubscribe_footer(store, unsubscribe_url)}</div></body></html>")
    return Email(to=[to], subject=f"{subject} – {store}", html=html,
                 text=f"{subject}\n\n{body}\n\n{button_url or ''}\n\nUnsubscribe: {unsubscribe_url}", kind="newsletter", business=store)


def subscribed(store: str, url: str, to: str, unsubscribe_url: str) -> Email:
    body = (f'<p style="margin:0 0 14px;color:#475569">Thanks for signing up! We\'ll send you news and offers from {escape(store)} now and then. '
            "You can unsubscribe anytime with the link at the bottom of any email.</p>")
    html = _layout(store, "You're on the list", body, url, f"Visit {store}")
    html = html.replace("</div></body></html>", f"{_unsubscribe_footer(store, unsubscribe_url)}</div></body></html>")
    return Email(to=[to], subject=f"You're on the list – {store}", html=html,
                 text=f"Thanks for signing up for emails from {store}.\n\nUnsubscribe: {unsubscribe_url}", kind="subscribed", business=store)


def booking_moved_alert(store: str, b: "BookingOut", was: str, to: list[str]) -> Email:
    """To the team: a customer moved their booking."""
    body = f'<p style="margin:0 0 16px;color:#475569">{escape(b.name)} moved their booking from {escape(was)}.</p>{_booking_details(b)}'
    return Email(to=to, subject=f"Moved: {b.service_name}, now {_when(b)} – {b.name}", html=_layout(store, "A booking moved", body, "", ""),
                 text=f"{b.name} moved {b.service_name} from {was} to {_when(b)}.", kind="booking_moved_alert", business=store)


def visit_receipt(store: str, url: str, b: "BookingOut") -> Email:
    """To the customer after checking out at the visit."""
    how = {"cash": "Cash", "card": "Card", "other": "Paid"}.get(b.visit_method or "", "Paid")
    rows = [("Service", f"{b.service_name}, {_when(b)}")]
    if b.paid_cents - b.refunded_cents > 0:
        rows.append(("Paid online", _money(b.paid_cents - b.refunded_cents)))
    rows.append((f"{how} today", _money(b.visit_paid_cents)))
    if b.tip_cents:
        rows.append(("Tip", _money(b.tip_cents)))
    total = b.paid_cents - b.refunded_cents + b.visit_paid_cents + b.tip_cents
    rows.append(("Total", _money(total)))
    cells = "".join(f'<tr><td style="padding:4px 12px 4px 0;color:#64748b">{escape(k)}</td><td style="padding:4px 0;font-weight:600">{escape(v)}</td></tr>' for k, v in rows)
    body = f'<p style="margin:0 0 16px;color:#475569">Thanks for coming in, {escape(b.name.split(" ")[0])}!</p><table style="font-size:14px;border-collapse:collapse">{cells}</table>'
    return Email(to=[b.email], subject=f"Your receipt – {store}", html=_layout(store, "Your receipt", body, f"{url}/book", "Book again"),
                 text=f"Receipt from {store}: {b.service_name}, total {_money(total)}", kind="visit_receipt", business=store)


def loyalty_reward(store: str, url: str, to: str, name: str, code: str, cents: int) -> Email:
    """To the customer: their loyalty card is full, here's their reward (store credit)."""
    first = (name or "").split(" ")[0]
    body = (f'<p style="margin:0 0 16px;color:#475569">{escape(f"Thanks for coming back, {first}!" if first else "Thanks for coming back!")} '
            f'Here&apos;s {_money(cents)} to spend at {escape(store)}, online or in person.</p>'
            f'<p style="margin:0 0 6px;font-size:13px;color:#64748b">Your reward code</p>'
            f'<p style="margin:0 0 16px;font-family:monospace;font-size:22px;font-weight:700;letter-spacing:2px">{escape(code)}</p>'
            '<p style="margin:0;color:#475569;font-size:14px">Enter it as a gift card at checkout, or show it at the counter.</p>')
    return Email(to=[to], subject=f"You earned a reward: {_money(cents)} – {store}", html=_layout(store, "You earned a reward 🎉", body, url, f"Visit {store}"),
                 text=f"You earned {_money(cents)} at {store}. Your code: {code}\n{url}", kind="loyalty_reward", business=store)


def cart_reminder(store: str, url: str, to: str, name: str, items: list[dict], total_cents: int, restore_url: str, stop_url: str) -> Email:
    """To a shopper who left items in their cart: one reminder, with a link that puts the cart back."""
    first = (name or "").split(" ")[0]
    rows = "".join(
        f'<tr><td style="padding:6px 0">{escape(str(i.get("name", "")))}{escape(f" ({i["variant_label"]})") if i.get("variant_label") else ""} × {int(i.get("quantity", 1))}</td>'
        f'<td style="padding:6px 0;text-align:right">{_money(int(i.get("line_total_cents", 0)))}</td></tr>' for i in items[:10])
    body = (f'<p style="margin:0 0 16px;color:#475569">{escape(f"Hi {first}! " if first else "")}You left a few things in your cart. '
            'They&apos;re saved for you, but we can&apos;t hold them forever.</p>'
            f'<table style="width:100%;border-collapse:collapse;font-size:14px">{rows}'
            f'<tr><td style="padding:10px 0;border-top:1px solid #e5e7eb;font-weight:600">Total</td>'
            f'<td style="padding:10px 0;border-top:1px solid #e5e7eb;text-align:right;font-weight:600">{_money(total_cents)}</td></tr></table>')
    html = _layout(store, "Still thinking it over?", body, restore_url, "Finish your order")
    html = html.replace("</div></body></html>", f'<p style="margin:16px 0 0;color:#94a3b8;font-size:12px">You got this because you started checking out at {escape(store)}. '
                                                  f'<a href="{escape(stop_url)}" style="color:#64748b">Stop cart reminders</a></p></div></body></html>')
    return Email(to=[to], subject=f"You left something in your cart – {store}", html=html,
                 text=f"You left items in your cart at {store}. Finish your order: {restore_url}\nStop cart reminders: {stop_url}", kind="cart_reminder", business=store)


def back_in_stock(store: str, to: str, name: str, image: str | None, link: str) -> Email:
    """To a shopper who asked: the sold-out item is available again."""
    img = f'<img src="{escape(image)}" alt="" width="200" style="display:block;max-width:200px;border-radius:12px;margin:0 0 16px">' if image and image.startswith("http") else ""
    body = (f'{img}<p style="margin:0 0 16px;color:#475569"><strong>{escape(name)}</strong> is back in stock. '
            'You asked us to let you know. It may sell out again, so don&apos;t wait too long.</p>')
    return Email(to=[to], subject=f"It's back: {name} – {store}", html=_layout(store, "It's back in stock", body, link, "Shop it now"),
                 text=f"{name} is back in stock at {store}: {link}", kind="back_in_stock", business=store)


def business_suspended(store: str, to: list[str], reason: str) -> Email:
    """KIKI paused a business: its store is offline until it's sorted out."""
    body = (f'<p style="margin:0 0 12px;color:#475569">Your KIKI store <strong>{escape(store)}</strong> has been paused, so customers can\'t '
            'see it or buy right now. Your dashboard and data are safe.</p>'
            f'<p style="margin:0 0 12px;color:#475569"><strong>Why:</strong> {escape(reason)}</p>'
            '<p style="margin:0;color:#475569">Reply to this email and we\'ll help you get back online.</p>')
    return Email(to=to, subject=f"Your store {store} is paused",
                 html=_layout("KIKI", "Your store is paused", body, get_settings().dashboard_url, "Open your dashboard"),
                 text=f"Your KIKI store {store} has been paused. Why: {reason}. Reply to this email and we'll help.", kind="business_suspended", business=store)


def business_restored(store: str, to: list[str]) -> Email:
    body = f'<p style="margin:0;color:#475569">Good news: <strong>{escape(store)}</strong> is back online and customers can buy again.</p>'
    return Email(to=to, subject=f"{store} is back online",
                 html=_layout("KIKI", "Your store is back online", body, get_settings().dashboard_url, "Open your dashboard"),
                 text=f"{store} is back online.", kind="business_restored", business=store)


def kiki_message(store: str, to: list[str], subject: str, text: str) -> Email:
    """A personal message from the KIKI team to a business's owners."""
    body = _paragraphs(text)
    return Email(to=to, subject=subject, html=_layout("KIKI", subject, body, get_settings().dashboard_url, "Open your dashboard"),
                 text=f"{text}\n\n{get_settings().dashboard_url}", kind="kiki_message", business=store)


def kiki_announcement(to: str, subject: str, text: str, unsubscribe_url: str | None) -> Email:
    """KIKI to business owners. News has an unsubscribe link; service notices don't need one."""
    html = _layout("KIKI", subject, _paragraphs(text), get_settings().dashboard_url, "Open your dashboard")
    plain = f"{text}\n\n{get_settings().dashboard_url}"
    if unsubscribe_url:
        footer = (f'<p style="margin:20px 0 0;color:#94a3b8;font-size:12px">You get KIKI news because you run a business on KIKI. '
                  f'<a href="{escape(unsubscribe_url)}" style="color:#64748b">Unsubscribe from news</a> (notices about your account still arrive).</p>')
        html = html.replace("</div></body></html>", f"{footer}</div></body></html>")
        plain += f"\n\nUnsubscribe from KIKI news: {unsubscribe_url}"
    return Email(to=[to], subject=subject, html=html, text=plain, kind="kiki_news" if unsubscribe_url else "kiki_notice", business="KIKI")


def guest_list_confirmation(store: str, url: str, my_url: str, to: str, name: str, event: str, starts_at: datetime, tz: str,
                            list_name: str, perk: str | None, plus: int) -> Email:
    """You're on the guest list (from the store or a promoter's link)."""
    party = "you" if plus == 0 else f"you + {plus}"
    body = (f'<p style="margin:0 0 12px;color:#475569">Hi {escape(name)}, {party} {"are" if plus else "are"} on the '
            f'<strong>{escape(list_name)}</strong> for <strong>{escape(event)}</strong>, {_at(starts_at, tz)}.</p>'
            + (f'<p style="margin:0 0 12px;color:#475569">🎟️ {escape(perk)}</p>' if perk else "")
            + '<p style="margin:0;color:#64748b;font-size:14px">Give your name at the door. Bring ID; the door team decides entry. '
              "Can't make it? Use the button below to come off the list.</p>")
    return Email(to=[to], subject=f"You're on the list: {event}", html=_layout(store, "You're on the list", body, my_url, "See or cancel your spot"),
                 text=f"You're on the {list_name} for {event}, {_at(starts_at, tz)}. {perk or ''}\n{my_url}", kind="guest_list", business=store)


def venue_request_received(store: str, url: str, to: str, name: str, occasion: str, day: date, guests: int) -> Email:
    """To the person asking to hire the venue."""
    body = (f'<p style="margin:0 0 12px;color:#475569">Hi {escape(name)}, thanks for asking about your {escape(occasion.lower())} on '
            f'<strong>{day:%A, %B %-d}</strong> for {guests} guests.</p>'
            '<p style="margin:0;color:#475569">We\'ll check the date and get back to you with a quote, usually within a day or two.</p>')
    return Email(to=[to], subject=f"We got your request – {store}", html=_layout(store, "We got your request", body, url, f"Visit {store}"),
                 text=f"Thanks for asking about your {occasion.lower()} on {day:%A, %B %-d} for {guests} guests. We'll reply with a quote soon.",
                 kind="venue_request", business=store)


def venue_request_alert(store: str, to: list[str], number: int, name: str, occasion: str, day: date, guests: int) -> Email:
    """To the team: a new private event request."""
    body = f'<p style="margin:0;color:#475569"><strong>{escape(name)}</strong> asked about a {escape(occasion.lower())} on {day:%A, %B %-d} for {guests} guests.</p>'
    link = get_settings().dashboard_url
    return Email(to=to, subject=f"New private event request #{number}: {day:%b %-d}, {guests} guests", html=_layout(store, "New private event request", body, link, "Open the request"),
                 text=f"{name} asked about a {occasion.lower()} on {day:%A, %B %-d} for {guests} guests.", kind="venue_request_alert", business=store)


def job_update(store: str, to: str, name: str, what: str, step: str, note: str | None, link: str | None) -> Email:
    """A tracked job moved to a new step (e.g. a car is ready for pickup)."""
    body = (f'<p style="margin:0 0 12px;color:#475569">Hi {escape(name)}, {escape(what[0].lower() + what[1:])} is now: <strong>{escape(step)}</strong>.</p>'
            + (_paragraphs(note) if note else ""))
    return Email(to=[to], subject=f"{what}: {step} – {store}", html=_layout(store, step, body, link or "", "Track it"),
                 text=f"{what} is now: {step}. {note or ''}\n{link or ''}", kind="job_update", business=store)


def progress_note(store: str, to: str, name: str, student: str, topic: str, body: str, homework: str, link: str) -> Email:
    """A teacher's note after a lesson."""
    html = (f'<p style="margin:0 0 12px;color:#475569">Hi {escape(name)}, here are today\'s notes for <strong>{escape(student)}</strong>.</p>'
            + (f'<p style="margin:0 0 6px;color:#0f172a"><strong>What we covered:</strong> {escape(topic)}</p>' if topic else "")
            + (_paragraphs(body) if body else "")
            + (f'<p style="margin:12px 0 6px;color:#0f172a"><strong>To practise:</strong></p>{_paragraphs(homework)}' if homework else ""))
    text = "\n\n".join(x for x in [f"Notes for {student}", f"What we covered: {topic}" if topic else "", body, f"To practise: {homework}" if homework else "", link] if x)
    return Email(to=[to], subject=f"Lesson notes for {student} – {store}", html=_layout(store, f"Notes for {student}", html, link, "See all notes"),
                 text=text, kind="progress_note", business=store)


def gallery_ready(store: str, to: str, name: str, title: str, count: int, max_picks: int | None, message: str, expires: date | None, link: str) -> Email:
    """A client's photos are ready to view."""
    pick = f" Heart your favourites, up to {max_picks}, and send them back so we can finish editing." if max_picks else " Heart your favourites and send them back to us."
    body = (f'<p style="margin:0 0 12px;color:#475569">Hi {escape(name)}, your {count} photos from <strong>{escape(title)}</strong> are ready.{escape(pick)}</p>'
            + (_paragraphs(message) if message else "")
            + (f'<p style="margin:12px 0 0;color:#64748b;font-size:13px">Available until {expires:%B %-d, %Y}.</p>' if expires else ""))
    return Email(to=[to], subject=f"Your photos are ready: {title}", html=_layout(store, "Your photos are ready", body, link, "View your gallery"),
                 text=f"Your {count} photos from {title} are ready.{pick}\n{message}\n{link}", kind="gallery_ready", business=store)


def gallery_picks(store: str, to: list[str], name: str, title: str, count: int) -> Email:
    """To the team: a client sent their favourites."""
    body = f'<p style="margin:0;color:#475569"><strong>{escape(name)}</strong> chose {count} favourite{"s" if count != 1 else ""} from <strong>{escape(title)}</strong>.</p>'
    return Email(to=to, subject=f"{name} chose their favourites ({count})", html=_layout(store, "Favourites are in", body, get_settings().dashboard_url, "See their picks"),
                 text=f"{name} chose {count} favourites from {title}.", kind="gallery_picks", business=store)


def design_request_received(store: str, to: str, name: str, number: int) -> Email:
    """To the customer: we have their design idea."""
    body = (f'<p style="margin:0 0 12px;color:#475569">Hi {escape(name)}, thanks for sending us your idea (request #{number}).</p>'
            '<p style="margin:0;color:#475569">An artist will look it over and get back to you, usually within a few days.</p>')
    return Email(to=[to], subject=f"We got your design request – {store}", html=_layout(store, "We got your idea", body, "", ""),
                 text=f"Thanks for sending us your idea (request #{number}). An artist will get back to you within a few days.", kind="design_request_received", business=store)


def design_request_alert(store: str, to: list[str], number: int, name: str, placement: str, size: str, photos: int) -> Email:
    """To the team: a new design request."""
    what = ", ".join(x for x in [placement, size] if x) or "a custom piece"
    body = (f'<p style="margin:0;color:#475569"><strong>{escape(name)}</strong> sent a design request: {escape(what)}'
            f'{f", with {photos} reference photo" + ("s" if photos != 1 else "") if photos else ""}.</p>')
    return Email(to=to, subject=f"New design request #{number} from {name}", html=_layout(store, "New design request", body, get_settings().dashboard_url, "Open the request"),
                 text=f"{name} sent a design request: {what}.", kind="design_request_alert", business=store)


def design_request_reply(store: str, to: str, name: str, number: int, kind: str, message: str, link: str) -> Email:
    """To the customer: come in for a consultation, or a polite no."""
    if kind == "consult":
        lead = "we'd love to talk through your idea. Book a free consultation with one of our artists at a time that suits you."
        subject, heading, button = f"Let's talk about your design – {store}", "Book your consultation", "Book a consultation"
    else:
        lead = "thank you for thinking of us. Unfortunately we can't take on this design."
        subject, heading, button = f"About your design request – {store}", "About your design request", ""
    body = f'<p style="margin:0 0 12px;color:#475569">Hi {escape(name)}, {lead}</p>' + (_paragraphs(message) if message else "")
    return Email(to=[to], subject=subject, html=_layout(store, heading, body, link, button),
                 text=f"Hi {name}, {lead}\n\n{message}\n{link}".strip(), kind=f"design_request_{kind}", business=store)


def app_live(store: str, to: list[str], where: str, link: str) -> Email:
    """To the business: its app is live in Google Play or the App Store."""
    body = f'<p style="margin:0;color:#475569">Great news: the <strong>{escape(store)}</strong> app is now live on {escape(where)}. Share the link with your customers!</p>'
    return Email(to=to, subject=f"Your app is live on {where}", html=_layout(store, f"You're on {where}", body, link, "See your app" if link else ""),
                 text=f"The {store} app is now live on {where}. {link}", kind="app_live", business=store)


def site_message_alert(store: str, to: list[str], who: str, email: str, summary: str, form: str) -> Email:
    """To the team: someone sent a message from the site's contact form."""
    body = (f'<p style="margin:0 0 12px;color:#475569"><strong>{escape(who)}</strong> ({escape(email)}) sent a message{f" from “{escape(form)}”" if form else ""}:</p>'
            + _paragraphs(summary[:2000]) + '<p style="margin:12px 0 0;color:#64748b;font-size:13px">Reply to them by email, or open it in Customers → Messages.</p>')
    return Email(to=to, subject=f"New message from {who}", html=_layout(store, "New message from your site", body, get_settings().dashboard_url, "Open your messages"),
                 text=f"{who} ({email}) sent a message:\n\n{summary[:2000]}", kind="site_message_alert", business=store, reply_to=email)


def site_message_received(store: str, to: str, name: str) -> Email:
    """To the sender: we got your message."""
    body = f'<p style="margin:0;color:#475569">Hi{(" " + escape(name)) if name else ""}, thanks for your message. {escape(store)} will get back to you soon.</p>'
    return Email(to=[to], subject=f"We got your message – {store}", html=_layout(store, "Thanks for getting in touch", body, "", ""),
                 text=f"Thanks for your message. {store} will get back to you soon.", kind="site_message_received", business=store)


def class_off(store: str, to: str, name: str, course: str, when: str) -> Email:
    """One class of a term course is cancelled (the enrolment stays)."""
    body = (f'<p style="margin:0 0 12px;color:#475569">Hi {escape(name)}, the <strong>{escape(course)}</strong> class on {escape(when)} is cancelled.</p>'
            '<p style="margin:0;color:#475569">Your place in the course stays; we\'ll be in touch if it\'s made up another day.</p>')
    return Email(to=[to], subject=f"Class cancelled: {course}, {when}", html=_layout(store, "This class is cancelled", body, "", ""),
                 text=f"The {course} class on {when} is cancelled. Your place in the course stays.", kind="class_off", business=store)
