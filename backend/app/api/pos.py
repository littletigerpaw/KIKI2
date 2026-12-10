"""Point of sale: selling in person from the dashboard (any tablet, phone or computer).

A sale is an order (source "pos") with products from the catalog and/or custom amounts, an
optional discount code and tip, paid by:
- **cash** (or fully by gift card): done straight away;
- **card reader** (Stripe Terminal smart reader): the order waits as "pending" (holding its
  stock) until the customer taps/inserts their card; the counter screen checks every second;
- **the customer's phone**: a QR code opens a pay page (Apple Pay, Google Pay, card); the order
  waits the same way.
A pending sale can be cancelled, which puts the stock and any gift card amount back.
"""

import secrets
import uuid
from datetime import UTC, datetime
from typing import Annotated, Literal

from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException, Query, status
from pydantic import BaseModel, EmailStr, Field
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app import billing, emails, giftcards, payments, refunds, stripe_pay, tax
from app.auth import CurrentUser, require_member
from app.config import get_settings
from app.db import get_session
from app.hosts import business_for_host
from app.models import Booking, Business, Order, OrderItem, Product, ProductVariant
from app.orders import FIRST_ORDER_NUMBER, order_out
from app.pricing import quote
from app.schemas import CartLine, OrderOut

router = APIRouter(tags=["point of sale"])
SessionDep = Annotated[Session, Depends(get_session)]
PHONE_KIND = "pos"


class CustomLine(BaseModel):
    name: str = Field(min_length=1, max_length=120)
    price_cents: int = Field(ge=1, le=10_000_000)
    quantity: int = Field(default=1, ge=1, le=99)


class SaleIn(BaseModel):
    items: list[CartLine] = Field(default=[], max_length=100)
    custom: list[CustomLine] = Field(default=[], max_length=50)
    bookings: list[uuid.UUID] = Field(default=[], max_length=10)  # appointments/classes being paid for (what's left on each)
    code: str | None = Field(default=None, max_length=40)
    tip_cents: int = Field(default=0, ge=0, le=1_000_000)
    gift_code: str | None = Field(default=None, max_length=30)
    method: Literal["cash", "reader", "phone", "other"] = "cash"  # other = paid on another card machine (Square, Clover...)
    reader_id: str | None = Field(default=None, max_length=64)
    other_ref: str | None = Field(default=None, max_length=60, description="The other machine's receipt/approval number")
    cash_given_cents: int | None = Field(default=None, ge=0, le=100_000_000)
    email: EmailStr | None = None  # for a receipt
    name: str | None = Field(default=None, max_length=120)


class Totals(BaseModel):
    lines: list[dict]
    subtotal_cents: int
    discount_cents: int
    tax_cents: int = 0
    tax_label: str = "Sales tax"
    tip_cents: int
    total_cents: int
    gift_cents: int
    due_cents: int  # what's left to pay after the gift card
    problems: list[str]
    code_error: str | None


class Sale(BaseModel):
    order: OrderOut
    status: str  # paid | waiting | failed | cancelled
    method: str | None
    due_cents: int
    change_cents: int = 0
    pay_url: str | None = None  # the QR code's link (phone payments)
    reason: str | None = None


class ReaderIn(BaseModel):
    registration_code: str = Field(min_length=3, max_length=60, description="Shown on the reader's screen ('simulated-wpe' for Stripe's test reader)")
    label: str = Field(default="Front counter", max_length=100)
    line1: str | None = Field(default=None, max_length=200)
    city: str | None = Field(default=None, max_length=80)
    state: str | None = Field(default=None, max_length=40)
    postal_code: str | None = Field(default=None, max_length=20)


class Reader(BaseModel):
    id: str
    label: str | None
    status: str | None
    device_type: str | None


def _in_store(session: Session, user, business_id: uuid.UUID, minimum_role: str = "staff") -> Business:  # type: ignore[no-untyped-def]
    """The In store workspace: on Pro and Premium plans, for people who work in store."""
    membership = require_member(session, user, business_id, minimum_role=minimum_role)
    business = _business(session, business_id)
    if not billing.in_store_allowed(business):
        raise HTTPException(status.HTTP_402_PAYMENT_REQUIRED, "Selling in store (KIKI Register) is included with the Pro and Premium plans")
    if membership.role == "staff" and membership.workspace == "online":
        raise HTTPException(status.HTTP_403_FORBIDDEN, "You're set up to work on the online store only")
    return business


def _business(session: Session, business_id: uuid.UUID) -> Business:
    business = session.get(Business, business_id)
    if business is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Business not found")
    return business


def _booking_lines(session: Session, business_id: uuid.UUID, ids: list[uuid.UUID], lock: bool = False) -> list[tuple[Booking, int]]:
    """Bookings being checked out here, with what's left to pay on each (nothing for class packs)."""
    if not ids:
        return []
    q = select(Booking).where(Booking.business_id == business_id, Booking.id.in_(ids))
    found = {b.id: b for b in session.scalars(q.with_for_update() if lock else q)}
    out = []
    for i in dict.fromkeys(ids):
        b = found.get(i)
        if b is None:
            raise HTTPException(status.HTTP_404_NOT_FOUND, "Booking not found")
        if b.status == "cancelled" or b.checked_out_at is not None:
            raise HTTPException(status.HTTP_409_CONFLICT, f"{b.name}'s {b.service_name} is {'cancelled' if b.status == 'cancelled' else 'already checked out'}")
        out.append((b, 0 if b.pack_credits else max(b.price_cents - (b.paid_cents - b.refunded_cents), 0)))
    return out


def _booking_name(b: Booking) -> str:
    return f"{b.service_name} · {b.name.split(' ')[0]}"[:200]


def _totals(session: Session, business_id: uuid.UUID, data: SaleIn) -> Totals:
    if not data.items and not data.custom and not data.bookings:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, "Add something to the sale")
    booked = _booking_lines(session, business_id, data.bookings)
    booked_total = sum(due for _, due in booked)
    q = quote(session, business_id, data.items, data.code, channel="in_store") if data.items else None
    custom_total = sum(c.price_cents * c.quantity for c in data.custom)
    business = session.get(Business, business_id)
    custom_tax = tax.of(custom_total, tax.rate(business, "products"))  # custom amounts are taxed like products
    tax_cents = (q.tax_cents if q else 0) + custom_tax
    lines = ([line.model_dump(mode="json") for line in q.lines] if q else []) + [
        {"name": c.name, "quantity": c.quantity, "unit_price_cents": c.price_cents, "line_total_cents": c.price_cents * c.quantity, "custom": True} for c in data.custom
    ] + [
        {"name": _booking_name(b), "quantity": 1, "unit_price_cents": due, "line_total_cents": due, "custom": True, "booking_id": str(b.id)} for b, due in booked
    ]
    total = (q.total_cents if q else 0) + custom_total + custom_tax + booked_total + data.tip_cents  # tips and services aren't taxed
    gift = giftcards.preview(session, business_id, data.gift_code, total) if data.gift_code else 0
    return Totals(lines=lines, subtotal_cents=(q.subtotal_cents if q else 0) + custom_total + booked_total, discount_cents=q.discount_cents if q else 0, tip_cents=data.tip_cents,
                  tax_cents=tax_cents, tax_label=business.tax_label if business else "Sales tax",
                  total_cents=total, gift_cents=gift, due_cents=total - gift, problems=q.problems if q else [], code_error=q.code_error if q and data.code else None)


def _sale(session: Session, business: Business, order: Order, change: int = 0, reason: str | None = None) -> Sale:
    due = order.total_cents - order.gift_cents
    state = {"pending": "waiting", "cancelled": "cancelled"}.get(order.status, "paid")
    pay_url = f"{emails.store_url(session, business)}/pay/{order.id}?key={order.pay_key}" if order.pay_method == "phone" and order.status == "pending" else None
    return Sale(order=order_out(session, [order])[0], status="failed" if reason else state, method=order.pay_method, due_cents=due, change_cents=change, pay_url=pay_url, reason=reason)


def _finish(session: Session, business: Business, order: Order, ref: str | None, background: BackgroundTasks) -> None:
    order.status, order.payment_ref, order.delivered_at = "delivered", ref or order.payment_ref, datetime.now(UTC)
    _settle_bookings(session, order)
    session.commit()
    if order.email:
        background.add_task(emails.deliver, emails.pos_receipt(business.name, order.email, order.number, order.total_cents, order.tip_cents,
                                                               [(i.name, i.quantity, i.unit_price_cents) for i in session.scalars(select(OrderItem).where(OrderItem.order_id == order.id))],
                                                               order.tax_cents, business.tax_label))


def _settle_bookings(session: Session, order: Order) -> None:
    """The sale is paid: its bookings are checked out (done, paid at the Register). With one
    booking, the tip goes to whoever did it."""
    lines = list(session.scalars(select(OrderItem).where(OrderItem.order_id == order.id, OrderItem.booking_id.is_not(None))))
    method = {"cash": "cash", "reader": "card", "phone": "card"}.get(order.pay_method or "", "other")
    for line in lines:
        b = session.get(Booking, line.booking_id)
        if b is None or b.checked_out_at is not None:
            continue
        b.visit_paid_cents, b.visit_method, b.visit_ref = line.unit_price_cents, method, f"Register #{order.number}"
        b.checked_out_at, b.checked_out_by, b.settled_order_id = datetime.now(UTC), order.sold_by, order.id
        b.tip_cents = order.tip_cents if len(lines) == 1 else 0
        if b.status == "confirmed":
            b.status = "completed"


@router.post("/businesses/{business_id}/pos/quote", response_model=Totals)
def pos_quote(business_id: uuid.UUID, data: SaleIn, user: CurrentUser, session: SessionDep) -> Totals:
    _in_store(session, user, business_id)
    return _totals(session, business_id, data)


@router.post("/businesses/{business_id}/pos/sales", status_code=status.HTTP_201_CREATED, response_model=Sale)
def ring_up(business_id: uuid.UUID, data: SaleIn, user: CurrentUser, session: SessionDep, background: BackgroundTasks) -> Sale:
    """Rings up a sale. Cash (and fully-gift-card) sales finish now; card reader and phone payments wait."""
    business = _in_store(session, user, business_id)
    ids = [line.product_id for line in data.items]
    locked = {p.id: p for p in session.scalars(select(Product).where(Product.business_id == business_id, Product.id.in_(ids)).with_for_update())} if ids else {}
    variant_ids = [line.variant_id for line in data.items if line.variant_id]
    locked_v = {v.id: v for v in session.scalars(select(ProductVariant).where(ProductVariant.business_id == business_id, ProductVariant.id.in_(variant_ids)).with_for_update())} if variant_ids else {}
    t = _totals(session, business_id, data)
    if t.problems:
        raise HTTPException(status.HTTP_409_CONFLICT, t.problems[0])
    if t.code_error:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, t.code_error)
    q = quote(session, business_id, data.items, data.code, channel="in_store") if data.items else None
    for line in q.lines if q else []:
        holder = locked_v[line.variant_id] if line.variant_id else locked[line.product_id]
        if holder.stock is not None:
            holder.stock -= line.quantity
    gift_card, gift, entry = giftcards.redeem(session, business_id, data.gift_code, t.total_cents)
    due = t.total_cents - gift
    method = "gift" if due == 0 else data.method
    if method == "cash" and data.cash_given_cents is not None and data.cash_given_cents < due:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, f"That's less than the ${due / 100:.2f} due")
    if method == "reader":
        if not data.reader_id:
            raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, "Choose a card reader")
        if payments.card_mode(business) != "stripe":
            raise HTTPException(status.HTTP_409_CONFLICT, "Set up payments (Store settings → Get paid) to use a card reader")
    number = (session.scalar(select(func.max(Order.number)).where(Order.business_id == business_id)) or FIRST_ORDER_NUMBER - 1) + 1
    if entry is not None:
        entry.ref = f"Order #{number} (in person)"
    order = Order(
        business_id=business_id, number=number, email=str(data.email).lower() if data.email else "", name=(data.name or "").strip() or "In-store customer",
        shipping_address={}, status="pending" if method in ("reader", "phone") else "delivered", subtotal_cents=t.subtotal_cents,
        discount_cents=t.discount_cents, tax_cents=t.tax_cents, total_cents=t.total_cents, discount_code=q.discount_code if q else None,
        payment_ref="cash" if method == "cash" else (f"other:{(data.other_ref or '').strip()}"[:200] if method == "other" else None), gift_card_id=gift_card.id if gift_card else None, gift_cents=gift,
        source="pos", pay_method=method, tip_cents=data.tip_cents, sold_by=user.email,
        pay_key=secrets.token_urlsafe(18) if method == "phone" else None, reader_id=data.reader_id if method == "reader" else None,
        shipped_at=None, delivered_at=datetime.now(UTC) if method in ("cash", "gift", "other") else None,
    )
    session.add(order)
    session.flush()
    session.add_all(OrderItem(business_id=business_id, order_id=order.id, product_id=line.product_id, variant_id=line.variant_id, name=line.name,
                              variant_label=line.variant_label, unit_price_cents=line.unit_price_cents, quantity=line.quantity) for line in (q.lines if q else []))
    session.add_all(OrderItem(business_id=business_id, order_id=order.id, product_id=None, variant_id=None, name=c.name, variant_label=None,
                              unit_price_cents=c.price_cents, quantity=c.quantity) for c in data.custom)
    session.add_all(OrderItem(business_id=business_id, order_id=order.id, product_id=None, variant_id=None, name=_booking_name(b), variant_label=None,
                              unit_price_cents=due, quantity=1, booking_id=b.id) for b, due in _booking_lines(session, business_id, data.bookings, lock=True))
    if data.tip_cents:
        session.add(OrderItem(business_id=business_id, order_id=order.id, product_id=None, variant_id=None, name="Tip", variant_label=None,
                              unit_price_cents=data.tip_cents, quantity=1))
    if method == "reader":
        assert business.stripe_account_id and data.reader_id
        try:
            order.payment_ref = stripe_pay.charge_on_reader(business.stripe_account_id, data.reader_id, due, stripe_pay.platform_fee(due, billing.fee_percent(business)),
                                                            f"{business.name} · in person, order #{number}", {"kiki_order": str(order.id), "kiki_business": str(business.id)}, key=str(order.id))
        except stripe_pay.PaymentError as e:
            session.rollback()
            raise HTTPException(status.HTTP_502_BAD_GATEWAY, f"The reader couldn't start the payment: {e}") from None
    session.commit()
    if method in ("cash", "gift", "other"):
        _finish(session, business, order, order.payment_ref, background)
    change = (data.cash_given_cents - due) if method == "cash" and data.cash_given_cents is not None else 0
    return _sale(session, business, order, change)


def _pending(session: Session, business_id: uuid.UUID, order_id: uuid.UUID) -> Order:
    order = session.scalar(select(Order).where(Order.id == order_id, Order.business_id == business_id, Order.source == "pos").with_for_update())
    if order is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Sale not found")
    return order


@router.get("/businesses/{business_id}/pos/sales/{order_id}", response_model=Sale)
def sale_status(business_id: uuid.UUID, order_id: uuid.UUID, user: CurrentUser, session: SessionDep, background: BackgroundTasks) -> Sale:
    """The counter screen checks this every second while a card or phone payment is waiting."""
    business = _in_store(session, user, business_id)
    order = _pending(session, business_id, order_id)
    if order.status == "pending" and order.pay_method == "reader" and order.payment_ref and business.stripe_account_id and order.reader_id:
        try:
            state, reason = stripe_pay.reader_payment(business.stripe_account_id, order.reader_id, order.payment_ref)
        except stripe_pay.PaymentError:
            state, reason = "waiting", None  # Stripe didn't answer: still waiting, check again next second
        if state == "succeeded":
            try:
                order.card_label = stripe_pay.card_label(business.stripe_account_id, order.payment_ref)
            except stripe_pay.PaymentError:
                pass
            _finish(session, business, order, order.payment_ref, background)
        elif state == "failed":
            session.commit()
            return _sale(session, business, order, reason=reason)
    elif order.status == "pending" and order.pay_method == "phone" and (order.payment_ref or "").startswith("pi_") and business.stripe_account_id:
        # The customer paid on their phone but closed the page before it reported back: finish here.
        try:
            intent = stripe_pay.get_intent(business.stripe_account_id, order.payment_ref)
        except stripe_pay.PaymentError:
            intent = None
        due = order.total_cents - order.gift_cents
        if intent is not None and intent.status == "requires_capture" and intent.amount == due and intent.metadata.get("match") == _match(order):
            order.card_label = payments.capture(session, payments.Card(business.stripe_account_id, intent.id, due), due)
            _finish(session, business, order, intent.id, background)
    session.commit()
    return _sale(session, business, order)


@router.post("/businesses/{business_id}/pos/sales/{order_id}/retry", response_model=Sale)
def retry_reader(business_id: uuid.UUID, order_id: uuid.UUID, user: CurrentUser, session: SessionDep) -> Sale:
    """Sends the payment to the reader again (after a decline: the customer tries another card)."""
    business = _in_store(session, user, business_id)
    order = _pending(session, business_id, order_id)
    if order.status != "pending" or order.pay_method != "reader" or not (business.stripe_account_id and order.reader_id):
        raise HTTPException(status.HTTP_409_CONFLICT, "This sale isn't waiting for a card")
    due = order.total_cents - order.gift_cents
    stripe_pay.stop_reader(business.stripe_account_id, order.reader_id, order.payment_ref)
    try:
        order.payment_ref = stripe_pay.charge_on_reader(business.stripe_account_id, order.reader_id, due, stripe_pay.platform_fee(due, billing.fee_percent(business)),
                                                        f"{business.name} · in person, order #{order.number}", {"kiki_order": str(order.id)}, key=f"{order.id}-{uuid.uuid4().hex[:8]}")
    except stripe_pay.PaymentError as e:
        raise HTTPException(status.HTTP_502_BAD_GATEWAY, str(e)) from None
    session.commit()
    return _sale(session, business, order)


@router.post("/businesses/{business_id}/pos/sales/{order_id}/cancel", response_model=Sale)
def cancel_sale(business_id: uuid.UUID, order_id: uuid.UUID, user: CurrentUser, session: SessionDep) -> Sale:
    """Cancels a sale still waiting for payment: stops the reader, puts stock and gift card back."""
    business = _in_store(session, user, business_id)
    order = _pending(session, business_id, order_id)
    if order.status != "pending":
        raise HTTPException(status.HTTP_409_CONFLICT, "Only sales waiting for payment can be cancelled here (refund paid ones from Orders)")
    if order.pay_method == "reader" and business.stripe_account_id and order.reader_id:
        stripe_pay.stop_reader(business.stripe_account_id, order.reader_id, order.payment_ref)
    elif order.pay_method == "phone":
        payments.release(business, order.payment_ref)
    for item in session.scalars(select(OrderItem).where(OrderItem.order_id == order.id, OrderItem.product_id.is_not(None))):
        holder = session.get(ProductVariant, item.variant_id) if item.variant_id else session.get(Product, item.product_id)
        if holder is not None and holder.stock is not None:
            holder.stock += item.quantity
    giftcards.restore(session, order.gift_card_id, order.gift_cents, f"Order #{order.number} cancelled")
    order.status = "cancelled"
    session.commit()
    return _sale(session, business, order)


@router.post("/businesses/{business_id}/pos/sales/{order_id}/simulate-tap", response_model=Sale)
def simulate_tap(business_id: uuid.UUID, order_id: uuid.UUID, user: CurrentUser, session: SessionDep, background: BackgroundTasks) -> Sale:
    """Test mode only: taps a test card on Stripe's simulated reader."""
    business = _in_store(session, user, business_id)
    if get_settings().app_env == "production" or not (get_settings().stripe_secret_key or "").startswith("sk_test_"):
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Not found")
    order = _pending(session, business_id, order_id)
    if order.reader_id and business.stripe_account_id:
        stripe_pay.simulate_tap(business.stripe_account_id, order.reader_id)
    return sale_status(business_id, order_id, user, session, background)


# ---------- Card readers ----------

@router.get("/businesses/{business_id}/pos/readers", response_model=list[Reader])
def readers(business_id: uuid.UUID, user: CurrentUser, session: SessionDep) -> list[Reader]:
    business = _in_store(session, user, business_id)
    if not (stripe_pay.enabled() and business.stripe_account_id):
        return []
    try:
        return [Reader(**r) for r in stripe_pay.list_readers(business.stripe_account_id)]
    except stripe_pay.PaymentError:
        return []


@router.post("/businesses/{business_id}/pos/readers", status_code=status.HTTP_201_CREATED, response_model=Reader)
def add_reader(business_id: uuid.UUID, data: ReaderIn, user: CurrentUser, session: SessionDep) -> Reader:
    """Pairs a Stripe card reader (the code is on its screen). The first one also needs the store's address."""
    business = _in_store(session, user, business_id, minimum_role="admin")
    if payments.card_mode(business) != "stripe":
        raise HTTPException(status.HTTP_409_CONFLICT, "Set up payments first (Store settings → Get paid)")
    assert business.stripe_account_id
    try:
        if not business.terminal_location_id:
            if not (data.line1 and data.city and data.state and data.postal_code):
                raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, "Enter the store's address (card readers are registered to a location)")
            business.terminal_location_id = stripe_pay.terminal_location(business.stripe_account_id, business.name,
                                                                         {"line1": data.line1, "city": data.city, "state": data.state, "postal_code": data.postal_code, "country": "US"})
            session.commit()
        return Reader(**stripe_pay.register_reader(business.stripe_account_id, data.registration_code.strip(), data.label, business.terminal_location_id))
    except stripe_pay.PaymentError as e:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, f"Stripe couldn't pair that reader: {e}") from None


@router.delete("/businesses/{business_id}/pos/readers/{reader_id}", status_code=status.HTTP_204_NO_CONTENT)
def remove_reader(business_id: uuid.UUID, reader_id: str, user: CurrentUser, session: SessionDep) -> None:
    business = _in_store(session, user, business_id, minimum_role="admin")
    if business.stripe_account_id:
        try:
            stripe_pay.delete_reader(business.stripe_account_id, reader_id)
        except stripe_pay.PaymentError as e:
            raise HTTPException(status.HTTP_502_BAD_GATEWAY, str(e)) from None


# ---------- The customer's phone (QR code) ----------

class PhonePay(BaseModel):
    business_name: str
    number: int
    lines: list[dict]
    total_cents: int
    gift_cents: int
    due_cents: int
    status: str  # waiting | paid | cancelled


def _phone_order(session: Session, host: str, order_id: uuid.UUID, key: str) -> tuple[Business, Order]:
    business, _ = business_for_host(session, host)
    order = session.scalar(select(Order).where(Order.id == order_id, Order.business_id == business.id, Order.pay_method == "phone").with_for_update())
    if order is None or not order.pay_key or not secrets.compare_digest(order.pay_key, key):
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Not found")
    return business, order


def _match(order: Order) -> str:
    return payments.match_key({"pos": str(order.id), "due": order.total_cents - order.gift_cents})


@router.get("/shop/pos-pay/{order_id}", response_model=PhonePay)
def phone_page(order_id: uuid.UUID, session: SessionDep, host: Annotated[str, Query(max_length=253)], key: Annotated[str, Query(max_length=60)]) -> PhonePay:
    business, order = _phone_order(session, host, order_id, key)
    items = [{"name": i.name, "quantity": i.quantity, "unit_price_cents": i.unit_price_cents} for i in session.scalars(select(OrderItem).where(OrderItem.order_id == order.id))]
    return PhonePay(business_name=business.name, number=order.number, lines=items, total_cents=order.total_cents, gift_cents=order.gift_cents,
                    due_cents=order.total_cents - order.gift_cents, status={"pending": "waiting", "cancelled": "cancelled"}.get(order.status, "paid"))


@router.post("/shop/pos-pay/{order_id}/start", response_model=payments.PaymentStart)
def phone_start(order_id: uuid.UUID, session: SessionDep, host: Annotated[str, Query(max_length=253)], key: Annotated[str, Query(max_length=60)]) -> payments.PaymentStart:
    business, order = _phone_order(session, host, order_id, key)
    if order.status != "pending":
        raise HTTPException(status.HTTP_409_CONFLICT, "This sale is already paid or cancelled")
    start = payments.start(session, business, order.total_cents - order.gift_cents, order.email or "", f"{business.name} · in person, order #{order.number}", PHONE_KIND, _match(order))
    if start.payment_intent_id:
        order.payment_ref = start.payment_intent_id
        session.commit()
    return start


class PhonePaid(BaseModel):
    payment_intent_id: str | None = Field(default=None, max_length=64)


@router.post("/shop/pos-pay/{order_id}", response_model=PhonePay)
def phone_paid(order_id: uuid.UUID, data: PhonePaid, session: SessionDep, background: BackgroundTasks,
               host: Annotated[str, Query(max_length=253)], key: Annotated[str, Query(max_length=60)]) -> PhonePay:
    business, order = _phone_order(session, host, order_id, key)
    if order.status != "pending":
        raise HTTPException(status.HTTP_409_CONFLICT, "This sale is already paid or cancelled")
    due = order.total_cents - order.gift_cents
    card = payments.verify(business, data.payment_intent_id, due, PHONE_KIND, _match(order))
    ref = card.intent_id if card else payments.charge(business_id=business.id, amount_cents=due, email=order.email or "")
    order.card_label = payments.capture(session, card, due)
    _finish(session, business, order, ref, background)
    return phone_page(order_id, session, host, key)


# ---------- In-person sales: the day's summary and refunds ----------

class MethodTotal(BaseModel):
    method: str  # cash | reader | phone | other | gift
    count: int
    total_cents: int


class DaySummary(BaseModel):
    day: str
    sales: list[OrderOut]
    count: int
    gross_cents: int  # everything sold (refunds not included)
    tips_cents: int
    refunded_cents: int
    by_method: list[MethodTotal]
    cash_in_drawer_cents: int  # cash taken today minus cash refunded


@router.get("/businesses/{business_id}/pos/summary", response_model=DaySummary)
def day_summary(business_id: uuid.UUID, user: CurrentUser, session: SessionDep, day: Annotated[str | None, Query(pattern=r"^\d{4}-\d{2}-\d{2}$")] = None) -> DaySummary:
    """One day of in-person sales (in the business's time zone): totals by how people paid, tips,
    refunds, and the cash that should be in the drawer."""
    from datetime import date, time, timedelta
    from zoneinfo import ZoneInfo

    require_member(session, user, business_id)
    business = _business(session, business_id)
    zone = ZoneInfo(business.timezone)
    d = date.fromisoformat(day) if day else datetime.now(zone).date()
    start = datetime.combine(d, time(0), tzinfo=zone)
    found = list(session.scalars(select(Order).where(Order.business_id == business_id, Order.source == "pos", Order.status != "pending",
                                                     Order.created_at >= start, Order.created_at < start + timedelta(days=1)).order_by(Order.created_at.desc())))
    kept = [o for o in found if o.status != "cancelled"]
    methods: dict[str, MethodTotal] = {}
    for o in kept:
        m = methods.setdefault(o.pay_method or "other", MethodTotal(method=o.pay_method or "other", count=0, total_cents=0))
        m.count += 1
        m.total_cents += o.total_cents - o.gift_cents
        if o.gift_cents and o.pay_method != "gift":
            g = methods.setdefault("gift", MethodTotal(method="gift", count=0, total_cents=0))
            g.count += 1
            g.total_cents += o.gift_cents
    refunded = [o for o in found if o.status == "cancelled"]
    cash_in = sum(o.total_cents - o.gift_cents for o in kept if o.pay_method == "cash")
    return DaySummary(day=d.isoformat(), sales=order_out(session, found), count=len(kept), gross_cents=sum(o.total_cents for o in kept),
                      tips_cents=sum(o.tip_cents for o in kept), refunded_cents=sum(o.total_cents for o in refunded),
                      by_method=sorted(methods.values(), key=lambda m: -m.total_cents), cash_in_drawer_cents=cash_in)


@router.post("/businesses/{business_id}/pos/sales/{order_id}/refund", response_model=Sale)
def refund_sale(business_id: uuid.UUID, order_id: uuid.UUID, user: CurrentUser, session: SessionDep) -> Sale:
    """Refunds a whole in-person sale: card payments go back to the card automatically; for cash or
    another machine, give the money back there. Stock and gift card amounts are put back. Owners and admins."""
    require_member(session, user, business_id, minimum_role="admin")
    business = _business(session, business_id)
    order = _pending(session, business_id, order_id)
    if order.status != "delivered":
        raise HTTPException(status.HTTP_409_CONFLICT, "Only completed sales can be refunded")
    refunds.refund_order(session, business, order, None, None, "Refunded at the counter", user.email, restock_all=True)
    session.commit()
    return _sale(session, business, order)


# ---------- Scanning ----------

class Scanned(BaseModel):
    product_id: uuid.UUID
    variant_id: uuid.UUID | None
    name: str
    price_cents: int
    stock: int | None


@router.get("/businesses/{business_id}/pos/lookup", response_model=Scanned)
def lookup(business_id: uuid.UUID, user: CurrentUser, session: SessionDep, code: Annotated[str, Query(min_length=1, max_length=64)]) -> Scanned:
    """What a scanned barcode (or typed SKU) is: a product option's code first, then a product's."""
    _in_store(session, user, business_id)
    code = code.strip()
    for match in (lambda col: col == code, lambda col: func.lower(col) == code.lower()):
        v = session.scalar(select(ProductVariant).where(ProductVariant.business_id == business_id, match(ProductVariant.barcode) | match(ProductVariant.sku)))
        if v is not None:
            p = session.get(Product, v.product_id)
            if p is not None and p.status == "active" and p.sell_in_store:
                return Scanned(product_id=p.id, variant_id=v.id, name=f"{p.name} ({' / '.join(v.values)})", price_cents=v.price_cents if v.price_cents is not None else p.price_cents, stock=v.stock)
        p = session.scalar(select(Product).where(Product.business_id == business_id, Product.status == "active", Product.sell_in_store, match(Product.barcode) | match(Product.sku)))
        if p is not None:
            return Scanned(product_id=p.id, variant_id=None, name=p.name, price_cents=p.price_cents, stock=p.stock)
    raise HTTPException(status.HTTP_404_NOT_FOUND, f"No product with the code {code}")
