"""Reviews from real customers.

Nobody can just post a review: each one comes from a review request, emailed once a purchase is
finished (an order delivered, a food order completed, a tour or event over, an appointment done).
`sweep` finds those purchases (from the last 14 days, so switching Reviews on doesn't email old
customers) and sends one request each. It runs when the team opens Reviews, and on a schedule.
"""

import secrets
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta
from typing import Any

from sqlalchemy import exists, func, select
from sqlalchemy.orm import Session

from app import emails
from app.models import Booking, Business, FoodOrder, Order, OrderItem, Product, Rental, Review, ReviewRequest, TicketOrder, TicketSession

WINDOW = timedelta(days=14)
AFTER = timedelta(hours=1)  # give them a moment after it ends
BATCH = 200


def display_name(name: str) -> str:
    """'Kim Lee' -> 'Kim L.' (reviews never show full names or emails)."""
    parts = name.split()
    if not parts:
        return "A customer"
    return (parts[0] + (f" {parts[-1][0].upper()}." if len(parts) > 1 else ""))[:60]


def _not_asked(business: Business, kind: str, column):  # type: ignore[no-untyped-def]
    return ~exists().where(ReviewRequest.business_id == business.id, ReviewRequest.source_kind == kind, ReviewRequest.source_id == column)


@dataclass
class Finished:
    kind: str
    id: Any
    name: str
    email: str
    subjects: list[dict]


def _finished(session: Session, business: Business) -> list[Finished]:
    now = datetime.now(UTC)
    since, until = now - WINDOW, now - AFTER
    out: list[Finished] = []
    for o in session.scalars(select(Order).where(Order.business_id == business.id, Order.status == "delivered",
                                                 Order.delivered_at.between(since, now), _not_asked(business, "order", Order.id)).limit(BATCH)):
        items = session.execute(select(OrderItem.product_id, OrderItem.name).where(OrderItem.order_id == o.id, OrderItem.product_id.is_not(None))).all()
        images = {p.id: (p.images or [None])[0] for p in session.scalars(select(Product).where(Product.id.in_([i[0] for i in items])))} if items else {}
        seen: dict = {}
        for pid, name in items:
            seen.setdefault(pid, {"kind": "product", "id": str(pid), "name": name, "image": images.get(pid)})
        if seen:
            out.append(Finished("order", o.id, o.name, o.email, list(seen.values())))
    for f in session.scalars(select(FoodOrder).where(FoodOrder.business_id == business.id, FoodOrder.status == "completed",
                                                     FoodOrder.updated_at.between(since, now), _not_asked(business, "food", FoodOrder.id)).limit(BATCH)):
        out.append(Finished("food", f.id, f.name, f.email, [{"kind": "business", "id": None, "name": f"Your order from {business.name}", "image": None}]))
    rows = session.execute(
        select(TicketOrder).join(TicketSession, TicketSession.id == TicketOrder.session_id)
        .where(TicketOrder.business_id == business.id, TicketOrder.status == "confirmed", TicketSession.ends_at.between(since, until),
               _not_asked(business, "tickets", TicketOrder.id)).limit(BATCH)
    ).scalars()
    for t in rows:
        out.append(Finished("tickets", t.id, t.name, t.email, [{"kind": t.kind, "id": str(t.parent_id), "name": t.parent_name, "image": None}]))
    for r in session.scalars(select(Rental).where(Rental.business_id == business.id, Rental.status == "returned",
                                                  Rental.returned_at.between(since, now), _not_asked(business, "rental", Rental.id)).limit(BATCH)):
        out.append(Finished("rental", r.id, r.name, r.email, [{"kind": "rental", "id": str(r.item_id), "name": r.item_name, "image": None}]))
    for b in session.scalars(select(Booking).where(Booking.business_id == business.id, Booking.status.in_(["confirmed", "completed"]), Booking.email != "",
                                                   Booking.ends_at.between(since, until), _not_asked(business, "booking", Booking.id)).limit(BATCH)):
        subject = {"kind": "service", "id": str(b.service_id), "name": b.service_name, "image": None} if b.service_id else \
            {"kind": "business", "id": None, "name": f"Your visit to {business.name}", "image": None}
        out.append(Finished("booking", b.id, b.name, b.email, [subject]))
    return out


def sweep(session: Session, business: Business) -> int:
    """Sends review requests for purchases that just finished. Returns how many were sent."""
    found = _finished(session, business)
    if not found:
        return 0
    url = emails.store_url(session, business)
    sent = []
    for f in found:
        req = ReviewRequest(business_id=business.id, source_kind=f.kind, source_id=f.id, token=secrets.token_urlsafe(24),
                            name=f.name, email=f.email.lower(), subjects=f.subjects)
        session.add(req)
        sent.append(req)
    session.commit()
    for req in sent:
        emails.deliver(emails.review_request(business.name, url, req.email, req.name, f"{url}/review/{req.token}", [s["name"] for s in req.subjects]))
    return len(sent)


def summary(session: Session, business_id, kind: str | None = None, subject_id=None) -> tuple[float, int, dict[int, int]]:  # type: ignore[no-untyped-def]
    """(average, count, count per star) of published reviews, for one thing or the whole business."""
    q = select(Review.rating, func.count()).where(Review.business_id == business_id, Review.status == "published")
    if kind:
        q = q.where(Review.subject_kind == kind)
    if subject_id:
        q = q.where(Review.subject_id == subject_id)
    stars = {r: 0 for r in range(1, 6)} | dict(session.execute(q.group_by(Review.rating)).all())
    count = sum(stars.values())
    return (round(sum(r * n for r, n in stars.items()) / count, 1) if count else 0.0), count, stars
