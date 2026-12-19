"""Database tables for the platform core.

Every table that belongs to a business has a `business_id` and is protected by
row-level security (see the first migration).
"""

import uuid
from datetime import date, datetime, time
from decimal import Decimal
from typing import Any

from sqlalchemy import JSON, BigInteger, Boolean, Date, DateTime, ForeignKey, Identity, Integer, Numeric, String, Text, Time, UniqueConstraint, func
from sqlalchemy.dialects.postgresql import ARRAY, CIDR, INET, JSONB, UUID
from sqlalchemy.orm import DeclarativeBase, Mapped, mapped_column


class Base(DeclarativeBase):
    pass


def _id() -> Mapped[uuid.UUID]:
    return mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)


def _created() -> Mapped[datetime]:
    return mapped_column(DateTime(timezone=True), server_default=func.now(), nullable=False)


def _business_fk() -> Mapped[uuid.UUID]:
    return mapped_column(UUID(as_uuid=True), ForeignKey("businesses.id", ondelete="CASCADE"), index=True, nullable=False)


class User(Base):
    """A person who can sign in. One user can belong to many businesses."""

    __tablename__ = "users"

    id: Mapped[uuid.UUID] = _id()
    email: Mapped[str] = mapped_column(String(320), unique=True, nullable=False)  # stored lowercase
    firebase_uid: Mapped[str | None] = mapped_column(String(128), unique=True)
    display_name: Mapped[str | None] = mapped_column(String(120))
    created_at: Mapped[datetime] = _created()
    kiki_news: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True)  # wants KIKI's news emails (service notices always go)
    news_token: Mapped[str | None] = mapped_column(String(40), unique=True)  # for the unsubscribe link


class Business(Base):
    """A tenant: one clothing store, restaurant, tour company, agency..."""

    __tablename__ = "businesses"

    id: Mapped[uuid.UUID] = _id()
    name: Mapped[str] = mapped_column(String(120), nullable=False)
    slug: Mapped[str] = mapped_column(String(40), unique=True, nullable=False)  # its free web address
    industry: Mapped[str] = mapped_column(String(30), nullable=False)
    plan: Mapped[str] = mapped_column(String(20), nullable=False, default="starter")
    # KIKI subscription (Stripe Billing on KIKI's own account); kept in sync from Stripe
    billing_customer_id: Mapped[str | None] = mapped_column(String(64), unique=True)
    subscription_id: Mapped[str | None] = mapped_column(String(64), unique=True)
    subscription_status: Mapped[str] = mapped_column(String(24), nullable=False, default="none")
    billing_interval: Mapped[str | None] = mapped_column(String(8))
    renews_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    trial_ends_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    cancel_at_period_end: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    had_trial: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    design_choice: Mapped[str] = mapped_column(String(10), nullable=False, default="studio")  # studio | quick | custom
    design_status: Mapped[str] = mapped_column(String(12), nullable=False, default="none")  # none | paid | in_progress | delivered
    studio_access: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)  # paid the one-time KIKI Studio fee (billing.py)
    google_review_url: Mapped[str | None] = mapped_column(String(500))  # happy reviewers are invited to post there too
    terminal_location_id: Mapped[str | None] = mapped_column(String(64))  # Stripe Terminal (card readers)
    tax_rate: Mapped[Decimal] = mapped_column(Numeric(6, 4), nullable=False, default=0)  # percent, e.g. 8.25
    tax_label: Mapped[str] = mapped_column(String(40), nullable=False, default="Sales tax")
    tax_on: Mapped[list[str]] = mapped_column(JSONB, nullable=False, default=lambda: ["products", "food"])
    reminder_settings: Mapped[dict[str, Any]] = mapped_column(JSONB, nullable=False, default=lambda: {"email_hours": [24], "sms_hours": [2]})
    status: Mapped[str] = mapped_column(String(20), nullable=False, default="active")  # active | suspended (by KIKI)
    suspended_reason: Mapped[str | None] = mapped_column(String(500))
    suspended_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    meta_pixel_id: Mapped[str | None] = mapped_column(String(20))
    google_tag_id: Mapped[str | None] = mapped_column(String(20))
    tiktok_pixel_id: Mapped[str | None] = mapped_column(String(30))
    # Bookings
    timezone: Mapped[str] = mapped_column(String(64), nullable=False, default="America/Chicago")
    # Proof for Google Search Console / Bing Webmaster Tools that the store is theirs (shown as meta tags on the store)
    google_verification: Mapped[str | None] = mapped_column(String(100))
    bing_verification: Mapped[str | None] = mapped_column(String(100))
    slot_minutes: Mapped[int] = mapped_column(Integer, nullable=False, default=30)  # how often a booking can start
    min_notice_minutes: Mapped[int] = mapped_column(Integer, nullable=False, default=60)
    max_days_ahead: Mapped[int] = mapped_column(Integer, nullable=False, default=60)
    # Restaurant ordering
    ordering_paused: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    pickup_enabled: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True)
    delivery_enabled: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    delivery_fee_cents: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    delivery_min_cents: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    delivery_area: Mapped[str | None] = mapped_column(String(200))
    prep_minutes: Mapped[int] = mapped_column(Integer, nullable=False, default=20)
    delivery_by: Mapped[str] = mapped_column(String(10), nullable=False, default="own")  # own | courier
    courier_provider: Mapped[str | None] = mapped_column(String(10))  # test | doordash | uber
    courier_auto: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True)  # book when the kitchen starts
    # Travel agencies: IATA/IATAN/CLIA, Seller of Travel registrations, FareHarbor/Viator affiliate ids
    travel_profile: Mapped[dict[str, Any]] = mapped_column(JSONB, nullable=False, default=dict)
    stripe_account_id: Mapped[str | None] = mapped_column(String(64), unique=True)  # where its customers' payments go
    module_rules: Mapped[dict[str, Any]] = mapped_column(JSONB, nullable=False, default=dict)  # app/hours.py
    profile: Mapped[dict[str, Any]] = mapped_column(JSONB, nullable=False, default=dict)  # app/profile.py: logo, contact, address, socials
    created_at: Mapped[datetime] = _created()


class Membership(Base):
    """Links a user to a business with a role (owner, admin, staff)."""

    __tablename__ = "memberships"
    __table_args__ = (UniqueConstraint("business_id", "user_id"),)

    id: Mapped[uuid.UUID] = _id()
    business_id: Mapped[uuid.UUID] = _business_fk()
    user_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("users.id", ondelete="CASCADE"), index=True, nullable=False
    )
    role: Mapped[str] = mapped_column(String(20), nullable=False)
    pay_rate_cents: Mapped[int | None] = mapped_column(Integer)  # hourly; only managers see it
    commission_percent: Mapped[Decimal | None] = mapped_column(Numeric(5, 2))  # on the services they do (team report)
    workspace: Mapped[str] = mapped_column(String(8), nullable=False, default="both")  # both | in_store | online
    created_at: Mapped[datetime] = _created()


class BusinessModule(Base):
    """Which industry tools a business has switched on."""

    __tablename__ = "business_modules"

    business_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("businesses.id", ondelete="CASCADE"), primary_key=True
    )
    module: Mapped[str] = mapped_column(String(30), primary_key=True)
    enabled: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True)


class Site(Base):
    """A website built in KIKI Studio. `design` is the working copy; `published_design` is live."""

    __tablename__ = "sites"

    id: Mapped[uuid.UUID] = _id()
    business_id: Mapped[uuid.UUID] = _business_fk()
    name: Mapped[str] = mapped_column(String(120), nullable=False)
    design: Mapped[dict[str, Any]] = mapped_column(JSONB, nullable=False)
    published_design: Mapped[dict[str, Any] | None] = mapped_column(JSONB)
    published_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now(), nullable=False
    )

    @property
    def has_changes(self) -> bool:
        """The working copy differs from what visitors see."""
        return self.design != self.published_design


class Domain(Base):
    """A web address that shows a business's site: its free subdomain or its own domain."""

    __tablename__ = "domains"

    id: Mapped[uuid.UUID] = _id()
    business_id: Mapped[uuid.UUID] = _business_fk()
    hostname: Mapped[str] = mapped_column(String(253), unique=True, nullable=False)  # lowercase
    kind: Mapped[str] = mapped_column(String(20), nullable=False)  # "subdomain" or "custom"
    verified: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    is_primary: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    # Registered with the business's Stripe account, so Apple Pay / Google Pay show at checkout.
    wallets_ready: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    # Custom domains: proven with a TXT record at _kiki-verify.<hostname>
    verify_token: Mapped[str | None] = mapped_column(String(40))
    checked_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    problem: Mapped[str | None] = mapped_column(String(300))
    verified_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    # Vercel's ownership records for a connected domain
    verification: Mapped[list[dict[str, Any]] | None] = mapped_column(JSON)
    created_at: Mapped[datetime] = _created()


class Customer(Base):
    """A shopper's account at ONE business. The same email at two stores is two separate
    customers, and a store can only ever see its own (row-level security)."""

    __tablename__ = "customers"
    __table_args__ = (UniqueConstraint("business_id", "email"),)

    id: Mapped[uuid.UUID] = _id()
    business_id: Mapped[uuid.UUID] = _business_fk()
    email: Mapped[str] = mapped_column(String(320), nullable=False)  # stored lowercase
    firebase_uid: Mapped[str | None] = mapped_column(String(128))
    display_name: Mapped[str] = mapped_column(String(120), nullable=False)
    created_at: Mapped[datetime] = _created()


class Product(Base):
    """Something a store sells. Prices are whole cents, so money never has rounding errors."""

    __tablename__ = "products"

    id: Mapped[uuid.UUID] = _id()
    business_id: Mapped[uuid.UUID] = _business_fk()
    name: Mapped[str] = mapped_column(String(200), nullable=False)
    description: Mapped[str] = mapped_column(String(5000), nullable=False, default="")
    price_cents: Mapped[int] = mapped_column(Integer, nullable=False)
    images: Mapped[list[str]] = mapped_column(JSONB, nullable=False, default=list)
    # e.g. [{"name": "Size", "values": ["S", "M"]}]. With options, stock lives on each variant.
    options: Mapped[list[dict[str, Any]]] = mapped_column(JSONB, nullable=False, default=list)
    category: Mapped[str | None] = mapped_column(String(80))
    stock: Mapped[int | None] = mapped_column(Integer)  # None = unlimited
    sku: Mapped[str | None] = mapped_column(String(64))  # the business's own code
    barcode: Mapped[str | None] = mapped_column(String(64))  # UPC/EAN printed on it, for scanning
    sell_online: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True)  # on the website
    sell_in_store: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True)  # at the Register
    taxable: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True)  # e.g. some groceries are not
    status: Mapped[str] = mapped_column(String(20), nullable=False, default="active")  # active | draft
    created_at: Mapped[datetime] = _created()
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now(), nullable=False
    )


class ProductVariant(Base):
    """One combination of a product's options, e.g. Size M + Color Blue, with its own stock
    and (optionally) its own price."""

    __tablename__ = "product_variants"

    id: Mapped[uuid.UUID] = _id()
    business_id: Mapped[uuid.UUID] = _business_fk()
    product_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("products.id", ondelete="CASCADE"), index=True, nullable=False
    )
    values: Mapped[list[str]] = mapped_column(JSONB, nullable=False)
    price_cents: Mapped[int | None] = mapped_column(Integer)  # None = the product's price
    stock: Mapped[int | None] = mapped_column(Integer)  # None = unlimited
    sku: Mapped[str | None] = mapped_column(String(64))
    barcode: Mapped[str | None] = mapped_column(String(64))
    position: Mapped[int] = mapped_column(Integer, nullable=False, default=0)

    @property
    def label(self) -> str:
        return " / ".join(self.values)


class Sale(Base):
    """A percentage off. Without a code it applies automatically (shown on the store);
    with a code, customers enter it at checkout."""

    __tablename__ = "sales"

    id: Mapped[uuid.UUID] = _id()
    business_id: Mapped[uuid.UUID] = _business_fk()
    name: Mapped[str] = mapped_column(String(120), nullable=False)
    percent_off: Mapped[int] = mapped_column(Integer, nullable=False)
    code: Mapped[str | None] = mapped_column(String(40))  # stored uppercase
    product_ids: Mapped[list[uuid.UUID] | None] = mapped_column(ARRAY(UUID(as_uuid=True)))  # None = everything
    applies_to: Mapped[list[str]] = mapped_column(ARRAY(String(10)), nullable=False, default=lambda: ["products"])  # products | bookings | tickets | rentals
    starts_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    ends_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    active: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True)
    created_at: Mapped[datetime] = _created()


class Order(Base):
    __tablename__ = "orders"
    __table_args__ = (UniqueConstraint("business_id", "number"),)

    id: Mapped[uuid.UUID] = _id()
    business_id: Mapped[uuid.UUID] = _business_fk()
    number: Mapped[int] = mapped_column(Integer, nullable=False)  # 1001, 1002... per store
    customer_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), ForeignKey("customers.id", ondelete="SET NULL"), index=True
    )
    email: Mapped[str] = mapped_column(String(320), nullable=False)
    name: Mapped[str] = mapped_column(String(120), nullable=False)
    shipping_address: Mapped[dict[str, Any]] = mapped_column(JSONB, nullable=False)
    status: Mapped[str] = mapped_column(String(20), nullable=False)  # paid | fulfilled (shipped) | delivered | cancelled
    subtotal_cents: Mapped[int] = mapped_column(Integer, nullable=False)
    discount_cents: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    total_cents: Mapped[int] = mapped_column(Integer, nullable=False)
    discount_code: Mapped[str | None] = mapped_column(String(40))
    payment_ref: Mapped[str | None] = mapped_column(String(200))
    gift_card_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("gift_cards.id", ondelete="SET NULL"))
    gift_cents: Mapped[int] = mapped_column(Integer, nullable=False, default=0)  # paid with a gift card
    source: Mapped[str] = mapped_column(String(6), nullable=False, default="online")  # online | pos
    delivery: Mapped[str] = mapped_column(String(6), nullable=False, default="ship")  # ship | pickup (online orders)
    shipping_cents: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    pay_method: Mapped[str | None] = mapped_column(String(8))  # card | reader | phone | cash | gift
    tip_cents: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    sold_by: Mapped[str | None] = mapped_column(String(320))
    pay_key: Mapped[str | None] = mapped_column(String(40))
    reader_id: Mapped[str | None] = mapped_column(String(64))
    signature_png: Mapped[str | None] = mapped_column(Text)  # signed on the customer screen
    card_label: Mapped[str | None] = mapped_column(String(40))  # which card paid, e.g. "Visa •••• 4242"
    refunded_cents: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    utm_source: Mapped[str | None] = mapped_column(String(40))  # where the shopper came from
    utm_campaign: Mapped[str | None] = mapped_column(String(60))
    carrier: Mapped[str | None] = mapped_column(String(20))  # usps | ups | fedex | dhl | other
    tracking_number: Mapped[str | None] = mapped_column(String(40))
    tracking_link: Mapped[str | None] = mapped_column(String(2000))  # only for "other" carriers
    shipped_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    delivered_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    tax_cents: Mapped[int] = mapped_column(Integer, nullable=False, default=0)  # sales tax charged (included in the total)
    created_at: Mapped[datetime] = _created()


class OrderItem(Base):
    """A line on an order. Name and price are copied, so later edits never change past orders."""

    __tablename__ = "order_items"

    id: Mapped[uuid.UUID] = _id()
    business_id: Mapped[uuid.UUID] = _business_fk()
    order_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("orders.id", ondelete="CASCADE"), index=True, nullable=False
    )
    product_id: Mapped[uuid.UUID | None] = mapped_column(UUID(as_uuid=True), ForeignKey("products.id", ondelete="SET NULL"))
    variant_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), ForeignKey("product_variants.id", ondelete="SET NULL")
    )
    booking_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("bookings.id", ondelete="SET NULL"))  # a Register sale paying for a booking
    name: Mapped[str] = mapped_column(String(200), nullable=False)
    variant_label: Mapped[str | None] = mapped_column(String(200))  # "M / Blue"
    unit_price_cents: Mapped[int] = mapped_column(Integer, nullable=False)
    quantity: Mapped[int] = mapped_column(Integer, nullable=False)


class TimeEntry(Base):
    """One shift on the time clock: punched in, and (once finished) punched out."""

    __tablename__ = "time_entries"

    id: Mapped[uuid.UUID] = _id()
    business_id: Mapped[uuid.UUID] = _business_fk()
    user_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("users.id", ondelete="CASCADE"), index=True, nullable=False
    )
    clock_in: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    clock_out: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))  # None = still on the clock
    note: Mapped[str | None] = mapped_column(String(300))
    edited_by: Mapped[uuid.UUID | None] = mapped_column(UUID(as_uuid=True), ForeignKey("users.id", ondelete="SET NULL"))
    edited_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    created_at: Mapped[datetime] = _created()


class Campaign(Base):
    """A marketing campaign (an Instagram ad, a TikTok post, a newsletter...) and its tracked link."""

    __tablename__ = "campaigns"
    __table_args__ = (UniqueConstraint("business_id", "code"),)

    id: Mapped[uuid.UUID] = _id()
    business_id: Mapped[uuid.UUID] = _business_fk()
    name: Mapped[str] = mapped_column(String(120), nullable=False)
    platform: Mapped[str] = mapped_column(String(20), nullable=False)
    code: Mapped[str] = mapped_column(String(60), nullable=False)
    landing_path: Mapped[str] = mapped_column(String(200), nullable=False, default="/")
    spend_cents: Mapped[int | None] = mapped_column(Integer)
    starts_on: Mapped[date | None] = mapped_column(Date)
    ends_on: Mapped[date | None] = mapped_column(Date)
    notes: Mapped[str | None] = mapped_column(String(1000))
    created_at: Mapped[datetime] = _created()


class MarketingVisit(Base):
    """How many visits a store got from one source and campaign on one day."""

    __tablename__ = "marketing_visits"

    business_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("businesses.id", ondelete="CASCADE"), primary_key=True
    )
    day: Mapped[date] = mapped_column(Date, primary_key=True)
    source: Mapped[str] = mapped_column(String(40), primary_key=True)
    campaign: Mapped[str] = mapped_column(String(60), primary_key=True)
    visits: Mapped[int] = mapped_column(Integer, nullable=False, default=0)


class Service(Base):
    """Something customers book: a haircut, a massage, a city tour, a yoga class."""

    __tablename__ = "services"

    id: Mapped[uuid.UUID] = _id()
    business_id: Mapped[uuid.UUID] = _business_fk()
    name: Mapped[str] = mapped_column(String(120), nullable=False)
    description: Mapped[str] = mapped_column(String(2000), nullable=False, default="")
    duration_minutes: Mapped[int] = mapped_column(Integer, nullable=False)
    buffer_minutes: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    price_cents: Mapped[int] = mapped_column(Integer, nullable=False)
    capacity: Mapped[int] = mapped_column(Integer, nullable=False, default=1)
    staff_ids: Mapped[list[uuid.UUID] | None] = mapped_column(ARRAY(UUID(as_uuid=True)))
    active: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True)
    kind: Mapped[str] = mapped_column(String(10), nullable=False, default="service")  # service | table
    max_party: Mapped[int | None] = mapped_column(Integer)  # tables: the biggest group that can book online
    # Classes on a timetable: [{"weekday": 0-6, "start": "18:00", "instructor_id": uuid | None}]; empty = any free time
    class_times: Mapped[list[dict[str, Any]]] = mapped_column(JSONB, nullable=False, default=list)
    pay_mode: Mapped[str] = mapped_column(String(8), nullable=False, default="visit")  # visit | deposit | full (online; app/booking_pay.py)
    deposit_cents: Mapped[int] = mapped_column(Integer, nullable=False, default=0)  # per person, for "deposit"
    add_ons: Mapped[list[dict[str, Any]]] = mapped_column(JSONB, nullable=False, default=list)  # [{name, price_cents, minutes}] (app/scheduling.py)
    room_ids: Mapped[list[uuid.UUID] | None] = mapped_column(ARRAY(UUID(as_uuid=True)))  # needs any one of these rooms; None = no room
    staff_needed: Mapped[int] = mapped_column(Integer, nullable=False, default=1)  # 2 = side by side (a couples massage), for 2 people
    size_options: Mapped[list[dict[str, Any]]] = mapped_column(JSONB, nullable=False, default=list)  # [{size, price_cents, minutes}] by pet size
    at_customer: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)  # done at the customer's address (home services)
    included_guests: Mapped[int | None] = mapped_column(Integer)  # a party: this many guests at the price (None = not a party)
    extra_guest_cents: Mapped[int] = mapped_column(Integer, nullable=False, default=0)  # each guest over that
    max_guests: Mapped[int | None] = mapped_column(Integer)
    created_at: Mapped[datetime] = _created()


class EmailSubscriber(Base):
    """Someone who opted in to a business's emails (never added without asking)."""

    __tablename__ = "email_subscribers"

    business_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), ForeignKey("businesses.id", ondelete="CASCADE"), primary_key=True)
    email: Mapped[str] = mapped_column(String(320), primary_key=True)  # lowercase
    name: Mapped[str | None] = mapped_column(String(120))
    status: Mapped[str] = mapped_column(String(12), nullable=False, default="subscribed")  # subscribed | unsubscribed
    source: Mapped[str] = mapped_column(String(12), nullable=False)  # footer | site | account
    token: Mapped[str] = mapped_column(String(40), nullable=False, unique=True)  # for the unsubscribe link
    created_at: Mapped[datetime] = _created()
    unsubscribed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))


class Newsletter(Base):
    """An email a business sends to its subscribers (all, or one customer tag)."""

    __tablename__ = "newsletters"

    id: Mapped[uuid.UUID] = _id()
    business_id: Mapped[uuid.UUID] = _business_fk()
    subject: Mapped[str] = mapped_column(String(150), nullable=False)
    body: Mapped[str] = mapped_column(Text, nullable=False)
    button_label: Mapped[str | None] = mapped_column(String(40))
    button_path: Mapped[str | None] = mapped_column(String(200))  # on the store, e.g. /events
    tag: Mapped[str | None] = mapped_column(String(30))
    status: Mapped[str] = mapped_column(String(8), nullable=False, default="draft")  # draft | sent
    recipients: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    sent_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    sent_by: Mapped[str | None] = mapped_column(String(320))
    created_at: Mapped[datetime] = _created()


class StaffHours(Base):
    """One period a team member works on one weekday (their own hours; none = the business's)."""

    __tablename__ = "staff_hours"

    id: Mapped[uuid.UUID] = _id()
    business_id: Mapped[uuid.UUID] = _business_fk()
    user_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), ForeignKey("users.id", ondelete="CASCADE"), nullable=False)
    weekday: Mapped[int] = mapped_column(Integer, nullable=False)  # 0 = Monday
    opens: Mapped[time] = mapped_column(Time, nullable=False)
    closes: Mapped[time] = mapped_column(Time, nullable=False)  # at or before opens = past midnight


class StaffTimeOff(Base):
    """Time a team member is away (holiday, sick, an appointment): no bookings with them then."""

    __tablename__ = "staff_time_off"

    id: Mapped[uuid.UUID] = _id()
    business_id: Mapped[uuid.UUID] = _business_fk()
    user_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), ForeignKey("users.id", ondelete="CASCADE"), nullable=False)
    starts_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    ends_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    reason: Mapped[str | None] = mapped_column(String(120))
    created_by: Mapped[str | None] = mapped_column(String(320))
    created_at: Mapped[datetime] = _created()


class LoyaltyEntry(Base):
    """Stamps/points a customer earned (once per sale), turned into a reward, or adjusted by the team."""

    __tablename__ = "loyalty_entries"
    __table_args__ = (UniqueConstraint("business_id", "source_kind", "source_id", name="loyalty_once_per_sale"),)

    id: Mapped[uuid.UUID] = _id()
    business_id: Mapped[uuid.UUID] = _business_fk()
    email: Mapped[str] = mapped_column(String(320), nullable=False)
    points: Mapped[int] = mapped_column(Integer, nullable=False)
    kind: Mapped[str] = mapped_column(String(8), nullable=False)  # earn | reward | adjust
    source_kind: Mapped[str | None] = mapped_column(String(10))
    source_id: Mapped[uuid.UUID | None] = mapped_column(UUID(as_uuid=True))
    label: Mapped[str] = mapped_column(String(200), nullable=False)
    gift_card_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("gift_cards.id", ondelete="SET NULL"))
    created_by: Mapped[str | None] = mapped_column(String(320))
    created_at: Mapped[datetime] = _created()


class CheckoutCart(Base):
    """A cart saved once a shopper entered their email at checkout (for one reminder if they leave)."""

    __tablename__ = "checkout_carts"

    id: Mapped[uuid.UUID] = _id()
    business_id: Mapped[uuid.UUID] = _business_fk()
    email: Mapped[str] = mapped_column(String(320), nullable=False)
    name: Mapped[str | None] = mapped_column(String(120))
    items: Mapped[list[dict[str, Any]]] = mapped_column(JSONB, nullable=False)
    code: Mapped[str | None] = mapped_column(String(40))
    total_cents: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    token: Mapped[str] = mapped_column(String(40), nullable=False, unique=True)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now(), nullable=False)
    reminded_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    order_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("orders.id", ondelete="SET NULL"))
    recovered: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    opted_out: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    created_at: Mapped[datetime] = _created()


class StockAlert(Base):
    """A shopper waiting for a sold-out product (or size/color) to come back."""

    __tablename__ = "stock_alerts"

    id: Mapped[uuid.UUID] = _id()
    business_id: Mapped[uuid.UUID] = _business_fk()
    product_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("products.id", ondelete="CASCADE"), nullable=False)
    variant_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("product_variants.id", ondelete="CASCADE"))
    email: Mapped[str] = mapped_column(String(320), nullable=False)
    notified_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    created_at: Mapped[datetime] = _created()


class MemberVisit(Base):
    """A member checked in at the front desk."""

    __tablename__ = "member_visits"

    id: Mapped[uuid.UUID] = _id()
    business_id: Mapped[uuid.UUID] = _business_fk()
    member_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("members.id", ondelete="CASCADE"), nullable=False)
    checked_in_at: Mapped[datetime] = _created()
    by_email: Mapped[str | None] = mapped_column(String(320))
    override: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)  # let in although not active


class CustomerNote(Base):
    """The team's private notes and tags about one customer (by email, so guests count too)."""

    __tablename__ = "customer_notes"

    business_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), ForeignKey("businesses.id", ondelete="CASCADE"), primary_key=True)
    email: Mapped[str] = mapped_column(String(320), primary_key=True)
    notes: Mapped[str] = mapped_column(Text, nullable=False, default="")
    tags: Mapped[list[str]] = mapped_column(ARRAY(String(30)), nullable=False, default=list)
    updated_by: Mapped[str | None] = mapped_column(String(320))
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now(), onupdate=func.now(), nullable=False)


class ClassCancellation(Base):
    """One session of a timetabled class that isn't happening."""

    __tablename__ = "class_cancellations"
    __table_args__ = (UniqueConstraint("service_id", "starts_at"),)

    id: Mapped[uuid.UUID] = _id()
    business_id: Mapped[uuid.UUID] = _business_fk()
    service_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("services.id", ondelete="CASCADE"), nullable=False)
    starts_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    reason: Mapped[str | None] = mapped_column(String(300))
    by_email: Mapped[str | None] = mapped_column(String(320))
    created_at: Mapped[datetime] = _created()


class OpeningHours(Base):
    """One open period on one weekday (a day can have several, e.g. a lunch break)."""

    __tablename__ = "opening_hours"

    id: Mapped[uuid.UUID] = _id()
    business_id: Mapped[uuid.UUID] = _business_fk()
    weekday: Mapped[int] = mapped_column(Integer, nullable=False)  # 0 = Monday
    opens: Mapped[time] = mapped_column(Time, nullable=False)
    closes: Mapped[time] = mapped_column(Time, nullable=False)
    scope: Mapped[str] = mapped_column(String(16), nullable=False, default="")  # "" = shared; or a module with its own hours


class Closure(Base):
    """A day the business is closed (a holiday, time off)."""

    __tablename__ = "closures"

    business_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("businesses.id", ondelete="CASCADE"), primary_key=True
    )
    day: Mapped[date] = mapped_column(Date, primary_key=True)
    reason: Mapped[str | None] = mapped_column(String(120))


class Booking(Base):
    __tablename__ = "bookings"

    id: Mapped[uuid.UUID] = _id()
    business_id: Mapped[uuid.UUID] = _business_fk()
    service_id: Mapped[uuid.UUID | None] = mapped_column(UUID(as_uuid=True), ForeignKey("services.id", ondelete="SET NULL"))
    service_name: Mapped[str] = mapped_column(String(120), nullable=False)
    staff_user_id: Mapped[uuid.UUID | None] = mapped_column(UUID(as_uuid=True), ForeignKey("users.id", ondelete="SET NULL"))
    customer_id: Mapped[uuid.UUID | None] = mapped_column(UUID(as_uuid=True), ForeignKey("customers.id", ondelete="SET NULL"))
    name: Mapped[str] = mapped_column(String(120), nullable=False)
    email: Mapped[str] = mapped_column(String(320), nullable=False)
    phone: Mapped[str | None] = mapped_column(String(40))
    notes: Mapped[str | None] = mapped_column(String(1000))
    party_size: Mapped[int] = mapped_column(Integer, nullable=False, default=1)
    starts_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    ends_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    blocked_until: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    price_cents: Mapped[int] = mapped_column(Integer, nullable=False)
    add_ons: Mapped[list[dict[str, Any]]] = mapped_column(JSONB, nullable=False, default=list)  # chosen add-ons (in the price and the length)
    room_id: Mapped[uuid.UUID | None] = mapped_column(UUID(as_uuid=True), ForeignKey("rooms.id", ondelete="SET NULL"))
    extra_staff_ids: Mapped[list[uuid.UUID]] = mapped_column(ARRAY(UUID(as_uuid=True)), nullable=False, default=list)  # side by side: the others working
    profile_id: Mapped[uuid.UUID | None] = mapped_column(UUID(as_uuid=True), ForeignKey("profiles.id", ondelete="SET NULL"))  # the pet, vehicle, child...
    size: Mapped[str | None] = mapped_column(String(40))  # the pet size it was priced for
    job_status: Mapped[str | None] = mapped_column(String(40))  # job tracking: the step it's at (app/jobs.py)
    track_token: Mapped[str | None] = mapped_column(String(40), unique=True)  # the customer's tracking link
    address: Mapped[str | None] = mapped_column(String(300))  # visits at the customer's: where
    zip: Mapped[str | None] = mapped_column(String(10))
    guests: Mapped[int | None] = mapped_column(Integer)  # parties: how many are coming
    photos: Mapped[list[dict[str, Any]]] = mapped_column(JSONB, nullable=False, default=list)  # the team's job photos: [{url, caption, at}]
    status: Mapped[str] = mapped_column(String(20), nullable=False, default="confirmed")
    sms_ok: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)  # agreed to text reminders
    pack_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("packs.id", ondelete="SET NULL"))
    pack_credits: Mapped[int] = mapped_column(Integer, nullable=False, default=0)  # paid with class pack credits
    paid_cents: Mapped[int] = mapped_column(Integer, nullable=False, default=0)  # paid online (a deposit or in full)
    refunded_cents: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    payment_ref: Mapped[str | None] = mapped_column(String(200))
    card_label: Mapped[str | None] = mapped_column(String(40))
    discount_code: Mapped[str | None] = mapped_column(String(40))  # a discount code used (app/pricing.py)
    discount_cents: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    visit_paid_cents: Mapped[int] = mapped_column(Integer, nullable=False, default=0)  # taken at the visit (check out)
    tip_cents: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    visit_method: Mapped[str | None] = mapped_column(String(8))  # cash | card (any card machine) | other
    visit_ref: Mapped[str | None] = mapped_column(String(60))
    checked_out_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    checked_out_by: Mapped[str | None] = mapped_column(String(320))
    settled_order_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("orders.id", ondelete="SET NULL"))  # checked out at the Register
    series_id: Mapped[uuid.UUID | None] = mapped_column(UUID(as_uuid=True))  # repeating bookings made together (team bookings)
    created_at: Mapped[datetime] = _created()


class StaffProfile(Base):
    """How a team member appears to customers: name, title, photo, bio, specialties."""

    __tablename__ = "staff_profiles"

    business_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("businesses.id", ondelete="CASCADE"), primary_key=True
    )
    user_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), ForeignKey("users.id", ondelete="CASCADE"), primary_key=True)
    public_name: Mapped[str | None] = mapped_column(String(60))
    title: Mapped[str | None] = mapped_column(String(80))
    bio: Mapped[str] = mapped_column(String(1500), nullable=False, default="")
    photo_url: Mapped[str | None] = mapped_column(String(2000))
    specialties: Mapped[list[str]] = mapped_column(ARRAY(String(40)), nullable=False, default=list)
    visible: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True)
    position: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now(), nullable=False
    )


class MenuSection(Base):
    __tablename__ = "menu_sections"

    id: Mapped[uuid.UUID] = _id()
    business_id: Mapped[uuid.UUID] = _business_fk()
    name: Mapped[str] = mapped_column(String(80), nullable=False)
    description: Mapped[str | None] = mapped_column(String(300))
    position: Mapped[int] = mapped_column(Integer, nullable=False, default=0)


class MenuItem(Base):
    __tablename__ = "menu_items"

    id: Mapped[uuid.UUID] = _id()
    business_id: Mapped[uuid.UUID] = _business_fk()
    section_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("menu_sections.id", ondelete="CASCADE"), index=True, nullable=False
    )
    name: Mapped[str] = mapped_column(String(120), nullable=False)
    description: Mapped[str] = mapped_column(String(1000), nullable=False, default="")
    price_cents: Mapped[int] = mapped_column(Integer, nullable=False)
    image_url: Mapped[str | None] = mapped_column(String(2000))
    tags: Mapped[list[str]] = mapped_column(ARRAY(String(20)), nullable=False, default=list)
    choices: Mapped[list[dict[str, Any]]] = mapped_column(JSONB, nullable=False, default=list)
    sold_out: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    position: Mapped[int] = mapped_column(Integer, nullable=False, default=0)


class FoodOrder(Base):
    """A pickup or delivery order from a restaurant's menu."""

    __tablename__ = "food_orders"
    __table_args__ = (UniqueConstraint("business_id", "number"),)

    id: Mapped[uuid.UUID] = _id()
    business_id: Mapped[uuid.UUID] = _business_fk()
    number: Mapped[int] = mapped_column(Integer, nullable=False)
    access_key: Mapped[str] = mapped_column(String(40), nullable=False)
    customer_id: Mapped[uuid.UUID | None] = mapped_column(UUID(as_uuid=True), ForeignKey("customers.id", ondelete="SET NULL"))
    kind: Mapped[str] = mapped_column(String(10), nullable=False)  # pickup | delivery | table
    name: Mapped[str] = mapped_column(String(120), nullable=False)
    email: Mapped[str] = mapped_column(String(320), nullable=False)
    phone: Mapped[str] = mapped_column(String(40), nullable=False)
    table_label: Mapped[str | None] = mapped_column(String(20))  # ordered from this table's QR code
    address: Mapped[dict[str, Any] | None] = mapped_column(JSONB)
    notes: Mapped[str | None] = mapped_column(String(500))
    scheduled_for: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    status: Mapped[str] = mapped_column(String(20), nullable=False)
    subtotal_cents: Mapped[int] = mapped_column(Integer, nullable=False)
    delivery_fee_cents: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    tip_cents: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    total_cents: Mapped[int] = mapped_column(Integer, nullable=False)
    payment_ref: Mapped[str | None] = mapped_column(String(200))
    gift_card_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("gift_cards.id", ondelete="SET NULL"))
    gift_cents: Mapped[int] = mapped_column(Integer, nullable=False, default=0)  # paid with a gift card
    source: Mapped[str] = mapped_column(String(20), nullable=False, default="online")  # online | uber_eats | doordash
    external_id: Mapped[str | None] = mapped_column(String(100))
    courier_provider: Mapped[str | None] = mapped_column(String(10))
    courier_ref: Mapped[str | None] = mapped_column(String(100))
    courier_status: Mapped[str | None] = mapped_column(String(20))
    courier_fee_cents: Mapped[int | None] = mapped_column(Integer)
    courier_tracking_url: Mapped[str | None] = mapped_column(String(2000))
    courier_name: Mapped[str | None] = mapped_column(String(60))
    courier_eta: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    courier_requested_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    card_label: Mapped[str | None] = mapped_column(String(40))  # which card paid, e.g. "Visa •••• 4242"
    tax_cents: Mapped[int] = mapped_column(Integer, nullable=False, default=0)  # sales tax charged (included in the total)
    created_at: Mapped[datetime] = _created()
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now(), nullable=False
    )


class FoodOrderItem(Base):
    __tablename__ = "food_order_items"

    id: Mapped[uuid.UUID] = _id()
    business_id: Mapped[uuid.UUID] = _business_fk()
    order_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("food_orders.id", ondelete="CASCADE"), index=True, nullable=False
    )
    item_id: Mapped[uuid.UUID | None] = mapped_column(UUID(as_uuid=True), ForeignKey("menu_items.id", ondelete="SET NULL"))
    name: Mapped[str] = mapped_column(String(120), nullable=False)
    choices: Mapped[list[dict[str, Any]]] = mapped_column(JSONB, nullable=False, default=list)
    notes: Mapped[str | None] = mapped_column(String(200))
    unit_price_cents: Mapped[int] = mapped_column(Integer, nullable=False)
    quantity: Mapped[int] = mapped_column(Integer, nullable=False)


class Property(Base):
    """A home or space listed for sale or rent."""

    __tablename__ = "properties"

    id: Mapped[uuid.UUID] = _id()
    business_id: Mapped[uuid.UUID] = _business_fk()
    title: Mapped[str] = mapped_column(String(160), nullable=False)
    listing_type: Mapped[str] = mapped_column(String(10), nullable=False)
    status: Mapped[str] = mapped_column(String(12), nullable=False)
    property_type: Mapped[str] = mapped_column(String(20), nullable=False)
    price_cents: Mapped[int] = mapped_column(BigInteger, nullable=False)
    address: Mapped[dict[str, Any]] = mapped_column(JSONB, nullable=False)
    show_address: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True)
    city: Mapped[str] = mapped_column(String(100), nullable=False)
    bedrooms: Mapped[int | None] = mapped_column(Integer)
    bathrooms: Mapped[Decimal | None] = mapped_column(Numeric(3, 1))
    area_sqft: Mapped[int | None] = mapped_column(Integer)
    lot_sqft: Mapped[int | None] = mapped_column(Integer)
    year_built: Mapped[int | None] = mapped_column(Integer)
    parking: Mapped[int | None] = mapped_column(Integer)
    features: Mapped[list[str]] = mapped_column(ARRAY(String(40)), nullable=False, default=list)
    description: Mapped[str] = mapped_column(String(8000), nullable=False, default="")
    images: Mapped[list[str]] = mapped_column(JSONB, nullable=False, default=list)
    tour_url: Mapped[str | None] = mapped_column(String(2000))
    open_houses: Mapped[list[dict[str, Any]]] = mapped_column(JSONB, nullable=False, default=list)
    agent_id: Mapped[uuid.UUID | None] = mapped_column(UUID(as_uuid=True), ForeignKey("users.id", ondelete="SET NULL"))
    created_at: Mapped[datetime] = _created()
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now(), nullable=False
    )


class Inquiry(Base):
    """A lead: someone asking about a property or requesting a showing."""

    __tablename__ = "inquiries"

    id: Mapped[uuid.UUID] = _id()
    business_id: Mapped[uuid.UUID] = _business_fk()
    property_id: Mapped[uuid.UUID | None] = mapped_column(UUID(as_uuid=True), ForeignKey("properties.id", ondelete="SET NULL"))
    property_title: Mapped[str | None] = mapped_column(String(160))
    customer_id: Mapped[uuid.UUID | None] = mapped_column(UUID(as_uuid=True), ForeignKey("customers.id", ondelete="SET NULL"))
    kind: Mapped[str] = mapped_column(String(10), nullable=False)
    name: Mapped[str] = mapped_column(String(120), nullable=False)
    email: Mapped[str] = mapped_column(String(320), nullable=False)
    phone: Mapped[str | None] = mapped_column(String(40))
    message: Mapped[str] = mapped_column(String(2000), nullable=False, default="")
    preferred_times: Mapped[str | None] = mapped_column(String(300))
    status: Mapped[str] = mapped_column(String(12), nullable=False, default="new")
    agent_id: Mapped[uuid.UUID | None] = mapped_column(UUID(as_uuid=True), ForeignKey("users.id", ondelete="SET NULL"))
    notes: Mapped[str | None] = mapped_column(String(2000))
    created_at: Mapped[datetime] = _created()


class SavedProperty(Base):
    """A home a customer saved (hearted) at one agency."""

    __tablename__ = "saved_properties"

    business_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("businesses.id", ondelete="CASCADE"), primary_key=True
    )
    customer_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), ForeignKey("customers.id", ondelete="CASCADE"), primary_key=True)
    property_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), ForeignKey("properties.id", ondelete="CASCADE"), primary_key=True)
    created_at: Mapped[datetime] = _created()


class Tour(Base):
    """A tour or trip: a city walk, a boat trip, a 5-day hiking adventure."""

    __tablename__ = "tours"

    id: Mapped[uuid.UUID] = _id()
    business_id: Mapped[uuid.UUID] = _business_fk()
    name: Mapped[str] = mapped_column(String(160), nullable=False)
    summary: Mapped[str] = mapped_column(String(300), nullable=False, default="")
    description: Mapped[str] = mapped_column(String(8000), nullable=False, default="")
    itinerary: Mapped[list[dict[str, Any]]] = mapped_column(JSONB, nullable=False, default=list)
    duration_minutes: Mapped[int] = mapped_column(Integer, nullable=False)
    meeting_point: Mapped[str | None] = mapped_column(String(300))
    includes: Mapped[list[str]] = mapped_column(ARRAY(String(100)), nullable=False, default=list)
    excludes: Mapped[list[str]] = mapped_column(ARRAY(String(100)), nullable=False, default=list)
    bring: Mapped[list[str]] = mapped_column(ARRAY(String(100)), nullable=False, default=list)
    languages: Mapped[list[str]] = mapped_column(ARRAY(String(40)), nullable=False, default=list)
    difficulty: Mapped[str | None] = mapped_column(String(12))
    min_age: Mapped[int | None] = mapped_column(Integer)
    images: Mapped[list[str]] = mapped_column(JSONB, nullable=False, default=list)
    ticket_types: Mapped[list[dict[str, Any]]] = mapped_column(JSONB, nullable=False)
    max_per_order: Mapped[int] = mapped_column(Integer, nullable=False, default=10)
    cancel_hours: Mapped[int] = mapped_column(Integer, nullable=False, default=24)
    active: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True)
    # Partner-operated tours (still booked on this site): who runs it and how seats are secured
    operator_name: Mapped[str | None] = mapped_column(String(120))  # None = the business's own tour
    supplier: Mapped[str | None] = mapped_column(String(12))
    supplier_ref: Mapped[str | None] = mapped_column(String(500))  # team only
    commission_percent: Mapped[Decimal | None] = mapped_column(Numeric(5, 2))
    booking_mode: Mapped[str] = mapped_column(String(10), nullable=False, default="instant")  # instant | request | live
    confirm_hours: Mapped[int] = mapped_column(Integer, nullable=False, default=24)
    fallback_to_request: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)  # live: take requests if the operator is down
    created_at: Mapped[datetime] = _created()


class Event(Base):
    """A ticketed event: a concert, a cooking class, a workshop series, a festival."""

    __tablename__ = "events"

    id: Mapped[uuid.UUID] = _id()
    business_id: Mapped[uuid.UUID] = _business_fk()
    name: Mapped[str] = mapped_column(String(160), nullable=False)
    summary: Mapped[str] = mapped_column(String(300), nullable=False, default="")
    description: Mapped[str] = mapped_column(String(8000), nullable=False, default="")
    category: Mapped[str] = mapped_column(String(12), nullable=False, default="other")
    duration_minutes: Mapped[int] = mapped_column(Integer, nullable=False)
    venue_name: Mapped[str | None] = mapped_column(String(160))
    venue_address: Mapped[str | None] = mapped_column(String(300))
    online_url: Mapped[str | None] = mapped_column(String(500))  # only on confirmed tickets
    lineup: Mapped[list[str]] = mapped_column(ARRAY(String(120)), nullable=False, default=list)
    min_age: Mapped[int | None] = mapped_column(Integer)
    images: Mapped[list[str]] = mapped_column(JSONB, nullable=False, default=list)
    ticket_types: Mapped[list[dict[str, Any]]] = mapped_column(JSONB, nullable=False)
    max_per_order: Mapped[int] = mapped_column(Integer, nullable=False, default=10)
    cancel_hours: Mapped[int] = mapped_column(Integer, nullable=False, default=48)  # -1 = no customer cancellations
    course: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)  # a term course: enrol once for every class of a term
    active: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True)
    created_at: Mapped[datetime] = _created()


class TicketSession(Base):
    """A dated session of something ticketed: a tour's departure (or an event's date)."""

    __tablename__ = "sessions"

    id: Mapped[uuid.UUID] = _id()
    business_id: Mapped[uuid.UUID] = _business_fk()
    kind: Mapped[str] = mapped_column(String(10), nullable=False)
    parent_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), nullable=False)
    starts_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    ends_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    capacity: Mapped[int] = mapped_column(Integer, nullable=False)
    status: Mapped[str] = mapped_column(String(12), nullable=False, default="scheduled")
    note: Mapped[str | None] = mapped_column(String(300))
    term_id: Mapped[uuid.UUID | None] = mapped_column(UUID(as_uuid=True))  # a course's term: the dates added together
    created_at: Mapped[datetime] = _created()


class TicketOrder(Base):
    __tablename__ = "ticket_orders"
    __table_args__ = (UniqueConstraint("business_id", "number"),)

    id: Mapped[uuid.UUID] = _id()
    business_id: Mapped[uuid.UUID] = _business_fk()
    number: Mapped[int] = mapped_column(Integer, nullable=False)
    access_key: Mapped[str] = mapped_column(String(40), nullable=False)
    kind: Mapped[str] = mapped_column(String(10), nullable=False)
    parent_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), nullable=False)
    parent_name: Mapped[str] = mapped_column(String(160), nullable=False)
    session_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), ForeignKey("sessions.id", ondelete="CASCADE"), nullable=False)
    starts_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    customer_id: Mapped[uuid.UUID | None] = mapped_column(UUID(as_uuid=True), ForeignKey("customers.id", ondelete="SET NULL"))
    name: Mapped[str] = mapped_column(String(120), nullable=False)
    email: Mapped[str] = mapped_column(String(320), nullable=False)
    phone: Mapped[str | None] = mapped_column(String(40))
    notes: Mapped[str | None] = mapped_column(String(1000))
    lines: Mapped[list[dict[str, Any]]] = mapped_column(JSONB, nullable=False)
    quantity: Mapped[int] = mapped_column(Integer, nullable=False)
    total_cents: Mapped[int] = mapped_column(Integer, nullable=False)
    status: Mapped[str] = mapped_column(String(12), nullable=False, default="confirmed")  # requested|confirmed|declined|cancelled
    payment_ref: Mapped[str | None] = mapped_column(String(200))
    gift_card_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("gift_cards.id", ondelete="SET NULL"))
    gift_cents: Mapped[int] = mapped_column(Integer, nullable=False, default=0)  # paid with a gift card
    discount_code: Mapped[str | None] = mapped_column(String(40))  # a discount code used (app/pricing.py)
    discount_cents: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    pack_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("packs.id", ondelete="SET NULL"))
    pack_credits: Mapped[int] = mapped_column(Integer, nullable=False, default=0)  # paid with class pack credits
    confirm_by: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    supplier_confirmation: Mapped[str | None] = mapped_column(String(100))
    decided_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    decline_reason: Mapped[str | None] = mapped_column(String(300))
    payment_intent_id: Mapped[str | None] = mapped_column(String(64), unique=True)
    payment_status: Mapped[str] = mapped_column(String(12), nullable=False, default="test")
    platform_fee_cents: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    sms_ok: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)  # agreed to text reminders
    card_label: Mapped[str | None] = mapped_column(String(40))  # which card paid, e.g. "Visa •••• 4242"
    tax_cents: Mapped[int] = mapped_column(Integer, nullable=False, default=0)  # sales tax charged (included in the total)
    created_at: Mapped[datetime] = _created()


class Ticket(Base):
    """One person's ticket, with the code checked at the door or the meeting point."""

    __tablename__ = "tickets"
    __table_args__ = (UniqueConstraint("business_id", "code"),)

    id: Mapped[uuid.UUID] = _id()
    business_id: Mapped[uuid.UUID] = _business_fk()
    order_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), ForeignKey("ticket_orders.id", ondelete="CASCADE"), nullable=False)
    session_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), ForeignKey("sessions.id", ondelete="CASCADE"), nullable=False)
    type_name: Mapped[str] = mapped_column(String(60), nullable=False)
    code: Mapped[str] = mapped_column(String(12), nullable=False)
    checked_in_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))


class PartnerTour(Base):
    """Another operator's tour the agency resells (via FareHarbor, Viator or a direct link)."""

    __tablename__ = "partner_tours"

    id: Mapped[uuid.UUID] = _id()
    business_id: Mapped[uuid.UUID] = _business_fk()
    provider: Mapped[str] = mapped_column(String(12), nullable=False)
    operator_name: Mapped[str] = mapped_column(String(120), nullable=False)
    name: Mapped[str] = mapped_column(String(160), nullable=False)
    summary: Mapped[str] = mapped_column(String(300), nullable=False, default="")
    location: Mapped[str | None] = mapped_column(String(120))
    image_url: Mapped[str | None] = mapped_column(String(2000))
    price_from_cents: Mapped[int | None] = mapped_column(Integer)
    duration_minutes: Mapped[int | None] = mapped_column(Integer)
    booking_url: Mapped[str] = mapped_column(String(2000), nullable=False)
    commission_percent: Mapped[Decimal | None] = mapped_column(Numeric(5, 2))
    active: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True)
    position: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    created_at: Mapped[datetime] = _created()


class PartnerClick(Base):
    __tablename__ = "partner_clicks"

    business_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), ForeignKey("businesses.id", ondelete="CASCADE"), primary_key=True)
    partner_tour_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), ForeignKey("partner_tours.id", ondelete="CASCADE"), primary_key=True)
    day: Mapped[date] = mapped_column(Date, primary_key=True)
    clicks: Mapped[int] = mapped_column(Integer, nullable=False, default=0)


class PartnerBooking(Base):
    """A partner booking the agency was credited for: what's owed and whether it's paid."""

    __tablename__ = "partner_bookings"

    id: Mapped[uuid.UUID] = _id()
    business_id: Mapped[uuid.UUID] = _business_fk()
    partner_tour_id: Mapped[uuid.UUID | None] = mapped_column(UUID(as_uuid=True), ForeignKey("partner_tours.id", ondelete="SET NULL"))
    tour_name: Mapped[str] = mapped_column(String(160), nullable=False)
    operator_name: Mapped[str] = mapped_column(String(120), nullable=False)
    provider: Mapped[str] = mapped_column(String(12), nullable=False)
    reference: Mapped[str | None] = mapped_column(String(100))
    customer_name: Mapped[str | None] = mapped_column(String(120))
    travel_date: Mapped[date | None] = mapped_column(Date)
    travelers: Mapped[int | None] = mapped_column(Integer)
    gross_cents: Mapped[int] = mapped_column(Integer, nullable=False)
    commission_cents: Mapped[int] = mapped_column(Integer, nullable=False)
    status: Mapped[str] = mapped_column(String(10), nullable=False, default="pending")
    notes: Mapped[str | None] = mapped_column(String(1000))
    created_at: Mapped[datetime] = _created()


class MemberPlan(Base):
    """A membership plan a business sells: "Unlimited classes", "Wine club: 3 bottles a month"."""

    __tablename__ = "member_plans"

    id: Mapped[uuid.UUID] = _id()
    business_id: Mapped[uuid.UUID] = _business_fk()
    name: Mapped[str] = mapped_column(String(120), nullable=False)
    description: Mapped[str] = mapped_column(String(2000), nullable=False, default="")
    perks: Mapped[list[str]] = mapped_column(ARRAY(String(160)), nullable=False, default=list)
    price_cents: Mapped[int] = mapped_column(Integer, nullable=False)
    interval: Mapped[str] = mapped_column(String(5), nullable=False)  # month | year
    max_members: Mapped[int | None] = mapped_column(Integer)
    active: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True)
    position: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    stripe_price_id: Mapped[str | None] = mapped_column(String(64))
    created_at: Mapped[datetime] = _created()


class Member(Base):
    """A customer's membership on a plan, billed on the business's Stripe account.
    (Not `Membership`, which is a team member's role in a business.)"""

    __tablename__ = "members"
    __table_args__ = (UniqueConstraint("business_id", "number"),)

    id: Mapped[uuid.UUID] = _id()
    business_id: Mapped[uuid.UUID] = _business_fk()
    plan_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("member_plans.id", ondelete="RESTRICT"), nullable=False)
    customer_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("customers.id", ondelete="SET NULL"))
    number: Mapped[int] = mapped_column(Integer, nullable=False)
    access_key: Mapped[str] = mapped_column(String(40), nullable=False)
    name: Mapped[str] = mapped_column(String(120), nullable=False)
    email: Mapped[str] = mapped_column(String(320), nullable=False)
    status: Mapped[str] = mapped_column(String(12), nullable=False)
    price_cents: Mapped[int] = mapped_column(Integer, nullable=False)
    interval: Mapped[str] = mapped_column(String(5), nullable=False)
    renews_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    cancel_at_period_end: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    stripe_customer_id: Mapped[str | None] = mapped_column(String(64))
    stripe_subscription_id: Mapped[str | None] = mapped_column(String(64), unique=True)
    checkout_id: Mapped[str | None] = mapped_column(String(80))
    started_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    ended_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    created_at: Mapped[datetime] = _created()


class GiftCard(Base):
    """A gift card: bought on the store (or issued by the team) and spent at any checkout."""

    __tablename__ = "gift_cards"
    __table_args__ = (UniqueConstraint("business_id", "code"),)

    id: Mapped[uuid.UUID] = _id()
    business_id: Mapped[uuid.UUID] = _business_fk()
    code: Mapped[str] = mapped_column(String(19), nullable=False)
    initial_cents: Mapped[int] = mapped_column(Integer, nullable=False)
    balance_cents: Mapped[int] = mapped_column(Integer, nullable=False)
    status: Mapped[str] = mapped_column(String(10), nullable=False, default="active")  # active | disabled
    source: Mapped[str] = mapped_column(String(8), nullable=False)  # sold | issued
    purchaser_name: Mapped[str | None] = mapped_column(String(120))
    purchaser_email: Mapped[str | None] = mapped_column(String(320))
    recipient_name: Mapped[str | None] = mapped_column(String(120))
    recipient_email: Mapped[str | None] = mapped_column(String(320))
    message: Mapped[str | None] = mapped_column(String(500))
    payment_ref: Mapped[str | None] = mapped_column(String(64), unique=True)
    note: Mapped[str | None] = mapped_column(String(300))
    card_label: Mapped[str | None] = mapped_column(String(40))  # which card paid, e.g. "Visa •••• 4242"
    created_at: Mapped[datetime] = _created()


class GiftCardEntry(Base):
    """One change to a gift card's balance (the card's history)."""

    __tablename__ = "gift_card_entries"

    id: Mapped[uuid.UUID] = _id()
    business_id: Mapped[uuid.UUID] = _business_fk()
    card_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("gift_cards.id", ondelete="CASCADE"), nullable=False)
    amount_cents: Mapped[int] = mapped_column(Integer, nullable=False)
    kind: Mapped[str] = mapped_column(String(10), nullable=False)  # issue | redeem | refund | adjust
    ref: Mapped[str | None] = mapped_column(String(80))
    balance_after: Mapped[int] = mapped_column(Integer, nullable=False)
    by_email: Mapped[str | None] = mapped_column(String(320))
    created_at: Mapped[datetime] = _created()


class PackPlan(Base):
    """A class pack a business sells: "10 classes for $150, use within 6 months"."""

    __tablename__ = "pack_plans"

    id: Mapped[uuid.UUID] = _id()
    business_id: Mapped[uuid.UUID] = _business_fk()
    name: Mapped[str] = mapped_column(String(120), nullable=False)
    description: Mapped[str] = mapped_column(String(1000), nullable=False, default="")
    credits: Mapped[int] = mapped_column(Integer, nullable=False)
    price_cents: Mapped[int] = mapped_column(Integer, nullable=False)
    expires_days: Mapped[int | None] = mapped_column(Integer)
    applies_to: Mapped[list[dict[str, Any]]] = mapped_column(JSONB, nullable=False, default=list)
    active: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True)
    position: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    created_at: Mapped[datetime] = _created()


class Pack(Base):
    """One customer's class pack and the credits left on it."""

    __tablename__ = "packs"

    id: Mapped[uuid.UUID] = _id()
    business_id: Mapped[uuid.UUID] = _business_fk()
    plan_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("pack_plans.id", ondelete="SET NULL"))
    name: Mapped[str] = mapped_column(String(120), nullable=False)
    customer_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("customers.id", ondelete="SET NULL"))
    holder_name: Mapped[str] = mapped_column(String(120), nullable=False)
    holder_email: Mapped[str] = mapped_column(String(320), nullable=False)
    credits_total: Mapped[int] = mapped_column(Integer, nullable=False)
    credits_left: Mapped[int] = mapped_column(Integer, nullable=False)
    applies_to: Mapped[list[dict[str, Any]]] = mapped_column(JSONB, nullable=False)
    expires_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    price_cents: Mapped[int] = mapped_column(Integer, nullable=False)
    source: Mapped[str] = mapped_column(String(8), nullable=False)  # sold | issued
    status: Mapped[str] = mapped_column(String(10), nullable=False, default="active")  # active | disabled
    payment_ref: Mapped[str | None] = mapped_column(String(64), unique=True)
    card_label: Mapped[str | None] = mapped_column(String(40))
    platform_fee_cents: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    created_at: Mapped[datetime] = _created()


class PackEntry(Base):
    """One change to a pack's credits (the pack's history)."""

    __tablename__ = "pack_entries"

    id: Mapped[uuid.UUID] = _id()
    business_id: Mapped[uuid.UUID] = _business_fk()
    pack_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("packs.id", ondelete="CASCADE"), nullable=False)
    credits: Mapped[int] = mapped_column(Integer, nullable=False)
    kind: Mapped[str] = mapped_column(String(8), nullable=False)  # issue | use | return | adjust
    ref: Mapped[str | None] = mapped_column(String(80))
    label: Mapped[str | None] = mapped_column(String(200))
    credits_after: Mapped[int] = mapped_column(Integer, nullable=False)
    by_email: Mapped[str | None] = mapped_column(String(320))
    created_at: Mapped[datetime] = _created()


class WaitlistEntry(Base):
    """Someone waiting for a full class or a sold-out event/tour date."""

    __tablename__ = "waitlist_entries"

    id: Mapped[uuid.UUID] = _id()
    business_id: Mapped[uuid.UUID] = _business_fk()
    kind: Mapped[str] = mapped_column(String(8), nullable=False)  # class | tickets
    service_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("services.id", ondelete="CASCADE"))
    session_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("sessions.id", ondelete="CASCADE"))
    starts_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    label: Mapped[str] = mapped_column(String(200), nullable=False)
    customer_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("customers.id", ondelete="SET NULL"))
    name: Mapped[str] = mapped_column(String(120), nullable=False)
    email: Mapped[str] = mapped_column(String(320), nullable=False)
    phone: Mapped[str | None] = mapped_column(String(40))
    party_size: Mapped[int] = mapped_column(Integer, nullable=False)
    status: Mapped[str] = mapped_column(String(8), nullable=False, default="waiting")
    offered_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    offer_expires_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    token: Mapped[str] = mapped_column(String(40), nullable=False, unique=True)
    booked_ref: Mapped[str | None] = mapped_column(String(80))
    created_at: Mapped[datetime] = _created()


class ReviewRequest(Base):
    """The emailed link to review a finished purchase (one per purchase)."""

    __tablename__ = "review_requests"
    __table_args__ = (UniqueConstraint("business_id", "source_kind", "source_id"),)

    id: Mapped[uuid.UUID] = _id()
    business_id: Mapped[uuid.UUID] = _business_fk()
    source_kind: Mapped[str] = mapped_column(String(8), nullable=False)  # order | food | tickets | booking
    source_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), nullable=False)
    token: Mapped[str] = mapped_column(String(40), nullable=False, unique=True)
    name: Mapped[str] = mapped_column(String(120), nullable=False)
    email: Mapped[str] = mapped_column(String(320), nullable=False)
    subjects: Mapped[list[dict[str, Any]]] = mapped_column(JSONB, nullable=False)
    used_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    created_at: Mapped[datetime] = _created()


class Review(Base):
    """A customer's review of something they bought (only real customers can leave one)."""

    __tablename__ = "reviews"

    id: Mapped[uuid.UUID] = _id()
    business_id: Mapped[uuid.UUID] = _business_fk()
    request_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("review_requests.id", ondelete="SET NULL"))
    subject_kind: Mapped[str] = mapped_column(String(8), nullable=False)  # product | tour | event | service | business
    subject_id: Mapped[uuid.UUID | None] = mapped_column(UUID(as_uuid=True))
    subject_name: Mapped[str] = mapped_column(String(200), nullable=False)
    rating: Mapped[int] = mapped_column(Integer, nullable=False)
    body: Mapped[str] = mapped_column(String(2000), nullable=False, default="")
    display_name: Mapped[str] = mapped_column(String(60), nullable=False)
    email: Mapped[str] = mapped_column(String(320), nullable=False)
    status: Mapped[str] = mapped_column(String(9), nullable=False, default="published")  # published | hidden
    hidden_reason: Mapped[str | None] = mapped_column(String(20))
    reply: Mapped[str | None] = mapped_column(String(2000))
    replied_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    created_at: Mapped[datetime] = _created()


class Document(Base):
    """A quote or an invoice for a job (cleaning, a shoot, catering, a repair...)."""

    __tablename__ = "documents"
    __table_args__ = (UniqueConstraint("business_id", "kind", "number"),)

    id: Mapped[uuid.UUID] = _id()
    business_id: Mapped[uuid.UUID] = _business_fk()
    kind: Mapped[str] = mapped_column(String(7), nullable=False)  # quote | invoice
    number: Mapped[int] = mapped_column(Integer, nullable=False)
    access_key: Mapped[str] = mapped_column(String(40), nullable=False)
    status: Mapped[str] = mapped_column(String(9), nullable=False, default="draft")
    customer_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("customers.id", ondelete="SET NULL"))
    customer_name: Mapped[str] = mapped_column(String(120), nullable=False)
    customer_email: Mapped[str] = mapped_column(String(320), nullable=False)
    customer_phone: Mapped[str | None] = mapped_column(String(40))
    customer_address: Mapped[str | None] = mapped_column(String(300))
    title: Mapped[str] = mapped_column(String(160), nullable=False, default="")
    lines: Mapped[list[dict[str, Any]]] = mapped_column(JSONB, nullable=False)
    discount_cents: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    tax_percent: Mapped[Decimal] = mapped_column(Numeric(5, 3), nullable=False, default=0)
    subtotal_cents: Mapped[int] = mapped_column(Integer, nullable=False)
    tax_cents: Mapped[int] = mapped_column(Integer, nullable=False)
    total_cents: Mapped[int] = mapped_column(Integer, nullable=False)
    paid_cents: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    deposit_percent: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    notes: Mapped[str] = mapped_column(String(4000), nullable=False, default="")
    valid_until: Mapped[date | None] = mapped_column(Date)
    due_date: Mapped[date | None] = mapped_column(Date)
    from_quote_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("documents.id", ondelete="SET NULL"))
    signed_name: Mapped[str | None] = mapped_column(String(120))
    decline_reason: Mapped[str | None] = mapped_column(String(500))
    sent_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    viewed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    accepted_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    paid_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    reminded_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    repeat_every: Mapped[str | None] = mapped_column(String(8))  # week | 2weeks | month | quarter | year (invoices; app/documents.py)
    repeat_until: Mapped[date | None] = mapped_column(Date)
    next_issue_on: Mapped[date | None] = mapped_column(Date)
    repeat_of_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("documents.id", ondelete="SET NULL"))  # sent automatically from this one
    created_at: Mapped[datetime] = _created()


class DocumentPayment(Base):
    """Money received against a quote (its deposit) or an invoice."""

    __tablename__ = "document_payments"

    id: Mapped[uuid.UUID] = _id()
    business_id: Mapped[uuid.UUID] = _business_fk()
    document_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("documents.id", ondelete="CASCADE"), nullable=False)
    amount_cents: Mapped[int] = mapped_column(Integer, nullable=False)
    method: Mapped[str] = mapped_column(String(8), nullable=False)
    ref: Mapped[str | None] = mapped_column(String(120))
    by_email: Mapped[str | None] = mapped_column(String(320))
    card_label: Mapped[str | None] = mapped_column(String(40))  # which card paid, e.g. "Visa •••• 4242"
    created_at: Mapped[datetime] = _created()


class WaiverTemplate(Base):
    """A waiver or intake form, and which tours/events/services/plans need it."""

    __tablename__ = "waiver_templates"

    id: Mapped[uuid.UUID] = _id()
    business_id: Mapped[uuid.UUID] = _business_fk()
    name: Mapped[str] = mapped_column(String(120), nullable=False)
    kind: Mapped[str] = mapped_column(String(7), nullable=False, default="waiver")  # waiver | intake
    body: Mapped[str] = mapped_column(Text, nullable=False, default="")
    questions: Mapped[list[dict[str, Any]]] = mapped_column(JSONB, nullable=False, default=list)
    ask_age: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True)
    applies_to: Mapped[list[dict[str, Any]]] = mapped_column(JSONB, nullable=False, default=list)
    active: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True)
    version: Mapped[int] = mapped_column(Integer, nullable=False, default=1)
    created_at: Mapped[datetime] = _created()


class WaiverLink(Base):
    """The signing link for one purchase; everyone in the group signs it."""

    __tablename__ = "waiver_links"
    __table_args__ = (UniqueConstraint("business_id", "source_kind", "source_id"),)

    id: Mapped[uuid.UUID] = _id()
    business_id: Mapped[uuid.UUID] = _business_fk()
    source_kind: Mapped[str] = mapped_column(String(8), nullable=False)  # tickets | booking | member
    source_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), nullable=False)
    subject_kind: Mapped[str] = mapped_column(String(8), nullable=False)  # tour | event | service | plan
    subject_id: Mapped[uuid.UUID | None] = mapped_column(UUID(as_uuid=True))
    label: Mapped[str] = mapped_column(String(200), nullable=False)
    starts_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    needed: Mapped[int] = mapped_column(Integer, nullable=False)
    name: Mapped[str] = mapped_column(String(120), nullable=False)
    email: Mapped[str] = mapped_column(String(320), nullable=False)
    token: Mapped[str] = mapped_column(String(40), nullable=False, unique=True)
    created_at: Mapped[datetime] = _created()


class WaiverSignature(Base):
    """One participant's signed form, with a copy of exactly what they agreed to."""

    __tablename__ = "waiver_signatures"

    id: Mapped[uuid.UUID] = _id()
    business_id: Mapped[uuid.UUID] = _business_fk()
    template_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("waiver_templates.id", ondelete="SET NULL"))
    link_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("waiver_links.id", ondelete="SET NULL"))
    person_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), nullable=False)
    template_name: Mapped[str] = mapped_column(String(120), nullable=False)
    template_version: Mapped[int] = mapped_column(Integer, nullable=False)
    body: Mapped[str] = mapped_column(Text, nullable=False)
    answers: Mapped[list[dict[str, Any]]] = mapped_column(JSONB, nullable=False)
    participant_name: Mapped[str] = mapped_column(String(120), nullable=False)
    participant_email: Mapped[str | None] = mapped_column(String(320))
    participant_dob: Mapped[date | None] = mapped_column(Date)
    guardian_name: Mapped[str | None] = mapped_column(String(120))
    signed_name: Mapped[str] = mapped_column(String(120), nullable=False)
    signature_png: Mapped[str] = mapped_column(Text, nullable=False)
    ip_address: Mapped[str | None] = mapped_column(String(64))
    user_agent: Mapped[str | None] = mapped_column(String(400))
    signed_at: Mapped[datetime] = _created()


class RentalItem(Base):
    """Something rented out: kayaks by the hour, a camper by the day, a cabin by the night."""

    __tablename__ = "rental_items"

    id: Mapped[uuid.UUID] = _id()
    business_id: Mapped[uuid.UUID] = _business_fk()
    name: Mapped[str] = mapped_column(String(160), nullable=False)
    category: Mapped[str | None] = mapped_column(String(60))
    description: Mapped[str] = mapped_column(String(8000), nullable=False, default="")
    images: Mapped[list[str]] = mapped_column(JSONB, nullable=False, default=list)
    kind: Mapped[str] = mapped_column(String(10), nullable=False, default="equipment")  # equipment | boarding | lodging (words on the store)
    rate_unit: Mapped[str] = mapped_column(String(5), nullable=False)  # hour | day | night
    price_cents: Mapped[int] = mapped_column(Integer, nullable=False)
    weekend_price_cents: Mapped[int | None] = mapped_column(Integer)  # nightly items: Friday and Saturday nights
    seasons: Mapped[list[dict[str, Any]]] = mapped_column(JSONB, nullable=False, default=list)  # [{name, start "MM-DD", end "MM-DD", price_cents}]
    cleaning_fee_cents: Mapped[int] = mapped_column(Integer, nullable=False, default=0)  # once per stay, per unit
    tax_percent: Mapped[Decimal | None] = mapped_column(Numeric(6, 3))  # its own tax rate (lodging tax); None = the business's
    max_guests: Mapped[int | None] = mapped_column(Integer)  # per unit
    units: Mapped[int] = mapped_column(Integer, nullable=False)
    min_length: Mapped[int] = mapped_column(Integer, nullable=False, default=1)
    max_length: Mapped[int] = mapped_column(Integer, nullable=False, default=14)
    deposit_cents: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    pickup_time: Mapped[time] = mapped_column(Time, nullable=False, default=time(9))
    return_time: Mapped[time] = mapped_column(Time, nullable=False, default=time(17))
    buffer_minutes: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    location: Mapped[str | None] = mapped_column(String(300))
    cancel_hours: Mapped[int] = mapped_column(Integer, nullable=False, default=48)
    active: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True)
    created_at: Mapped[datetime] = _created()


class Rental(Base):
    """A rental booking: which item, how many, from when to when, and its payment."""

    __tablename__ = "rentals"
    __table_args__ = (UniqueConstraint("business_id", "number"),)

    id: Mapped[uuid.UUID] = _id()
    business_id: Mapped[uuid.UUID] = _business_fk()
    number: Mapped[int] = mapped_column(Integer, nullable=False)
    access_key: Mapped[str] = mapped_column(String(40), nullable=False)
    item_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("rental_items.id", ondelete="RESTRICT"), nullable=False)
    item_name: Mapped[str] = mapped_column(String(160), nullable=False)
    rate_unit: Mapped[str] = mapped_column(String(5), nullable=False)
    quantity: Mapped[int] = mapped_column(Integer, nullable=False)
    length: Mapped[int] = mapped_column(Integer, nullable=False)
    starts_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    ends_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    blocked_until: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    customer_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("customers.id", ondelete="SET NULL"))
    name: Mapped[str] = mapped_column(String(120), nullable=False)
    email: Mapped[str] = mapped_column(String(320), nullable=False)
    phone: Mapped[str | None] = mapped_column(String(40))
    notes: Mapped[str | None] = mapped_column(String(1000))
    total_cents: Mapped[int] = mapped_column(Integer, nullable=False)
    deposit_cents: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    status: Mapped[str] = mapped_column(String(9), nullable=False, default="confirmed")  # confirmed | out | returned | cancelled
    payment_ref: Mapped[str | None] = mapped_column(String(200))
    gift_card_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("gift_cards.id", ondelete="SET NULL"))
    gift_cents: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    discount_code: Mapped[str | None] = mapped_column(String(40))  # a discount code used (app/pricing.py)
    discount_cents: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    card_customer: Mapped[str | None] = mapped_column(String(64))
    card_method: Mapped[str | None] = mapped_column(String(64))
    damage_cents: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    damage_note: Mapped[str | None] = mapped_column(String(500))
    picked_up_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    returned_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    profile_id: Mapped[uuid.UUID | None] = mapped_column(UUID(as_uuid=True), ForeignKey("profiles.id", ondelete="SET NULL"))  # the pet boarding
    guests: Mapped[int | None] = mapped_column(Integer)  # stays: how many people
    sms_ok: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)  # agreed to text reminders
    card_label: Mapped[str | None] = mapped_column(String(40))  # which card paid, e.g. "Visa •••• 4242"
    tax_cents: Mapped[int] = mapped_column(Integer, nullable=False, default=0)  # sales tax charged (included in the total)
    created_at: Mapped[datetime] = _created()


class ReminderLog(Base):
    """A reminder that was sent (so each is sent once)."""

    __tablename__ = "reminder_log"
    __table_args__ = (UniqueConstraint("business_id", "source_kind", "source_id", "channel", "lead_hours"),)

    id: Mapped[uuid.UUID] = _id()
    business_id: Mapped[uuid.UUID] = _business_fk()
    source_kind: Mapped[str] = mapped_column(String(8), nullable=False)
    source_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), nullable=False)
    channel: Mapped[str] = mapped_column(String(5), nullable=False)
    lead_hours: Mapped[int] = mapped_column(Integer, nullable=False)
    sent_to: Mapped[str] = mapped_column(String(320), nullable=False)
    label: Mapped[str] = mapped_column(String(200), nullable=False)
    sent_at: Mapped[datetime] = _created()


class PosDisplay(Base):
    """A customer-facing screen paired to KIKI Register: shows the sale, takes the tip and signature."""

    __tablename__ = "pos_displays"

    id: Mapped[uuid.UUID] = _id()
    business_id: Mapped[uuid.UUID] = _business_fk()
    code: Mapped[str | None] = mapped_column(String(6))
    code_expires_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    token: Mapped[str | None] = mapped_column(String(48), unique=True)
    state: Mapped[dict[str, Any]] = mapped_column(JSONB, nullable=False, default=dict)
    tip_cents: Mapped[int | None] = mapped_column(Integer)
    signed: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    last_seen_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    created_at: Mapped[datetime] = _created()


class PaymentAttempt(Base):
    """A card payment that was started. Resolved when used; released if abandoned (see payments.cleanup)."""

    __tablename__ = "payment_attempts"

    id: Mapped[uuid.UUID] = _id()
    business_id: Mapped[uuid.UUID] = _business_fk()
    intent_id: Mapped[str] = mapped_column(String(64), nullable=False, unique=True)
    kind: Mapped[str] = mapped_column(String(12), nullable=False)
    amount_cents: Mapped[int] = mapped_column(Integer, nullable=False)
    resolved_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    outcome: Mapped[str | None] = mapped_column(String(10))
    created_at: Mapped[datetime] = _created()


class OrderRefund(Base):
    """A (possibly partial) refund of an order: how much went back to the card, the gift card, or by hand."""

    __tablename__ = "order_refunds"

    id: Mapped[uuid.UUID] = _id()
    business_id: Mapped[uuid.UUID] = _business_fk()
    order_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("orders.id", ondelete="CASCADE"), nullable=False)
    amount_cents: Mapped[int] = mapped_column(Integer, nullable=False)
    to_card_cents: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    to_gift_cents: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    by_hand_cents: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    reason: Mapped[str | None] = mapped_column(String(300))
    items: Mapped[list[dict[str, Any]]] = mapped_column(JSONB, nullable=False, default=list)
    by_email: Mapped[str | None] = mapped_column(String(320))
    created_at: Mapped[datetime] = _created()


class StripeAccount(Base):
    """Which business a connected Stripe account belongs to (no row-level security: ids only),
    so Stripe's notifications and the scheduled cleanup can find the business."""

    __tablename__ = "stripe_accounts"

    account_id: Mapped[str] = mapped_column(String(64), primary_key=True)
    business_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("businesses.id", ondelete="CASCADE"), nullable=False, unique=True)


# ---------- KIKI's own operations (platform-wide, no row-level security; only read through /admin) ----------

class PlatformError(Base):
    """An error the API hit or a browser reported, grouped by fingerprint while it's open."""

    __tablename__ = "platform_errors"

    id: Mapped[uuid.UUID] = _id()
    fingerprint: Mapped[str] = mapped_column(String(64), nullable=False)
    source: Mapped[str] = mapped_column(String(8), nullable=False)  # api | web
    kind: Mapped[str] = mapped_column(String(120), nullable=False)
    message: Mapped[str] = mapped_column(Text, nullable=False)
    where: Mapped[str] = mapped_column(String(300), nullable=False)
    traceback: Mapped[str | None] = mapped_column(Text)
    business_id: Mapped[uuid.UUID | None] = mapped_column(UUID(as_uuid=True))
    user_email: Mapped[str | None] = mapped_column(String(320))
    user_agent: Mapped[str | None] = mapped_column(String(300))
    count: Mapped[int] = mapped_column(Integer, nullable=False, default=1)
    first_seen: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, server_default=func.now())
    last_seen: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, server_default=func.now())
    resolved_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    resolved_by: Mapped[str | None] = mapped_column(String(320))
    note: Mapped[str | None] = mapped_column(Text)


class JobRun(Base):
    """One run of the scheduled jobs (/cron/run, or "Run now" in the admin)."""

    __tablename__ = "job_runs"

    id: Mapped[uuid.UUID] = _id()
    trigger: Mapped[str] = mapped_column(String(10), nullable=False)  # schedule | admin
    started_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, server_default=func.now())
    finished_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    results: Mapped[dict[str, Any]] = mapped_column(JSONB, nullable=False, default=dict)
    failed: Mapped[dict[str, Any]] = mapped_column(JSONB, nullable=False, default=dict)


class AdminKey(Base):
    """An API key for KIKI's own tools (e.g. a maintenance bot) to use the /admin API."""

    __tablename__ = "admin_keys"

    id: Mapped[uuid.UUID] = _id()
    name: Mapped[str] = mapped_column(String(80), nullable=False)
    prefix: Mapped[str] = mapped_column(String(16), nullable=False)
    key_hash: Mapped[str] = mapped_column(String(64), nullable=False, unique=True)
    scope: Mapped[str] = mapped_column(String(8), nullable=False)  # read | write
    created_by: Mapped[str] = mapped_column(String(320), nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, server_default=func.now())
    last_used_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    revoked_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))


class AdminAction(Base):
    """What a KIKI admin (or one of KIKI's tools with an admin key) changed."""

    __tablename__ = "admin_actions"

    id: Mapped[uuid.UUID] = _id()
    at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, server_default=func.now())
    who: Mapped[str] = mapped_column(String(320), nullable=False)
    action: Mapped[str] = mapped_column(String(40), nullable=False)
    target: Mapped[str | None] = mapped_column(String(200))
    detail: Mapped[str | None] = mapped_column(Text)


class BotTask(Base):
    """One job for the KIKI maintenance bot: look into an error and propose a fix as a pull request."""

    __tablename__ = "bot_tasks"

    id: Mapped[uuid.UUID] = _id()
    error_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("platform_errors.id", ondelete="CASCADE"))
    status: Mapped[str] = mapped_column(String(10), nullable=False, default="queued")
    instructions: Mapped[str | None] = mapped_column(Text)
    requested_by: Mapped[str] = mapped_column(String(320), nullable=False)
    requested_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, server_default=func.now())
    started_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    finished_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    session_id: Mapped[str | None] = mapped_column(String(80))
    progress: Mapped[str | None] = mapped_column(String(300))
    diagnosis: Mapped[str | None] = mapped_column(Text)
    fix_summary: Mapped[str | None] = mapped_column(Text)
    files_changed: Mapped[list[str]] = mapped_column(JSONB, nullable=False, default=list)
    tests: Mapped[str | None] = mapped_column(Text)
    confidence: Mapped[str | None] = mapped_column(String(8))
    branch: Mapped[str | None] = mapped_column(String(120))
    pr_url: Mapped[str | None] = mapped_column(String(300))
    cost_cents: Mapped[int | None] = mapped_column(Integer)
    failure: Mapped[str | None] = mapped_column(Text)


class PlatformSetting(Base):
    """KIKI-wide switches set in the admin (e.g. the bot's settings, a notice on every dashboard)."""

    __tablename__ = "platform_settings"

    key: Mapped[str] = mapped_column(String(40), primary_key=True)
    value: Mapped[Any] = mapped_column(JSONB, nullable=False)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, server_default=func.now())
    updated_by: Mapped[str | None] = mapped_column(String(320))


class SupportGrant(Base):
    """A KIKI admin looking at one business's dashboard, read-only, for a limited time (with a reason)."""

    __tablename__ = "support_grants"

    id: Mapped[uuid.UUID] = _id()
    business_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("businesses.id", ondelete="CASCADE"), nullable=False)
    user_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), nullable=False)
    reason: Mapped[str] = mapped_column(String(500), nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, server_default=func.now())
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    ended_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))


class FirewallBlock(Base):
    """An IP or range KIKI's firewall refuses (set in KIKI admin, or automatically for repeated abuse)."""

    __tablename__ = "firewall_blocks"

    id: Mapped[uuid.UUID] = _id()
    network: Mapped[str] = mapped_column(CIDR, nullable=False)
    reason: Mapped[str] = mapped_column(String(300), nullable=False)
    created_by: Mapped[str] = mapped_column(String(320), nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, server_default=func.now())
    expires_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    removed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))


class FirewallEvent(Base):
    """Requests the firewall limited or blocked, grouped per IP and rule."""

    __tablename__ = "firewall_events"

    id: Mapped[uuid.UUID] = _id()
    ip: Mapped[str] = mapped_column(INET, nullable=False)
    rule: Mapped[str] = mapped_column(String(40), nullable=False)
    path: Mapped[str] = mapped_column(String(300), nullable=False)
    business_id: Mapped[uuid.UUID | None] = mapped_column(UUID(as_uuid=True))  # a store's own rule (Advanced protection)
    count: Mapped[int] = mapped_column(Integer, nullable=False, default=1)
    first_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, server_default=func.now())
    last_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, server_default=func.now())


class DesignOrder(Base):
    """A design package KIKI's designers deliver (see app/design_orders.py)."""

    __tablename__ = "design_orders"

    id: Mapped[uuid.UUID] = _id()
    business_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("businesses.id", ondelete="CASCADE"), nullable=False)
    business_name: Mapped[str] = mapped_column(String(120), nullable=False)
    kind: Mapped[str] = mapped_column(String(10), nullable=False)
    status: Mapped[str] = mapped_column(String(12), nullable=False, default="paid")
    paid_cents: Mapped[int] = mapped_column(Integer, nullable=False)
    brief: Mapped[dict[str, Any]] = mapped_column(JSONB, nullable=False, default=dict)
    brief_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    assigned_to: Mapped[str | None] = mapped_column(String(320))
    due_on: Mapped[date | None] = mapped_column(Date)
    preview_url: Mapped[str | None] = mapped_column(String(500))
    revisions: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    internal_notes: Mapped[str | None] = mapped_column(Text)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, server_default=func.now())
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, server_default=func.now())
    delivered_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))


class DesignMessage(Base):
    __tablename__ = "design_messages"

    id: Mapped[uuid.UUID] = _id()
    order_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("design_orders.id", ondelete="CASCADE"), nullable=False)
    side: Mapped[str] = mapped_column(String(6), nullable=False)  # owner | kiki
    author: Mapped[str] = mapped_column(String(320), nullable=False)
    body: Mapped[str] = mapped_column(Text, nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, server_default=func.now())


class BusinessNote(Base):
    """KIKI's private note about a business (only KIKI admins see these)."""

    __tablename__ = "business_notes"

    id: Mapped[uuid.UUID] = _id()
    business_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("businesses.id", ondelete="CASCADE"), nullable=False)
    author: Mapped[str] = mapped_column(String(320), nullable=False)
    body: Mapped[str] = mapped_column(Text, nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, server_default=func.now())


class PlatformSnapshot(Base):
    """KIKI's totals on one day (app/platform_stats.py), for growth charts."""

    __tablename__ = "platform_snapshots"

    day: Mapped[date] = mapped_column(Date, primary_key=True)
    businesses: Mapped[int] = mapped_column(Integer, nullable=False)
    paying: Mapped[int] = mapped_column(Integer, nullable=False)
    trialing: Mapped[int] = mapped_column(Integer, nullable=False)
    suspended: Mapped[int] = mapped_column(Integer, nullable=False)
    mrr_cents: Mapped[int] = mapped_column(Integer, nullable=False)
    sales_30d_cents: Mapped[int] = mapped_column(BigInteger, nullable=False)
    by_plan: Mapped[dict[str, int]] = mapped_column(JSONB, nullable=False, default=dict)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, server_default=func.now())


class SupportTicket(Base):
    """A business asking KIKI for help (app/api/support.py)."""

    __tablename__ = "support_tickets"

    id: Mapped[uuid.UUID] = _id()
    number: Mapped[int] = mapped_column(Integer, Identity(start=1001), nullable=False, unique=True)
    business_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("businesses.id", ondelete="CASCADE"), nullable=False)
    business_name: Mapped[str] = mapped_column(String(120), nullable=False)
    requester: Mapped[str] = mapped_column(String(320), nullable=False)
    topic: Mapped[str] = mapped_column(String(12), nullable=False)
    subject: Mapped[str] = mapped_column(String(200), nullable=False)
    page: Mapped[str | None] = mapped_column(String(500))
    status: Mapped[str] = mapped_column(String(10), nullable=False, default="open")
    assigned_to: Mapped[str | None] = mapped_column(String(320))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, server_default=func.now())
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, server_default=func.now())
    closed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))


class SupportMessage(Base):
    __tablename__ = "support_messages"

    id: Mapped[uuid.UUID] = _id()
    ticket_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("support_tickets.id", ondelete="CASCADE"), nullable=False)
    side: Mapped[str] = mapped_column(String(8), nullable=False)  # business | kiki
    author: Mapped[str] = mapped_column(String(320), nullable=False)
    body: Mapped[str] = mapped_column(Text, nullable=False)
    internal: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, server_default=func.now())


class Announcement(Base):
    """An email KIKI sent to business owners (app/api/announcements.py)."""

    __tablename__ = "announcements"

    id: Mapped[uuid.UUID] = _id()
    kind: Mapped[str] = mapped_column(String(8), nullable=False)  # service | news
    subject: Mapped[str] = mapped_column(String(200), nullable=False)
    body: Mapped[str] = mapped_column(Text, nullable=False)
    audience: Mapped[dict[str, Any]] = mapped_column(JSONB, nullable=False)
    businesses: Mapped[int] = mapped_column(Integer, nullable=False)
    recipients: Mapped[int] = mapped_column(Integer, nullable=False)
    sent_by: Mapped[str] = mapped_column(String(320), nullable=False)
    sent_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, server_default=func.now())


class StoreProtection(Base):
    """A store's Advanced protection rules (Pro and Premium), read by app/firewall.py."""

    __tablename__ = "store_protection"

    business_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("businesses.id", ondelete="CASCADE"), primary_key=True)
    enabled: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True)
    blocked_ips: Mapped[list[str]] = mapped_column(JSONB, nullable=False, default=list)
    countries_mode: Mapped[str] = mapped_column(String(10), nullable=False, default="off")
    countries: Mapped[list[str]] = mapped_column(JSONB, nullable=False, default=list)
    strict_checkout: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    updated_by: Mapped[str | None] = mapped_column(String(320))
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, server_default=func.now())


class AdminMember(Base):
    """Someone on KIKI's own team and their role (app/admins.py). KIKI_ADMINS are super admins without a row."""

    __tablename__ = "admin_members"

    email: Mapped[str] = mapped_column(String(320), primary_key=True)
    role: Mapped[str] = mapped_column(String(10), nullable=False)
    added_by: Mapped[str] = mapped_column(String(320), nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, server_default=func.now())


class GuestList(Base):
    """A guest list for one event date (app/api/guest_lists.py)."""

    __tablename__ = "guest_lists"

    id: Mapped[uuid.UUID] = _id()
    business_id: Mapped[uuid.UUID] = _business_fk()
    session_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("sessions.id", ondelete="CASCADE"), nullable=False)
    name: Mapped[str] = mapped_column(String(80), nullable=False)
    promoter: Mapped[str | None] = mapped_column(String(120))
    perk: Mapped[str | None] = mapped_column(String(200))
    capacity: Mapped[int | None] = mapped_column(Integer)
    max_plus: Mapped[int] = mapped_column(Integer, nullable=False, default=1)
    closes_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    public: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True)
    share_token: Mapped[str] = mapped_column(String(40), nullable=False, unique=True)
    created_at: Mapped[datetime] = _created()


class GuestEntry(Base):
    """Someone on a guest list (and their plus-ones)."""

    __tablename__ = "guest_entries"

    id: Mapped[uuid.UUID] = _id()
    business_id: Mapped[uuid.UUID] = _business_fk()
    list_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("guest_lists.id", ondelete="CASCADE"), nullable=False)
    name: Mapped[str] = mapped_column(String(120), nullable=False)
    email: Mapped[str | None] = mapped_column(String(320))
    phone: Mapped[str | None] = mapped_column(String(40))
    plus: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    added_by: Mapped[str] = mapped_column(String(320), nullable=False)
    status: Mapped[str] = mapped_column(String(10), nullable=False, default="on_list")
    arrived: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    arrived_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    cancel_token: Mapped[str] = mapped_column(String(40), nullable=False, unique=True)
    created_at: Mapped[datetime] = _created()


class VenueRequest(Base):
    """Someone asking to hire the venue for a private event (app/api/venue_hire.py)."""

    __tablename__ = "venue_requests"

    id: Mapped[uuid.UUID] = _id()
    business_id: Mapped[uuid.UUID] = _business_fk()
    number: Mapped[int] = mapped_column(Integer, nullable=False)
    name: Mapped[str] = mapped_column(String(120), nullable=False)
    email: Mapped[str] = mapped_column(String(320), nullable=False)
    phone: Mapped[str | None] = mapped_column(String(40))
    company: Mapped[str | None] = mapped_column(String(120))
    occasion: Mapped[str] = mapped_column(String(20), nullable=False)
    event_date: Mapped[date] = mapped_column(Date, nullable=False)
    start_time: Mapped[time | None] = mapped_column(Time)
    hours: Mapped[Decimal | None] = mapped_column(Numeric(4, 1))
    guests: Mapped[int] = mapped_column(Integer, nullable=False)
    budget_cents: Mapped[int | None] = mapped_column(Integer)
    message: Mapped[str] = mapped_column(String(3000), nullable=False, default="")
    status: Mapped[str] = mapped_column(String(10), nullable=False, default="new")
    quote_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("documents.id", ondelete="SET NULL"))
    notes: Mapped[str | None] = mapped_column(String(3000))
    created_at: Mapped[datetime] = _created()


class Room(Base):
    """A treatment room, studio or bay that services can need (app/scheduling.py)."""

    __tablename__ = "rooms"

    id: Mapped[uuid.UUID] = _id()
    business_id: Mapped[uuid.UUID] = _business_fk()
    name: Mapped[str] = mapped_column(String(60), nullable=False)
    active: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True)
    position: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    created_at: Mapped[datetime] = _created()


class Profile(Base):
    """A customer's pet, vehicle, child or student, chosen when booking (app/profiles.py)."""

    __tablename__ = "profiles"

    id: Mapped[uuid.UUID] = _id()
    business_id: Mapped[uuid.UUID] = _business_fk()
    email: Mapped[str] = mapped_column(String(320), nullable=False)
    kind: Mapped[str] = mapped_column(String(10), nullable=False)
    name: Mapped[str] = mapped_column(String(120), nullable=False)
    details: Mapped[dict[str, Any]] = mapped_column(JSONB, nullable=False, default=dict)
    archived: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    created_at: Mapped[datetime] = _created()
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, server_default=func.now())


class JobUpdate(Base):
    """A step in a tracked job (a car moving to "Ready for pickup"), shown to the customer (app/jobs.py)."""

    __tablename__ = "job_updates"

    id: Mapped[uuid.UUID] = _id()
    business_id: Mapped[uuid.UUID] = _business_fk()
    booking_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("bookings.id", ondelete="CASCADE"), nullable=False)
    status: Mapped[str] = mapped_column(String(40), nullable=False)
    note: Mapped[str | None] = mapped_column(String(1000))
    by_email: Mapped[str | None] = mapped_column(String(320))
    notified: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    created_at: Mapped[datetime] = _created()


class ProgressNote(Base):
    """After a lesson: what was covered, how it went and what to practise (app/api/progress.py)."""

    __tablename__ = "progress_notes"

    id: Mapped[uuid.UUID] = _id()
    business_id: Mapped[uuid.UUID] = _business_fk()
    email: Mapped[str] = mapped_column(String(320), nullable=False)
    student: Mapped[str] = mapped_column(String(120), nullable=False)
    profile_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("profiles.id", ondelete="SET NULL"))
    booking_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("bookings.id", ondelete="SET NULL"))
    order_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("ticket_orders.id", ondelete="SET NULL"))
    lesson_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    topic: Mapped[str] = mapped_column(String(200), nullable=False, default="")
    body: Mapped[str] = mapped_column(Text, nullable=False, default="")
    homework: Mapped[str] = mapped_column(String(1000), nullable=False, default="")
    shared: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True)
    notified: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    by_email: Mapped[str | None] = mapped_column(String(320))
    created_at: Mapped[datetime] = _created()


class Gallery(Base):
    """A client's photos from a shoot, on a private link (app/api/galleries.py)."""

    __tablename__ = "galleries"

    id: Mapped[uuid.UUID] = _id()
    business_id: Mapped[uuid.UUID] = _business_fk()
    title: Mapped[str] = mapped_column(String(160), nullable=False)
    client_name: Mapped[str] = mapped_column(String(120), nullable=False)
    email: Mapped[str] = mapped_column(String(320), nullable=False)
    booking_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("bookings.id", ondelete="SET NULL"))
    token: Mapped[str] = mapped_column(String(40), nullable=False, unique=True)
    photos: Mapped[list[dict[str, Any]]] = mapped_column(JSONB, nullable=False, default=list)
    picks: Mapped[list[str]] = mapped_column(JSONB, nullable=False, default=list)
    max_picks: Mapped[int | None] = mapped_column(Integer)
    allow_download: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    message: Mapped[str] = mapped_column(String(2000), nullable=False, default="")
    expires_on: Mapped[date | None] = mapped_column(Date)
    status: Mapped[str] = mapped_column(String(10), nullable=False, default="draft")
    sent_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    picks_sent_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    created_at: Mapped[datetime] = _created()


class DesignRequest(Base):
    """A customer's idea for custom work (a tattoo design), with reference photos (app/api/design_requests.py)."""

    __tablename__ = "design_requests"
    __table_args__ = (UniqueConstraint("business_id", "number"),)

    id: Mapped[uuid.UUID] = _id()
    business_id: Mapped[uuid.UUID] = _business_fk()
    number: Mapped[int] = mapped_column(Integer, nullable=False)
    name: Mapped[str] = mapped_column(String(120), nullable=False)
    email: Mapped[str] = mapped_column(String(320), nullable=False)
    phone: Mapped[str | None] = mapped_column(String(40))
    idea: Mapped[str] = mapped_column(String(4000), nullable=False)
    placement: Mapped[str] = mapped_column(String(80), nullable=False, default="")
    size: Mapped[str] = mapped_column(String(40), nullable=False, default="")
    color: Mapped[str] = mapped_column(String(20), nullable=False, default="")
    artist: Mapped[str] = mapped_column(String(80), nullable=False, default="")
    budget: Mapped[str] = mapped_column(String(60), nullable=False, default="")
    photos: Mapped[list[str]] = mapped_column(JSONB, nullable=False, default=list)
    status: Mapped[str] = mapped_column(String(12), nullable=False, default="new")
    quote_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("documents.id", ondelete="SET NULL"))
    notes: Mapped[str | None] = mapped_column(String(4000))
    created_at: Mapped[datetime] = _created()


class AppListing(Base):
    """A business's app in Google Play and the App Store (app/api/app_listings.py). A KIKI platform table."""

    __tablename__ = "app_listings"

    id: Mapped[uuid.UUID] = _id()
    business_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("businesses.id", ondelete="CASCADE"), nullable=False, unique=True)
    business_name: Mapped[str] = mapped_column(String(120), nullable=False)
    details: Mapped[dict[str, Any]] = mapped_column(JSONB, nullable=False, default=dict)
    android_account: Mapped[str] = mapped_column(String(4), nullable=False, default="kiki")
    android_package: Mapped[str | None] = mapped_column(String(150))
    android_status: Mapped[str] = mapped_column(String(12), nullable=False, default="draft")
    android_url: Mapped[str | None] = mapped_column(String(500))
    android_sha256: Mapped[str | None] = mapped_column(String(1000))
    ios_status: Mapped[str] = mapped_column(String(12), nullable=False, default="draft")
    ios_team_id: Mapped[str | None] = mapped_column(String(20))
    ios_invited: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    ios_url: Mapped[str | None] = mapped_column(String(500))
    internal_notes: Mapped[str | None] = mapped_column(Text)
    requested_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    created_at: Mapped[datetime] = _created()
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, server_default=func.now(), onupdate=func.now())


class AppSigningKey(Base):
    """A business's app signing key, encrypted (app/secrets_box.py). Every update must be signed with it."""

    __tablename__ = "app_signing_keys"

    business_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("businesses.id", ondelete="CASCADE"), primary_key=True)
    platform: Mapped[str] = mapped_column(String(8), primary_key=True)
    keystore: Mapped[str] = mapped_column(Text, nullable=False)
    password: Mapped[str] = mapped_column(Text, nullable=False)
    alias: Mapped[str] = mapped_column(String(40), nullable=False)
    sha256: Mapped[str | None] = mapped_column(String(120))
    created_at: Mapped[datetime] = _created()


class AppBuild(Base):
    """One build of a business's store app (app/api/app_builds.py, app/app_builder.py)."""

    __tablename__ = "app_builds"

    id: Mapped[uuid.UUID] = _id()
    business_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("businesses.id", ondelete="CASCADE"), nullable=False)
    platform: Mapped[str] = mapped_column(String(8), nullable=False)
    status: Mapped[str] = mapped_column(String(10), nullable=False, default="queued")
    version_code: Mapped[int] = mapped_column(Integer, nullable=False)
    version_name: Mapped[str] = mapped_column(String(20), nullable=False)
    package: Mapped[str] = mapped_column(String(150), nullable=False)
    file: Mapped[str | None] = mapped_column(String(500))
    size_bytes: Mapped[int | None] = mapped_column(Integer)
    error: Mapped[str | None] = mapped_column(String(2000))
    log_tail: Mapped[str | None] = mapped_column(Text)
    requested_by: Mapped[str | None] = mapped_column(String(320))
    created_at: Mapped[datetime] = _created()
    started_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    finished_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))


class SiteMessage(Base):
    """A message sent from a contact form on the business's KIKI Studio site (app/api/site_messages.py)."""

    __tablename__ = "site_messages"

    id: Mapped[uuid.UUID] = _id()
    business_id: Mapped[uuid.UUID] = _business_fk()
    name: Mapped[str] = mapped_column(String(120), nullable=False, default="")
    email: Mapped[str] = mapped_column(String(320), nullable=False)
    phone: Mapped[str | None] = mapped_column(String(40))
    message: Mapped[str] = mapped_column(String(5000), nullable=False, default="")
    fields: Mapped[list[Any]] = mapped_column(JSONB, nullable=False, default=list)
    form: Mapped[str] = mapped_column(String(80), nullable=False, default="")
    page: Mapped[str] = mapped_column(String(200), nullable=False, default="")
    status: Mapped[str] = mapped_column(String(10), nullable=False, default="new")
    created_at: Mapped[datetime] = _created()


class SiteVersion(Base):
    """A published version of a KIKI Studio site, kept so it can be brought back (app/api/sites.py)."""

    __tablename__ = "site_versions"

    id: Mapped[uuid.UUID] = _id()
    business_id: Mapped[uuid.UUID] = _business_fk()
    site_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("sites.id", ondelete="CASCADE"), nullable=False)
    design: Mapped[dict[str, Any]] = mapped_column(JSONB, nullable=False)
    published_by: Mapped[str | None] = mapped_column(String(320))  # who published or saved it
    kind: Mapped[str] = mapped_column(String(20), nullable=False, default="publish", server_default="publish")  # publish | checkpoint
    label: Mapped[str | None] = mapped_column(String(80))  # a checkpoint's name
    created_at: Mapped[datetime] = _created()


class PageLock(Base):
    """A password-protected page's password (a salted hash only; app/page_locks.py)."""

    __tablename__ = "page_locks"
    __table_args__ = (UniqueConstraint("site_id", "page_id"),)

    id: Mapped[uuid.UUID] = _id()
    business_id: Mapped[uuid.UUID] = _business_fk()
    site_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("sites.id", ondelete="CASCADE"), nullable=False)
    page_id: Mapped[str] = mapped_column(String(64), nullable=False)
    password_hash: Mapped[str] = mapped_column(String(200), nullable=False)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now(), onupdate=func.now(), nullable=False)


class SiteComment(Base):
    """A team comment on a KIKI Studio design, pinned to a page and (usually) a block, with replies (app/api/site_comments.py)."""

    __tablename__ = "site_comments"

    id: Mapped[uuid.UUID] = _id()
    business_id: Mapped[uuid.UUID] = _business_fk()
    site_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("sites.id", ondelete="CASCADE"), nullable=False, index=True)
    parent_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("site_comments.id", ondelete="CASCADE"))
    page_id: Mapped[str] = mapped_column(String(64), nullable=False)
    node_id: Mapped[str | None] = mapped_column(String(64))
    body: Mapped[str] = mapped_column(Text, nullable=False)
    author: Mapped[str] = mapped_column(String(320), nullable=False)
    resolved_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    resolved_by: Mapped[str | None] = mapped_column(String(320))
    created_at: Mapped[datetime] = _created()


class SavedSection(Base):
    """A section saved in KIKI Studio to reuse on any page (app/api/sites.py)."""

    __tablename__ = "saved_sections"

    id: Mapped[uuid.UUID] = _id()
    business_id: Mapped[uuid.UUID] = _business_fk()
    name: Mapped[str] = mapped_column(String(60), nullable=False)
    fragment: Mapped[dict[str, Any]] = mapped_column(JSONB, nullable=False)
    created_by: Mapped[str | None] = mapped_column(String(320))
    created_at: Mapped[datetime] = _created()


class Post(Base):
    """A news or blog post on the business's site (/news), written in the dashboard (app/api/posts.py)."""

    __tablename__ = "posts"
    __table_args__ = (UniqueConstraint("business_id", "slug", name="uq_posts_business_slug"),)

    id: Mapped[uuid.UUID] = _id()
    business_id: Mapped[uuid.UUID] = _business_fk()
    title: Mapped[str] = mapped_column(String(140), nullable=False)
    slug: Mapped[str] = mapped_column(String(80), nullable=False)  # its address: /news/<slug>
    excerpt: Mapped[str] = mapped_column(String(300), nullable=False, default="")
    body: Mapped[str] = mapped_column(Text, nullable=False, default="")  # plain text: ## headings, - lists, **bold**, [links](https://...)
    cover_image: Mapped[str | None] = mapped_column(String(1000))
    cover_alt: Mapped[str] = mapped_column(String(250), nullable=False, default="")
    status: Mapped[str] = mapped_column(String(12), nullable=False, default="draft")  # draft | published
    published_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))  # in the future = scheduled
    pinned: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    author: Mapped[str] = mapped_column(String(80), nullable=False, default="")
    created_at: Mapped[datetime] = _created()
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, server_default=func.now(), onupdate=func.now())


class AssistantUsage(Base):
    """How many questions a business asked the Studio Guide on a day (app/api/assistant.py), for the daily limit."""

    __tablename__ = "assistant_usage"

    business_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("businesses.id", ondelete="CASCADE"), primary_key=True)
    day: Mapped[date] = mapped_column(Date, primary_key=True)
    count: Mapped[int] = mapped_column(Integer, nullable=False, default=0)


class AiUsage(Base):
    """How many AI writing requests a business made on a day (app/api/ai.py), for the daily limit."""

    __tablename__ = "ai_usage"

    business_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("businesses.id", ondelete="CASCADE"), primary_key=True)
    day: Mapped[date] = mapped_column(Date, primary_key=True)
    count: Mapped[int] = mapped_column(Integer, nullable=False, default=0)


class AbStat(Base):
    """Visitors and goals reached for one version (a or b) of a KIKI Studio A/B test (app/api/ab_tests.py)."""

    __tablename__ = "ab_stats"

    business_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("businesses.id", ondelete="CASCADE"), primary_key=True)
    experiment: Mapped[str] = mapped_column(String(40), primary_key=True)
    variant: Mapped[str] = mapped_column(String(1), primary_key=True)
    views: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    conversions: Mapped[int] = mapped_column(Integer, nullable=False, default=0)


class BookPeriod(Base):
    """One month of a business's books (app/books.py): its archive file (every sale, refund and KIKI bill, kept in
    records storage), and whether it's closed, when tax was filed, and notes."""

    __tablename__ = "book_periods"

    business_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("businesses.id", ondelete="CASCADE"), primary_key=True)
    period: Mapped[str] = mapped_column(String(7), primary_key=True)  # YYYY-MM
    file_key: Mapped[str | None] = mapped_column(String(300))
    size_bytes: Mapped[int | None] = mapped_column(Integer)
    sha256: Mapped[str | None] = mapped_column(String(64))
    lines: Mapped[int | None] = mapped_column(Integer)
    built_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    built_by: Mapped[str | None] = mapped_column(String(320))
    closed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    closed_by: Mapped[str | None] = mapped_column(String(320))
    tax_filed_at: Mapped[date | None] = mapped_column(Date)
    tax_filed_ref: Mapped[str | None] = mapped_column(String(120))
    notes: Mapped[str] = mapped_column(Text, nullable=False, default="", server_default="")
