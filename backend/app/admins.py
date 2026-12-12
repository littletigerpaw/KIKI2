"""KIKI's own team and what each role may do in KIKI admin.

Everyone in KIKI_ADMINS (settings) is a super admin. Others are added in KIKI admin -> Team with a role.
Looking (GET) is open to every role; each change needs a permission, and a change not listed in NEEDS
needs a super admin, so anything new is locked down until someone decides otherwise."""

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.config import get_settings
from app.models import AdminMember

ROLES = {
    "super": "Super admin",
    "support": "Support",
    "designer": "Designer",
    "viewer": "Read-only",
}
CAPS: dict[str, set[str]] = {
    "super": {"*"},
    "support": {"support", "designs", "errors", "apps"},
    "designer": {"designs"},
    "viewer": set(),
    # Tools using an admin key (e.g. the maintenance bot): read keys only look.
    "key:write": {"errors", "bot", "jobs", "businesses"},
    "key:read": set(),
}
DESCRIBE = {
    "super": "Everything, including suspending businesses, the firewall, keys, the bot, announcements and the team.",
    "support": "Answer support requests, open read-only support views, notes and emails to owners, errors and the bot, design orders, app listings.",
    "designer": "Work on design orders (and look at everything else).",
    "viewer": "Look at everything, change nothing.",
}

# (method, route) -> the permission a change needs.
NEEDS: dict[tuple[str, str], str] = {
    ("POST", "/admin/businesses/{business_id}/suspend"): "businesses",
    ("POST", "/admin/businesses/{business_id}/restore"): "businesses",
    ("POST", "/admin/businesses/{business_id}/support"): "support",
    ("DELETE", "/admin/businesses/{business_id}/support"): "support",
    ("POST", "/admin/businesses/{business_id}/notes"): "support",
    ("DELETE", "/admin/businesses/{business_id}/notes/{note_id}"): "support",
    ("POST", "/admin/businesses/{business_id}/email"): "support",
    ("POST", "/admin/support/{ticket_id}"): "support",
    ("POST", "/admin/errors/{error_id}/resolve"): "errors",
    ("POST", "/admin/errors/{error_id}/reopen"): "errors",
    ("POST", "/admin/errors/test"): "errors",
    ("POST", "/admin/errors/{error_id}/bot"): "errors",
    ("POST", "/admin/bot/tasks/{task_id}/cancel"): "errors",
    ("POST", "/admin/bot/claim"): "bot",
    ("POST", "/admin/bot/tasks/{task_id}/progress"): "bot",
    ("POST", "/admin/bot/tasks/{task_id}/finish"): "bot",
    ("POST", "/admin/jobs/run"): "jobs",
    ("PATCH", "/admin/designs/{order_id}"): "designs",
    ("POST", "/admin/designs"): "designs",
    ("PATCH", "/admin/app-listings/{listing_id}"): "apps",
    ("POST", "/admin/announcements/preview"): "look",  # only counts people; sent as POST for the audience
    # Sensitive even to look at:
    ("GET", "/admin/keys"): "*",
    ("GET", "/admin/team"): "*",
}


def role_of(session: Session, email: str) -> str | None:
    email = email.strip().lower()
    if email in get_settings().admin_emails():
        return "super"
    return session.scalar(select(AdminMember.role).where(AdminMember.email == email))


def can(role: str, need: str) -> bool:
    caps = CAPS.get(role, set())
    return need == "look" or "*" in caps or need in caps


def need_for(method: str, route: str) -> str:
    return NEEDS.get((method, route)) or ("look" if method in ("GET", "HEAD") else "*")


def emails_for(session: Session, need: str) -> list[str]:
    """Who on KIKI's team hears about something (e.g. "support": new support requests)."""
    people = set(get_settings().admin_emails())
    for email, role in session.execute(select(AdminMember.email, AdminMember.role)):
        if can(role, need):
            people.add(email)
    return sorted(people)
