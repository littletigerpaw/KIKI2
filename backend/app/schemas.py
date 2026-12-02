"""The shapes of data the API accepts and returns (validated by Pydantic)."""

from datetime import datetime
from typing import Any, Literal
from uuid import UUID

from pydantic import BaseModel, ConfigDict, EmailStr, Field, model_validator

from app.catalog import Industry, Module, Role

TeamRole = Literal["admin", "staff"]

SLUG_PATTERN = r"^[a-z0-9](?:[a-z0-9-]{0,38}[a-z0-9])?$"


class BusinessCreate(BaseModel):
    name: str = Field(min_length=2, max_length=120)
    slug: str = Field(min_length=2, max_length=40, pattern=SLUG_PATTERN, description="Becomes <slug>.kiki address")
    industry: Industry


class BusinessOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    name: str
    slug: str
    industry: str
    plan: str
    status: str
    created_at: datetime


class MyBusiness(BusinessOut):
    role: Role
    address: str  # its primary web address


class MeOut(BaseModel):
    id: UUID
    email: str
    display_name: str | None
    businesses: list[MyBusiness]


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
    modules: list[ModuleState]
    domains: list[DomainOut]


class SiteOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    name: str
    design: dict[str, Any]
    published_at: datetime | None
    updated_at: datetime


class DesignUpdate(BaseModel):
    design: dict[str, Any]


class PublicSite(BaseModel):
    business_name: str
    hostname: str
    design: dict[str, Any]
    published_at: datetime


class MemberOut(BaseModel):
    user_id: UUID
    email: str
    display_name: str | None
    role: Role
    joined_at: datetime


class MemberAdd(BaseModel):
    email: EmailStr
    role: TeamRole


class MemberRoleUpdate(BaseModel):
    role: TeamRole


class PublicBusiness(BaseModel):
    """What a store's own pages (sign-in screens, account) need to show its name and colors."""

    id: UUID
    name: str
    industry: str
    hostname: str
    primary_color: str
    sells_online: bool  # Products & checkout is switched on


class CustomerSignup(BaseModel):
    display_name: str = Field(min_length=1, max_length=120)


class CustomerOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    email: str
    display_name: str
    created_at: datetime


# ---------- Products, sales, orders ----------

URL_PATTERN = r"^https?://\S+$"
MAX_PRICE_CENTS = 100_000_000  # $1,000,000


class ProductIn(BaseModel):
    name: str = Field(min_length=1, max_length=200)
    description: str = Field(default="", max_length=5000)
    price_cents: int = Field(ge=0, le=MAX_PRICE_CENTS)
    image_url: str | None = Field(default=None, max_length=2000, pattern=URL_PATTERN)
    category: str | None = Field(default=None, max_length=80)
    stock: int | None = Field(default=None, ge=0, description="Leave empty for unlimited")
    status: Literal["active", "draft"] = "active"


class ProductOut(ProductIn):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    created_at: datetime
    updated_at: datetime


class PublicProduct(BaseModel):
    """A product as shoppers see it, with any sale already applied."""

    id: UUID
    name: str
    description: str
    image_url: str | None
    category: str | None
    price_cents: int
    sale_price_cents: int | None
    sale_name: str | None
    in_stock: bool


class SaleIn(BaseModel):
    name: str = Field(min_length=1, max_length=120)
    percent_off: int = Field(ge=1, le=100)
    code: str | None = Field(default=None, pattern=r"^[A-Za-z0-9_-]{3,40}$", description="Empty = applies automatically")
    product_ids: list[UUID] | None = Field(default=None, description="Empty = every product")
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
        return self


class SaleOut(SaleIn):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    created_at: datetime


class CartLine(BaseModel):
    product_id: UUID
    quantity: int = Field(ge=1, le=99)


class CartIn(BaseModel):
    items: list[CartLine] = Field(min_length=1, max_length=50)
    code: str | None = Field(default=None, max_length=40)


class QuoteLine(BaseModel):
    product_id: UUID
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
    total_cents: int
    problems: list[str] = Field(description="Items that can't be bought as asked (sold out, removed...)")


class Address(BaseModel):
    line1: str = Field(min_length=1, max_length=200)
    line2: str | None = Field(default=None, max_length=200)
    city: str = Field(min_length=1, max_length=100)
    region: str | None = Field(default=None, max_length=100)
    postal_code: str = Field(min_length=1, max_length=20)
    country: str = Field(min_length=2, max_length=60)


class CheckoutIn(CartIn):
    email: EmailStr
    name: str = Field(min_length=1, max_length=120)
    shipping_address: Address


class OrderItemOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    product_id: UUID | None
    name: str
    unit_price_cents: int
    quantity: int


class OrderOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    number: int
    status: str
    email: str
    name: str
    shipping_address: dict[str, Any]
    subtotal_cents: int
    discount_cents: int
    total_cents: int
    discount_code: str | None
    created_at: datetime
    items: list[OrderItemOut]


class OrderStatusUpdate(BaseModel):
    status: Literal["paid", "fulfilled", "cancelled"]


class BusinessUpdate(BaseModel):
    name: str = Field(min_length=2, max_length=120)
