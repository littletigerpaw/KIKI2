"""Erasing a customer's personal data at one business (a privacy request, or the customer deleting
their own account). Names, emails, phone numbers, addresses and notes are removed everywhere;
amounts, dates and what was bought stay, so the business's books still add up. Signed waivers are
kept as they are: they're the business's legal record of consent.

An active paid membership must be cancelled first (its billing is tied to the email)."""

import uuid

from fastapi import HTTPException, status
from sqlalchemy import delete, func, select, update
from sqlalchemy.orm import Session

from app.models import (
    Booking, CheckoutCart, Customer, CustomerNote, Document, EmailSubscriber, FoodOrder, GiftCard, Inquiry, LoyaltyEntry, Member, Order, Pack,
    Rental, Review, ReviewRequest, StockAlert, TicketOrder, WaitlistEntry, WaiverLink,
)

GONE = "Deleted customer"
LIVE_MEMBERSHIP = ("active", "trialing", "past_due", "pending")


def erase(session: Session, business_id: uuid.UUID, email: str) -> int:
    """Returns how many records were changed or removed."""
    email = email.strip().lower()
    if session.scalar(select(Member.id).where(Member.business_id == business_id, func.lower(Member.email) == email,
                                              Member.status.in_(LIVE_MEMBERSHIP))) is not None:
        raise HTTPException(status.HTTP_409_CONFLICT, "They have an active membership. Cancel it first, then delete their data.")
    placeholder = f"deleted-{uuid.uuid4().hex[:12]}@deleted.invalid"
    b = business_id
    n = 0

    def run(stmt) -> None:  # noqa: ANN001
        nonlocal n
        n += session.execute(stmt).rowcount or 0

    def is_them(col):  # noqa: ANN001, ANN202
        return func.lower(col) == email

    run(update(Order).where(Order.business_id == b, is_them(Order.email)).values(email=placeholder, name=GONE, shipping_address={}))
    run(update(FoodOrder).where(FoodOrder.business_id == b, is_them(FoodOrder.email)).values(email=placeholder, name=GONE, phone="", address=None, notes=None))
    run(update(TicketOrder).where(TicketOrder.business_id == b, is_them(TicketOrder.email)).values(email=placeholder, name=GONE, phone=None, notes=None))
    run(update(Rental).where(Rental.business_id == b, is_them(Rental.email)).values(email=placeholder, name=GONE, phone=None, notes=None))
    run(update(Booking).where(Booking.business_id == b, is_them(Booking.email)).values(email=placeholder, name=GONE, phone=None, notes=None, customer_id=None))
    run(update(Pack).where(Pack.business_id == b, is_them(Pack.holder_email)).values(holder_email=placeholder, holder_name=GONE, customer_id=None))
    run(update(Member).where(Member.business_id == b, is_them(Member.email)).values(email=placeholder, name=GONE, customer_id=None))
    run(update(GiftCard).where(GiftCard.business_id == b, is_them(GiftCard.purchaser_email)).values(purchaser_email=None, purchaser_name=None))
    run(update(GiftCard).where(GiftCard.business_id == b, is_them(GiftCard.recipient_email)).values(recipient_email=None, recipient_name=None, message=None))
    run(update(Document).where(Document.business_id == b, is_them(Document.customer_email)).values(customer_email=placeholder, customer_name=GONE, customer_phone=None))
    run(update(Inquiry).where(Inquiry.business_id == b, is_them(Inquiry.email)).values(email=placeholder, name=GONE, phone=None, message="(deleted)"))
    run(update(WaitlistEntry).where(WaitlistEntry.business_id == b, is_them(WaitlistEntry.email)).values(email=placeholder, name=GONE, phone=None))
    run(update(WaiverLink).where(WaiverLink.business_id == b, is_them(WaiverLink.email)).values(email=placeholder, name=GONE))
    run(update(Review).where(Review.business_id == b, is_them(Review.email)).values(email=placeholder, display_name="Former customer"))
    run(update(ReviewRequest).where(ReviewRequest.business_id == b, is_them(ReviewRequest.email)).values(email=placeholder, name=GONE))
    run(update(LoyaltyEntry).where(LoyaltyEntry.business_id == b, is_them(LoyaltyEntry.email)).values(email=placeholder))
    for model, col in ((Customer, Customer.email), (CustomerNote, CustomerNote.email), (EmailSubscriber, EmailSubscriber.email),
                       (CheckoutCart, CheckoutCart.email), (StockAlert, StockAlert.email)):
        run(delete(model).where(model.business_id == b, is_them(col)))
    session.commit()
    return n
