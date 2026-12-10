"""Design packages KIKI's designers deliver (Quick-start $300, custom $2,000).

paid -> (owner sends the brief) -> in_progress -> review (preview shared) -> delivered
                                         ^------ owner asks for changes ------'
The business's own `design_status` (shown on its Billing page) follows along."""

from datetime import UTC, date, datetime, timedelta
from html import escape

from sqlalchemy import select
from sqlalchemy.orm import Session

from app import admins, billing, emails
from app.config import get_settings
from app.models import Business, DesignOrder

DAYS = {"quick": 7, "custom": 21}  # how long the work takes once the brief is in
NAMES = {"quick": "Quick-start design", "custom": "Custom design"}
BUSINESS_STATUS = {"paid": "paid", "in_progress": "in_progress", "review": "in_progress", "delivered": "delivered", "cancelled": "none"}

BRIEF_FIELDS = {  # what the owner tells the designers (the order shown on the form)
    "about": "What the business does and what makes it different",
    "customers": "Who the customers are",
    "style": "The look and feel you want (e.g. warm and earthy, bold and modern)",
    "colors": "Colors to use or avoid (and brand colors if you have them)",
    "likes": "Websites you like, and what you like about them",
    "pages": "Pages or sections you need",
    "notes": "Anything else (deadlines, things to avoid)",
}


def ensure_order(session: Session, business: Business) -> DesignOrder | None:
    """Called after a checkout: a paid design package gets its order (once)."""
    if business.design_status == "none" or business.design_choice not in DAYS:
        return None
    existing = session.scalar(select(DesignOrder).where(DesignOrder.business_id == business.id, DesignOrder.status != "cancelled"))
    if existing is not None:
        return existing
    order = DesignOrder(business_id=business.id, business_name=business.name, kind=business.design_choice, status="paid",
                        paid_cents=billing.design_cost(business.plan, business.design_choice, business))
    session.add(order)
    session.flush()
    emails.deliver(team_alert(session, order, f"New {NAMES[order.kind].lower()} order", f"{order.business_name} bought a {NAMES[order.kind].lower()}. "
                              "Waiting for their brief."))
    return order


def set_status(session: Session, order: DesignOrder, business: Business, status: str) -> None:
    order.status, order.updated_at = status, datetime.now(UTC)
    if status == "delivered":
        order.delivered_at = datetime.now(UTC)
    business.design_status = BUSINESS_STATUS[status]
    if status == "in_progress" and order.due_on is None:
        order.due_on = date.today() + timedelta(days=DAYS[order.kind])


def brief_ready(order: DesignOrder) -> bool:
    return order.brief_at is not None


# ---------- Emails ----------

def _dashboard(order: DesignOrder) -> str:
    return f"{get_settings().dashboard_url}/dashboard/{order.business_id}/billing"


def team_alert(session: Session, order: DesignOrder, subject: str, text: str) -> emails.Email:
    """To KIKI's team members who work on designs."""
    link = f"{get_settings().dashboard_url}/dashboard/admin#designs"
    body = f'<p style="margin:0;color:#475569">{escape(text)}</p>'
    return emails.Email(to=admins.emails_for(session, "designs"), subject=f"[Designs] {subject} – {order.business_name}",
                        html=emails._layout("KIKI", subject, body, link, "Open Designs"), text=f"{text}\n{link}",
                        kind="design_team", business=order.business_name)


def owner_update(order: DesignOrder, to: list[str], heading: str, text: str, button: str = "See your design") -> emails.Email:
    """To the business's owners and admins."""
    body = "".join(f'<p style="margin:0 0 12px;color:#475569">{escape(p)}</p>' for p in text.split("\n\n"))
    return emails.Email(to=to, subject=f"{heading} – your KIKI design", html=emails._layout("KIKI", heading, body, _dashboard(order), button),
                        text=f"{text}\n\n{_dashboard(order)}", kind="design_update", business=order.business_name)
