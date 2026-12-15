"""The shapes of data the API accepts and returns (validated by Pydantic)."""

from datetime import date, datetime
from typing import Annotated, Any, Literal
from uuid import UUID

from pydantic import BaseModel, ConfigDict, EmailStr, Field, model_validator

from app.starters import INDUSTRY_STYLES
from app.catalog import Industry, Module, Role

TeamRole = Literal["admin", "staff", "bookkeeper"]  # bookkeepers see only the books (sales, refunds, tax, records)

SLUG_PATTERN = r"^[a-z0-9](?:[a-z0-9-]{0,38}[a-z0-9])?$"


class BusinessCreate(BaseModel):
    name: str = Field(min_length=2, max_length=120)
    slug: str = Field(min_length=2, max_length=40, pattern=SLUG_PATTERN, description="Becomes <slug>.kiki address")
    industry: Industry
    style: str | None = Field(default=None, max_length=20, description="For industries with styles (e.g. fitness: yoga): which starter template")

    @model_validator(mode="after")
    def _style(self) -> "BusinessCreate":
        styles = INDUSTRY_STYLES.get(self.industry, {})
        if self.style is not None and self.style not in styles:
            raise ValueError("Pick one of the listed styles for this kind of business" if styles else "This kind of business has no styles")
        return self


class BusinessOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    name: str
    slug: str
    industry: str
    plan: str
    status: str
    timezone: str = "UTC"  # where the business is (times are shown in it)
    created_at: datetime


class MyBusiness(BusinessOut):
    role: Role
    address: str  # its primary web address


class MeOut(BaseModel):
    id: UUID
    email: str
    display_name: str | None
    businesses: list[MyBusiness]
    kiki_admin: bool = False  # can open the KIKI platform admin
    kiki_role: str | None = None  # super | support | designer | viewer


class MeUpdate(BaseModel):
    display_name: str = Field(min_length=1, max_length=120)


class ModuleState(BaseModel):
    module: Module
    label: str
    enabled: bool


class ModulesUpdate(BaseModel):
    enabled: list[Module] = Field(description="The full list of modules that should be on")


class DomainOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    hostname: str
    kind: str
    verified: bool
    is_primary: bool


class BusinessDetail(BusinessOut):
    role: Role
    workspace: str = "both"  # where this person works: both | in_store | online
    in_store: bool = False  # the plan includes the In store workspace (Pro and Premium)
    suspended_reason: str | None = None  # KIKI paused the store (status "suspended")
    support_until: datetime | None = None  # a KIKI admin's read-only support view, until then
    modules: list[ModuleState]
    domains: list[DomainOut]


class SiteOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    name: str
    design: dict[str, Any]
    published_at: datetime | None
    updated_at: datetime
    has_changes: bool = False  # the working copy isn't live yet


class DesignUpdate(BaseModel):
    design: dict[str, Any]


class PublicSite(BaseModel):
    business_name: str
    hostname: str
    design: dict[str, Any]
    published_at: datetime
    locked: list[str] = []  # password-protected pages still locked for this visitor (their blocks left out)


class MemberOut(BaseModel):
    user_id: UUID
    email: str
    display_name: str | None
    role: Role
    workspace: str = "both"  # both | in_store | online
    joined_at: datetime
    pay_rate_cents: int | None = None  # hourly; only shown to owners and admins
    commission_percent: float | None = None  # on their services; only shown to owners and admins


class PayRateUpdate(BaseModel):
    pay_rate_cents: int | None = Field(ge=0, le=1_000_000, description="Per hour, or empty for none")
    commission_percent: float | None = Field(default=None, ge=0, le=100, description="On the services they do; empty for none")


class MemberAdd(BaseModel):
    email: EmailStr
    role: TeamRole


class MemberRoleUpdate(BaseModel):
    role: TeamRole


class OpenPeriod(BaseModel):
    weekday: int  # 0 = Monday
    opens: str  # "09:00"
    closes: str


class ClosedDay(BaseModel):
    day: date
    reason: str | None = None


class OwnHours(BaseModel):
    label: str  # e.g. "Online ordering"
    hours: list[OpenPeriod]


class PublicContact(BaseModel):
    logo_url: str | None = None
    phone: str | None = None
    email: str | None = None
    address: dict | None = None  # only when the business shows it
    socials: dict[str, str] = {}  # network -> link


class PublicBusiness(BaseModel):
    """What a store's own pages (sign-in screens, account) need to show its name and colors."""

    id: UUID
    name: str
    industry: str
    description: str = ""  # one line about the business, for search results and link previews
    google_verification: str | None = None  # Search Console's code (a meta tag on the store)
    bing_verification: str | None = None
    hostname: str
    primary_color: str
    sells_online: bool  # Products & checkout is switched on
    takes_bookings: bool = False  # Bookings is switched on
    takes_orders: bool = False  # Menu & online ordering is switched on
    takes_reservations: bool = False  # Table reservations is switched on
    has_listings: bool = False  # Property listings is switched on
    has_tours: bool = False  # Tours & trips is switched on
    has_events: bool = False  # Events & tickets is switched on
    has_memberships: bool = False  # Memberships is switched on
    has_gift_cards: bool = False  # Gift cards is switched on
    has_packs: bool = False  # Class packs is switched on
    has_waitlist: bool = False  # Waitlists is switched on
    has_schedule: bool = False  # classes on a weekly timetable (the Schedule page)
    has_reviews: bool = False  # Reviews is switched on
    has_invoices: bool = False  # Quotes & invoices is switched on
    has_waivers: bool = False  # Waivers & forms is switched on
    has_rentals: bool = False  # Rentals is switched on
    has_loyalty: bool = False  # Loyalty & rewards is switched on
    has_galleries: bool = False  # Client galleries is switched on
    takes_design_requests: bool = False  # Custom design requests is switched on
    app_icon: str | None = None  # the installed app's icon picture (designed in the dashboard)
    app_name: str | None = None  # the short name under the icon
    play_url: str | None = None  # its app in Google Play, once live (published by the business itself)
    app_store_url: str | None = None  # its app in the Apple App Store, once live
    tax_rate: float = 0  # sales tax percent (0 = none)
    tax_label: str = "Sales tax"
    tax_on: list[str] = []  # products | food | rentals | tickets
    credentials: list[str] = []  # e.g. "IATA 12345678", "Seller of Travel (CA) #2123456-50"
    timezone: str = "UTC"  # the business's own time zone (bookings happen in it)
    hours: list[OpenPeriod] = []  # opening hours, shared by the whole business (empty = not set)
    closures: list[ClosedDay] = []  # closed days in the next 60 days
    own_hours: list[OwnHours] = []  # parts of the business with hours of their own (Hours & rules)
    contact: PublicContact = PublicContact()  # logo, phone, email, address, social links (Store profile)
    # Ad tracking IDs the store's pages load (only after the visitor agrees to cookies).
    meta_pixel_id: str | None = None
    google_tag_id: str | None = None
    tiktok_pixel_id: str | None = None


class CustomerSignup(BaseModel):
    display_name: str = Field(min_length=1, max_length=120)
    news_ok: bool = False  # ticked "Email me news and offers" (never on by default)


class CustomerOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    email: str
    display_name: str
    created_at: datetime


# ---------- Products, sales, orders ----------

URL_PATTERN = r"^https?://\S+$"
MAX_PRICE_CENTS = 100_000_000  # $1,000,000


MAX_PHOTOS = 10
MAX_OPTIONS = 3
MAX_VARIANTS = 100


class OptionIn(BaseModel):
    name: str = Field(min_length=1, max_length=30, description='e.g. "Size"')
    values: list[str] = Field(min_length=1, max_length=30, description='e.g. ["S", "M", "L"]')

    @model_validator(mode="after")
    def _clean(self) -> "OptionIn":
        self.name = self.name.strip()
        self.values = [v.strip() for v in self.values]
        if any(not v or len(v) > 40 for v in self.values):
            raise ValueError(f"Each {self.name} choice needs 1 to 40 characters")
        if len(set(v.lower() for v in self.values)) != len(self.values):
            raise ValueError(f"{self.name} has the same choice twice")
        return self


class VariantIn(BaseModel):
    values: list[str] = Field(description="One choice per option, in the same order")
    price_cents: int | None = Field(default=None, ge=0, le=MAX_PRICE_CENTS, description="Empty = the product's price")
    stock: int | None = Field(default=None, ge=0, description="Empty = unlimited")
    sku: str | None = Field(default=None, max_length=64)
    barcode: str | None = Field(default=None, max_length=64, pattern=r"^[0-9A-Za-z\-.]*$")


class VariantOut(VariantIn):
    model_config = ConfigDict(from_attributes=True)

    id: UUID


class ProductIn(BaseModel):
    name: str = Field(min_length=1, max_length=200)
    description: str = Field(default="", max_length=5000)
    price_cents: int = Field(ge=0, le=MAX_PRICE_CENTS)
    images: list[Annotated[str, Field(max_length=2000, pattern=URL_PATTERN)]] = Field(default=[], max_length=MAX_PHOTOS)
    category: str | None = Field(default=None, max_length=80)
    stock: int | None = Field(default=None, ge=0, description="Leave empty for unlimited. Ignored with options.")
    sku: str | None = Field(default=None, max_length=64)
    barcode: str | None = Field(default=None, max_length=64, pattern=r"^[0-9A-Za-z\-.]*$", description="UPC/EAN printed on it (ignored with options: each option has its own)")
    status: Literal["active", "draft"] = "active"
    sell_online: bool = True  # shown on the website
    sell_in_store: bool = True  # sold at the Register (one shared stock either way)
    taxable: bool = True  # sales tax applies (when the business charges it)
    options: list[OptionIn] = Field(default=[], max_length=MAX_OPTIONS)
    variants: list[VariantIn] = Field(default=[], max_length=MAX_VARIANTS)

    @model_validator(mode="after")
    def _check_variants(self) -> "ProductIn":
        if len({o.name.lower() for o in self.options}) != len(self.options):
            raise ValueError("Two options have the same name")
        if not self.options:
            if self.variants:
                raise ValueError("Variants need options (like Size or Color)")
            return self
        if not self.variants:
            raise ValueError("Add at least one combination to sell")
        seen: set[tuple[str, ...]] = set()
        for variant in self.variants:
            variant.values = [v.strip() for v in variant.values]
            if len(variant.values) != len(self.options) or any(
                v not in o.values for v, o in zip(variant.values, self.options, strict=True)
            ):
                raise ValueError(f"{' / '.join(variant.values)} doesn't match the product's options")
            key = tuple(variant.values)
            if key in seen:
                raise ValueError(f"{' / '.join(variant.values)} is listed twice")
            seen.add(key)
        self.stock = None  # stock is per variant
        return self


class ProductOut(ProductIn):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    created_at: datetime
    updated_at: datetime
    variants: list[VariantOut] = []  # type: ignore[assignment]
    waiting: int = 0  # shoppers waiting for it to be back in stock


class PublicVariant(BaseModel):
    id: UUID
    values: list[str]
    price_cents: int
    sale_price_cents: int | None
    in_stock: bool


class PublicProduct(BaseModel):
    """A product as shoppers see it, with any sale already applied. With variants, the price
    is the lowest one ("from $X") and `price_varies` says so."""

    id: UUID
    name: str
    description: str
    images: list[str]
    image_url: str | None  # the first photo
    category: str | None
    price_cents: int
    sale_price_cents: int | None
    sale_name: str | None
    price_varies: bool
    in_stock: bool
    options: list[OptionIn]
    variants: list[PublicVariant]


class SaleIn(BaseModel):
    name: str = Field(min_length=1, max_length=120)
    percent_off: int = Field(ge=1, le=100)
    code: str | None = Field(default=None, pattern=r"^[A-Za-z0-9_-]{3,40}$", description="Empty = applies automatically")
    product_ids: list[UUID] | None = Field(default=None, description="Empty = every product")
    applies_to: list[Literal["products", "bookings", "tickets", "rentals"]] = Field(default=["products"], min_length=1, max_length=4)
    starts_at: datetime | None = None
    ends_at: datetime | None = None
    active: bool = True

    @model_validator(mode="after")
    def _check(self) -> "SaleIn":
        if self.code:
            self.code = self.code.upper()
        if self.product_ids == []:
            self.product_ids = None
        if self.starts_at and self.ends_at and self.ends_at <= self.starts_at:
            raise ValueError("The sale must end after it starts")
        self.applies_to = list(dict.fromkeys(self.applies_to))
        if self.applies_to != ["products"] and not self.code:
            raise ValueError("Sales on bookings, tickets or rentals need a code (automatic sales are for products)")
        return self


class SaleOut(SaleIn):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    created_at: datetime


class CartLine(BaseModel):
    product_id: UUID
    variant_id: UUID | None = Field(default=None, description="Required for products with options")
    quantity: int = Field(ge=1, le=99)


class CartIn(BaseModel):
    items: list[CartLine] = Field(min_length=1, max_length=50)
    code: str | None = Field(default=None, max_length=40)
    delivery: Literal["ship", "pickup"] = "ship"  # shipped, or picked up in store (app/shipping.py)


class QuoteLine(BaseModel):
    product_id: UUID
    variant_id: UUID | None
    variant_label: str | None
    name: str
    image_url: str | None
    original_price_cents: int
    unit_price_cents: int
    quantity: int
    line_total_cents: int


class Quote(BaseModel):
    lines: list[QuoteLine]
    subtotal_cents: int
    discount_cents: int
    discount_code: str | None
    code_error: str | None
    tax_cents: int = 0  # sales tax, included in the total
    tax_label: str = "Sales tax"
    shipping_cents: int = 0  # included in the total
    delivery_options: list[dict[str, Any]] = []  # [{kind: ship | pickup, label, cents}]
    pickup_note: str = ""
    total_cents: int
    problems: list[str] = Field(description="Items that can't be bought as asked (sold out, removed...)")


class Address(BaseModel):
    line1: str = Field(min_length=1, max_length=200)
    line2: str | None = Field(default=None, max_length=200)
    city: str = Field(min_length=1, max_length=100)
    region: str | None = Field(default=None, max_length=100)
    postal_code: str = Field(min_length=1, max_length=20)
    country: str = Field(min_length=2, max_length=60)


SOURCE_PATTERN = r"^[a-z0-9_.-]{1,40}$"
CAMPAIGN_PATTERN = r"^[a-z0-9_.-]{1,60}$"


class Attribution(BaseModel):
    """Where the shopper came from (the utm_source and utm_campaign of the link they followed)."""

    source: str = Field(pattern=SOURCE_PATTERN)
    campaign: str | None = Field(default=None, pattern=CAMPAIGN_PATTERN)


class CheckoutIn(CartIn):
    email: EmailStr
    name: str = Field(min_length=1, max_length=120)
    shipping_address: Address | None = None  # needed when shipping
    attribution: Attribution | None = None
    payment_intent_id: str | None = Field(default=None, max_length=64)  # from /shop/checkout/pay (card stores)
    gift_code: str | None = Field(default=None, max_length=30)  # a gift card paying all or part of it

    @model_validator(mode="after")
    def _address(self) -> "CheckoutIn":
        if self.delivery == "ship" and self.shipping_address is None:
            raise ValueError("Please enter where to ship your order")
        return self


class OrderItemOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    product_id: UUID | None
    variant_id: UUID | None
    name: str
    variant_label: str | None
    unit_price_cents: int
    quantity: int


class OrderOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    number: int
    status: str  # paid (being prepared) | fulfilled (shipped) | delivered | cancelled
    email: str
    name: str
    shipping_address: dict[str, Any]
    delivery: str = "ship"  # ship | pickup
    shipping_cents: int = 0
    subtotal_cents: int
    discount_cents: int
    total_cents: int
    discount_code: str | None
    gift_cents: int = 0  # paid with a gift card (the rest by card)
    tax_cents: int = 0  # sales tax, included in the total
    source: str = "online"  # online | pos (sold in person)
    pay_method: str | None = None  # in person: reader | phone | cash | gift
    tip_cents: int = 0
    sold_by: str | None = None
    signed: bool = False  # the customer signed on the customer screen
    card_label: str | None = None  # which card paid, e.g. "Visa •••• 4242"
    refunded_cents: int = 0
    created_at: datetime
    items: list[OrderItemOut]
    carrier: str | None = None
    carrier_name: str | None = None
    tracking_number: str | None = None
    tracking_url: str | None = None
    shipped_at: datetime | None = None
    delivered_at: datetime | None = None


Carrier = Literal["usps", "ups", "fedex", "dhl", "other"]


class OrderStatusUpdate(BaseModel):
    """Changes an order's status. When shipping, the carrier and tracking number can be given
    (or corrected later by sending them again)."""

    status: Literal["paid", "fulfilled", "delivered", "cancelled"]
    carrier: Carrier | None = None
    tracking_number: str | None = Field(default=None, pattern=r"^[A-Za-z0-9 -]{4,40}$")
    tracking_link: str | None = Field(default=None, max_length=2000, pattern=URL_PATTERN)

    @model_validator(mode="after")
    def _check(self) -> "OrderStatusUpdate":
        if self.tracking_number:
            self.tracking_number = self.tracking_number.strip().upper()
        if (self.tracking_number or self.tracking_link) and not self.carrier:
            raise ValueError("Choose the carrier for this tracking number")
        if self.carrier == "other" and not self.tracking_link:
            raise ValueError("For another carrier, paste the tracking link")
        if self.carrier and self.carrier != "other" and not self.tracking_number:
            raise ValueError("Enter the tracking number")
        return self


class BusinessUpdate(BaseModel):
    name: str = Field(min_length=2, max_length=120)
