"""App store listings: a business's own app in Google Play and the Apple App Store, published by the business
itself under its own developer accounts (so it is the developer of record, not KIKI). KIKI guides it: copy-ready
listing text, a suggested app ID, the steps (the free PWABuilder tool makes the app files from the store's
address), and the store's /.well-known/assetlinks.json (from the fingerprint the business pastes in) so the
Android app opens full screen. The business records its progress and store links; once live, the store's
"Get our app" page shows Google Play and App Store badges. KIKI admin sees an overview for support."""

import re
import uuid
from datetime import datetime
from typing import Annotated, Literal

from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException, Query, status
from pydantic import BaseModel, ConfigDict, EmailStr, Field, HttpUrl, field_validator
from sqlalchemy import select
from sqlalchemy.orm import Session

from app import emails
from app.api.admin import AdminUser, PersonAdmin, _business, log
from app.api.app_settings import settings as app_settings
from app.auth import CurrentUser, require_member
from app.config import get_settings
from app.db import get_session
from app.hosts import business_for_host
from app.models import AppBuild, AppListing, Business, Site

router = APIRouter(tags=["app listings"])
admin_router = APIRouter(prefix="/admin/app-listings", tags=["platform admin"])
SessionDep = Annotated[Session, Depends(get_session)]
HostQuery = Annotated[str, Query(max_length=253)]

Status = Literal["draft", "requested", "building", "in_review", "needs_info", "live"]
CATEGORIES = ["Beauty", "Business", "Education", "Entertainment", "Food & Drink", "Health & Fitness", "Lifestyle",
              "Medical", "Music", "Photography", "Shopping", "Sports", "Travel", "Auto & Vehicles", "House & Home", "Events"]
INDUSTRY_CATEGORY = {
    "retail": "Shopping", "beauty": "Beauty", "fitness": "Health & Fitness", "restaurant": "Food & Drink", "nightlife": "Entertainment",
    "wellness": "Health & Fitness", "pets": "Lifestyle", "home_services": "House & Home", "education": "Education", "auto": "Auto & Vehicles",
    "stays": "Travel", "creative": "Photography", "tattoo": "Lifestyle", "kids": "Events", "real_estate": "House & Home", "travel": "Travel",
}


class Details(BaseModel):
    title: str = Field(default="", max_length=30)  # the store name of the app (both stores allow 30)
    short_description: str = Field(default="", max_length=80)  # Google Play's short description / Apple's subtitle
    description: str = Field(default="", max_length=4000)
    category: str = Field(default="Lifestyle", max_length=40)
    support_email: EmailStr | None = None
    privacy_url: HttpUrl | None = None


def default_package(business: Business) -> str:
    """A suggested app ID in the business's own name: com.<slug>.app (letters, digits and underscores; each part starts with a letter)."""
    slug = re.sub(r"[^a-z0-9]", "", business.slug.lower()) or "store"
    return f"com.{slug if slug[0].isalpha() else 'b' + slug}.app"[:150]


class ListingOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    details: Details
    android_account: Literal["kiki", "own"]
    android_package: str | None
    android_status: Status
    android_url: str | None
    ios_status: Status
    ios_team_id: str | None
    ios_invited: bool
    ios_url: str | None
    requested_at: datetime | None
    # What the owner needs for setting up
    apps_email: str  # invite this address in App Store Connect / Google Play
    developer_name: str  # KIKI's Google Play developer name
    categories: list[str]


def _out(listing: AppListing | None, business: Business) -> ListingOut:
    s = get_settings()
    common = {"apps_email": s.apps_email, "developer_name": s.play_developer_name, "categories": CATEGORIES}
    if listing is None:  # not started: sensible first values
        details = Details(title=business.name[:30], category=INDUSTRY_CATEGORY.get(business.industry, "Lifestyle"))
        return ListingOut(details=details, android_account="own", android_package=default_package(business), android_status="draft",
                          android_url=None, ios_status="draft", ios_team_id=None, ios_invited=False, ios_url=None, requested_at=None, **common)
    return ListingOut(details=Details.model_validate(listing.details), android_account=listing.android_account,  # type: ignore[arg-type]
                      android_package=listing.android_package, android_status=listing.android_status, android_url=listing.android_url,  # type: ignore[arg-type]
                      ios_status=listing.ios_status, ios_team_id=listing.ios_team_id, ios_invited=listing.ios_invited,  # type: ignore[arg-type]
                      ios_url=listing.ios_url, requested_at=listing.requested_at, **common)


def _listing(session: Session, business_id: uuid.UUID) -> AppListing | None:
    return session.scalar(select(AppListing).where(AppListing.business_id == business_id))


# ---------- The owner ----------

@router.get("/businesses/{business_id}/app-listing", response_model=ListingOut)
def get_listing(business_id: uuid.UUID, user: CurrentUser, session: SessionDep) -> ListingOut:
    require_member(session, user, business_id)
    return _out(_listing(session, business_id), session.get(Business, business_id))  # type: ignore[arg-type]


PACKAGE = r"^[a-zA-Z][a-zA-Z0-9_]*(\.[a-zA-Z][a-zA-Z0-9_]*)+$"
OwnerStatus = Literal["draft", "building", "in_review", "live"]  # not started, making it, submitted, live


class ListingIn(BaseModel):
    details: Details
    android_package: str | None = Field(default=None, max_length=150, pattern=PACKAGE)
    android_sha256: str | None = Field(default=None, max_length=1000, pattern=r"^[0-9A-Fa-f:,\s]*$")
    android_status: OwnerStatus = "draft"
    android_url: HttpUrl | None = None
    ios_status: OwnerStatus = "draft"
    ios_url: HttpUrl | None = None

    @field_validator("android_url")
    @classmethod
    def _play(cls, v: HttpUrl | None) -> HttpUrl | None:
        if v and v.host != "play.google.com":
            raise ValueError("Paste your app's link from play.google.com")
        return v

    @field_validator("ios_url")
    @classmethod
    def _apple(cls, v: HttpUrl | None) -> HttpUrl | None:
        if v and v.host != "apps.apple.com":
            raise ValueError("Paste your app's link from apps.apple.com")
        return v


@router.put("/businesses/{business_id}/app-listing", response_model=ListingOut)
def save_listing(business_id: uuid.UUID, data: ListingIn, user: CurrentUser, session: SessionDep) -> ListingOut:
    require_member(session, user, business_id, "admin")
    business = session.get(Business, business_id)
    listing = _listing(session, business_id)
    if listing is None:
        listing = AppListing(business_id=business_id, business_name=business.name, android_package=default_package(business))  # type: ignore[union-attr,arg-type]
        session.add(listing)
    listing.details = data.details.model_dump(mode="json")
    listing.android_account = "own"
    listing.android_package = data.android_package or listing.android_package
    if (data.android_sha256 or "").strip():  # KIKI's builder fills this in; never wipe it with an empty form field
        listing.android_sha256 = data.android_sha256.strip()  # type: ignore[union-attr]
    listing.android_status, listing.ios_status = data.android_status, data.ios_status
    listing.android_url = str(data.android_url) if data.android_url else None
    listing.ios_url = str(data.ios_url) if data.ios_url else None
    listing.business_name = business.name  # type: ignore[union-attr]
    session.commit()
    return _out(listing, business)  # type: ignore[arg-type]


@router.get("/public/app-links")
def app_links(session: SessionDep, host: HostQuery) -> list[dict]:
    """For the store's /.well-known/assetlinks.json: the Android app that may open this site full screen."""
    business, _ = business_for_host(session, host)
    listing = session.scalar(select(AppListing).where(AppListing.business_id == business.id))
    if listing is None or not listing.android_package or not listing.android_sha256:
        return []
    prints = [p.strip().upper() for p in re.split(r"[\s,]+", listing.android_sha256) if p.strip()]
    return [{"relation": ["delegate_permission/common.handle_all_urls"],
             "target": {"namespace": "android_app", "package_name": listing.android_package, "sha256_cert_fingerprints": prints}}]


# ---------- KIKI ----------

class AdminListingOut(ListingOut):
    id: uuid.UUID
    business_id: uuid.UUID
    business_name: str
    android_sha256: str | None
    internal_notes: str | None
    updated_at: datetime
    site: str  # the store's address (the app opens it)
    icon: str | None
    build: dict | None = None  # the latest Android build: status, version, and what went wrong if it failed


def _admin_out(session: Session, listing: AppListing) -> AdminListingOut:
    business = _business(session, listing.business_id)
    return AdminListingOut(**_out(listing, business).model_dump(), id=listing.id, business_id=listing.business_id, business_name=listing.business_name,
                           android_sha256=listing.android_sha256, internal_notes=listing.internal_notes, updated_at=listing.updated_at,
                           site=emails.store_url(session, business), icon=app_settings(business).icon, build=_last_build(session, listing.business_id))


def _last_build(session: Session, business_id: uuid.UUID) -> dict | None:
    b = session.scalar(select(AppBuild).where(AppBuild.business_id == business_id).order_by(AppBuild.created_at.desc()).limit(1))
    return None if b is None else {"status": b.status, "version": b.version_name, "error": b.error, "log": b.log_tail if b.status == "failed" else None,
                                   "at": (b.finished_at or b.created_at).isoformat()}


@admin_router.get("", response_model=list[AdminListingOut])
def admin_listings(admin: AdminUser, session: SessionDep) -> list[AdminListingOut]:
    rows = session.scalars(select(AppListing).order_by(AppListing.requested_at.desc().nulls_last(), AppListing.updated_at.desc()))
    return [_admin_out(session, x) for x in rows]


class AdminUpdate(BaseModel):
    android_status: Status | None = None
    android_url: HttpUrl | None = None
    android_package: str | None = Field(default=None, max_length=150, pattern=r"^[a-zA-Z][a-zA-Z0-9_]*(\.[a-zA-Z][a-zA-Z0-9_]*)+$")
    android_sha256: str | None = Field(default=None, max_length=1000)
    ios_status: Status | None = None
    ios_url: HttpUrl | None = None
    internal_notes: str | None = Field(default=None, max_length=5000)


@admin_router.patch("/{listing_id}", response_model=AdminListingOut)
def admin_update(listing_id: uuid.UUID, data: AdminUpdate, admin: PersonAdmin, session: SessionDep, background: BackgroundTasks) -> AdminListingOut:
    listing = session.get(AppListing, listing_id)
    if listing is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Listing not found")
    business = _business(session, listing.business_id)
    went_live: list[tuple[str, str | None]] = []
    for field in data.model_fields_set:
        value = getattr(data, field)
        value = str(value) if isinstance(value, HttpUrl) else value
        if field.endswith("_status") and value == "live" and getattr(listing, field) != "live":
            went_live.append(("Google Play" if field.startswith("android") else "the App Store", None))
        setattr(listing, field, value)
    log(session, admin, "app_listing.update", business.name, ", ".join(sorted(data.model_fields_set)))
    session.commit()
    for store, _ in went_live:
        link = listing.android_url if store == "Google Play" else listing.ios_url
        if team := emails.team_emails(session, business.id):
            background.add_task(emails.deliver, emails.app_live(business.name, team, store, link or ""))
    return _admin_out(session, listing)


def twa_fields(session: Session, business: Business, listing: AppListing | None, version_code: int = 1) -> dict:
    """The Android app's settings (Bubblewrap's twa-manifest.json fields): it opens the store's site full screen."""
    site = emails.store_url(session, business)
    host = site.split("://", 1)[-1].split("/", 1)[0]
    # On this computer the store's *.localhost address isn't reachable by the build tools: use the app's own address
    base = f"{get_settings().dashboard_url.rstrip('/')}/sites/{host.split(':')[0]}" if ".localhost" in host else site
    d = Details.model_validate(listing.details) if listing else Details()
    site_row = session.scalar(select(Site).where(Site.business_id == business.id).order_by(Site.name).limit(1))
    color = ((site_row.published_design or site_row.design or {}).get("theme") or {}).get("primaryColor") if site_row else None
    return {
        "packageId": (listing.android_package if listing else None) or default_package(business),
        "host": host.split(":")[0],
        "name": d.title or business.name,
        "launcherName": (app_settings(business).name or business.name)[:12],
        "themeColor": color if isinstance(color, str) else "#4f46e5",
        "backgroundColor": "#FFFFFF",
        "startUrl": "/",
        "iconUrl": f"{base}/app-icon/512",
        "maskableIconUrl": f"{base}/app-icon/512",
        "webManifestUrl": f"{base}/manifest.webmanifest",
        "appVersion": f"1.0.{version_code}",
        "appVersionCode": version_code,
    }


@admin_router.get("/{listing_id}/twa-manifest")
def twa_manifest(listing_id: uuid.UUID, admin: AdminUser, session: SessionDep) -> dict:
    """The Android app's settings, for building it by hand if ever needed (KIKI's builder normally does it)."""
    listing = session.get(AppListing, listing_id)
    if listing is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Listing not found")
    return twa_fields(session, _business(session, listing.business_id), listing)
