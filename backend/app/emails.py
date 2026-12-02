"""Emails to customers and store teams.

Each email is built during the request (so it uses the data as it was then) and handed to
`deliver()`, which runs after the response is sent. Locally, delivery saves the email in the
outbox folder for the /dev/outbox page. A failed email never undoes an order.
"""

import json
import logging
import uuid
from dataclasses import asdict, dataclass
from datetime import UTC, datetime
from html import escape
from pathlib import Path

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.config import get_settings
from app.models import Business, Domain, Membership, User
from app.schemas import OrderOut

log = logging.getLogger(__name__)


@dataclass
class Email:
    to: list[str]
    subject: str
    html: str
    text: str
    kind: str
    business: str


def deliver(email: Email) -> None:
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


def store_url(session: Session, business: Business) -> str:
    host = session.scalar(select(Domain.hostname).where(Domain.business_id == business.id, Domain.is_primary))
    return get_settings().storefront_url.format(host=host or "")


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
    return f"""<!doctype html><html><body style="margin:0;background:#f8fafc;font-family:system-ui,sans-serif;color:#0f172a">
<div style="max-width:520px;margin:0 auto;padding:32px 20px">
<p style="font-weight:700;font-size:18px;margin:0 0 24px">{escape(store)}</p>
<div style="background:#fff;border:1px solid #e2e8f0;border-radius:12px;padding:28px">
<h1 style="font-size:22px;margin:0 0 12px">{escape(heading)}</h1>
{body_html}
<p style="margin:24px 0 0"><a href="{escape(link)}" style="display:inline-block;background:#0f172a;color:#fff;text-decoration:none;padding:10px 18px;border-radius:8px;font-weight:600;font-size:14px">{escape(link_label)}</a></p>
</div>
<p style="color:#94a3b8;font-size:12px;margin-top:20px">Sent by {escape(store)} · Powered by KIKI</p>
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
        "and will let you know when it ships.</p>"
        f'{table}<p style="margin:20px 0 4px;font-weight:600;font-size:14px">Shipping to</p>'
        f'<p style="margin:0;color:#475569;font-size:14px">{_address(order)}</p>'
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
    if order.status == "fulfilled":
        heading, line = f"Order #{order.number} is on its way", "Good news: your order has shipped."
        tracking = _tracking_html(order)
    elif order.status == "delivered":
        heading, line = f"Order #{order.number} was delivered", "Your order has been delivered. We hope you love it!"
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
