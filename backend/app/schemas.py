"""The shapes of data the API accepts and returns (validated by Pydantic)."""

from datetime import datetime
from typing import Any
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field

from app.catalog import Industry, Module, Role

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
