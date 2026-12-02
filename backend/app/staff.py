"""How team members appear to customers (name, title, photo) and who can be booked online."""

import uuid
from dataclasses import dataclass

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models import StaffProfile, User


@dataclass
class Card:
    id: uuid.UUID
    name: str  # public name, or first name; never an email
    title: str | None
    photo_url: str | None


def hidden_ids(session: Session, business_id: uuid.UUID) -> set[uuid.UUID]:
    """Team members whose profile is switched off: they aren't offered for online booking."""
    return set(
        session.scalars(
            select(StaffProfile.user_id).where(StaffProfile.business_id == business_id, StaffProfile.visible.is_(False))
        )
    )


def cards(session: Session, business_id: uuid.UUID, ids: list[uuid.UUID]) -> dict[uuid.UUID, Card]:
    if not ids:
        return {}
    users = {u.id: u for u in session.scalars(select(User).where(User.id.in_(ids)))}
    profiles = {
        p.user_id: p
        for p in session.scalars(
            select(StaffProfile).where(StaffProfile.business_id == business_id, StaffProfile.user_id.in_(ids))
        )
    }
    out = {}
    for uid in ids:
        user, profile = users.get(uid), profiles.get(uid)
        if user is None:
            continue
        first = (user.display_name or "").split(" ")[0] or "Team member"
        out[uid] = Card(
            id=uid,
            name=(profile.public_name if profile and profile.public_name else first),
            title=profile.title if profile else None,
            photo_url=profile.photo_url if profile else None,
        )
    return out
