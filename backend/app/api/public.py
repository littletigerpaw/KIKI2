"""Public endpoints for storefronts. No sign-in: these serve what visitors see."""

import uuid
from typing import Annotated

from datetime import UTC, datetime, timedelta
from zoneinfo import ZoneInfo

from fastapi import APIRouter, Depends, HTTPException, Query, Response, status
from pydantic import BaseModel, ConfigDict, Field
from sqlalchemy import select, text
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.orm import Session

from app import feeds, page_locks, profile
from app.designs import TAGLINES
from app import hours as module_hours
from app.partners import footer_lines
from app.db import get_session
from app.emails import store_url
from app.hosts import business_for_host, require_module
from app.models import AppListing, Business, BusinessModule, Closure, MarketingVisit, Service, Site
from app.schemas import Attribution, ClosedDay, OpenPeriod, OwnHours, PublicBusiness, PublicContact, PublicSite

router = APIRouter(prefix="/public", tags=["public"])
SessionDep = Annotated[Session, Depends(get_session)]
HostQuery = Annotated[str, Query(max_length=253, description="The address the visitor opened")]

DEFAULT_COLOR = "#4f46e5"


def _published(session: Session, business_id: uuid.UUID) -> Site:
    site = session.scalar(
        select(Site)
        .where(Site.business_id == business_id, Site.published_design.is_not(None))
        .order_by(Site.published_at.desc())
        .limit(1)
    )
    if site is None or site.published_at is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "This site is not published yet")
    return site


@router.get("/site", response_model=PublicSite)
def site_for_host(
    session: SessionDep, host: HostQuery,
    unlock: Annotated[list[str], Query(max_length=20, description="Unlock tokens for password-protected pages")] = [],  # noqa: B006
) -> PublicSite:
    """Finds which business owns this address and returns its published site. Password-protected pages come
    without their blocks unless an unlock token for them is given."""
    business, hostname = business_for_host(session, host)
    site = _published(session, business.id)
    design = site.published_design or {}
    protected = page_locks.locked_pages(design)
    opened: set[str] = set()
    if protected and unlock:
        hashes = page_locks.hashes_for(session, site.id)
        opened = {p for t in unlock[:20] if (p := page_locks.token_page(t[:300], hashes))}
    return PublicSite(
        business_name=business.name, hostname=hostname, design=page_locks.strip_locked(design, opened),
        published_at=site.published_at, locked=[p for p in protected if p not in opened],  # type: ignore[arg-type]
    )


@router.get("/site/redirects")
def site_redirects(session: SessionDep, host: HostQuery) -> dict:
    """Just what's needed to redirect before a page is drawn: the published site's redirects, its page addresses and
    its extra languages (KIKI's front door caches this for a minute)."""
    business, _ = business_for_host(session, host)
    site = session.scalar(
        select(Site).where(Site.business_id == business.id, Site.published_design.is_not(None)).order_by(Site.published_at.desc()).limit(1)
    )
    design = (site.published_design or {}) if site else {}
    return {
        "redirects": [r for r in design.get("redirects") or [] if isinstance(r, dict)][:200],
        "pages": [p.get("path") for p in design.get("pages") or [] if isinstance(p, dict) and isinstance(p.get("path"), str)],
        "languages": ((design.get("languages") or {}).get("others") or [])[:10],
    }


class UnlockIn(BaseModel):
    model_config = ConfigDict(extra="forbid")
    page_id: str = Field(min_length=1, max_length=64)
    password: str = Field(min_length=1, max_length=100)


@router.post("/site/unlock")
def unlock_page(session: SessionDep, host: HostQuery, data: UnlockIn) -> dict:
    """The right password for a protected page gives an unlock token (good for 30 days, or until the password changes)."""
    business, _ = business_for_host(session, host)
    site = _published(session, business.id)
    if data.page_id not in page_locks.locked_pages(site.published_design or {}):
        raise HTTPException(status.HTTP_404_NOT_FOUND, "This page isn't password-protected")
    if not page_locks.allow_try(business.id, data.page_id):
        raise HTTPException(status.HTTP_429_TOO_MANY_REQUESTS, "Too many tries. Wait a minute and try again.")
    stored = page_locks.hashes_for(session, site.id).get(data.page_id)
    if not stored or not page_locks.check_password(data.password, stored):
        raise HTTPException(status.HTTP_403_FORBIDDEN, "That password isn't right")
    return {"token": page_locks.make_token(data.page_id, stored)}


def _store_links(session: Session, business_id: uuid.UUID) -> dict:
    """Google Play / App Store links for the store's "Get our app" page, once the business marks them live."""
    listing = session.scalar(select(AppListing).where(AppListing.business_id == business_id))
    if listing is None:
        return {}
    return {"play_url": listing.android_url if listing.android_status == "live" else None,
            "app_store_url": listing.ios_url if listing.ios_status == "live" else None}


@router.get("/business", response_model=PublicBusiness)
def business_at_host(session: SessionDep, host: HostQuery) -> PublicBusiness:
    """The store's name and color, for its sign-in and account pages (works before publishing)."""
    business, hostname = business_for_host(session, host)
    site = session.scalar(select(Site).where(Site.business_id == business.id).order_by(Site.name).limit(1))
    design = (site.published_design or site.design) if site else {}
    color = (design.get("theme") or {}).get("primaryColor")
    modules = set(
        session.scalars(
            select(BusinessModule.module).where(BusinessModule.business_id == business.id, BusinessModule.enabled)
        )
    )
    sells_online = "products" in modules
    prof = profile.of(business)
    return PublicBusiness(
        id=business.id,
        name=business.name,
        industry=business.industry,
        description=prof.description or TAGLINES.get(business.industry, f"Welcome to {business.name}."),
        contact=PublicContact(logo_url=prof.logo_url, phone=prof.phone, email=prof.email,
                              address=prof.address.model_dump() if prof.address and prof.show_address else None,
                              socials={k: v for k, v in prof.socials.model_dump().items() if v}),
        hostname=hostname,
        google_verification=business.google_verification, bing_verification=business.bing_verification,
        primary_color=color if isinstance(color, str) else DEFAULT_COLOR,
        sells_online=sells_online,
        takes_bookings="bookings" in modules,
        takes_orders="menu" in modules,
        takes_reservations="reservations" in modules,
        has_listings="listings" in modules,
        has_tours="tours" in modules,
        has_events="events" in modules,
        has_memberships="memberships" in modules,
        has_gift_cards="gift_cards" in modules,
        has_packs="packs" in modules,
        has_waitlist="waitlist" in modules,
        has_schedule="bookings" in modules and bool(session.scalar(
            select(Service.id).where(Service.business_id == business.id, Service.active, Service.capacity > 1, Service.class_times != text("'[]'::jsonb")).limit(1))),
        has_reviews="reviews" in modules,
        has_invoices="invoices" in modules,
        has_waivers="waivers" in modules,
        has_rentals="rentals" in modules,
        has_loyalty="loyalty" in modules,
        has_galleries="galleries" in modules,
        takes_design_requests="requests" in modules,
        app_icon=((business.module_rules or {}).get("app") or {}).get("icon"),
        app_name=((business.module_rules or {}).get("app") or {}).get("name") or None,
        **_store_links(session, business.id),
        tax_rate=float(business.tax_rate or 0),
        tax_label=business.tax_label,
        tax_on=list(business.tax_on or []),
        credentials=footer_lines(business.travel_profile or {}),
        timezone=business.timezone,
        **_hours(session, business, modules),
        meta_pixel_id=business.meta_pixel_id,
        google_tag_id=business.google_tag_id,
        tiktok_pixel_id=business.tiktok_pixel_id,
    )


# What customers call the parts of a business that can keep their own hours.
OWN_HOURS_LABELS = {"bookings": "Appointments", "reservations": "Table reservations", "menu": "Online ordering", "rentals": "Rentals"}


def _hours(session: Session, business: Business, modules: set[str]) -> dict:
    """Opening hours for the store's footer, closed days coming up, and any module's own hours."""
    def periods(scope: str) -> list[OpenPeriod]:
        return [OpenPeriod(weekday=h.weekday, opens=h.opens.strftime("%H:%M"), closes=h.closes.strftime("%H:%M"))
                for h in module_hours.weekly(session, business.id, scope)]

    today = datetime.now(ZoneInfo(business.timezone)).date()
    closures = session.scalars(select(Closure).where(Closure.business_id == business.id, Closure.day >= today,
                                                     Closure.day <= today + timedelta(days=60)).order_by(Closure.day).limit(10))
    own = [OwnHours(label=label, hours=periods(m)) for m, label in OWN_HOURS_LABELS.items() if m in modules and module_hours.own_hours(business, m)]
    return {"hours": periods(""), "closures": [ClosedDay(day=c.day, reason=c.reason) for c in closures], "own_hours": own}


@router.post("/visit", status_code=status.HTTP_204_NO_CONTENT)
def count_visit(data: Attribution, session: SessionDep, host: HostQuery) -> None:
    """Counts a visit that arrived through a tracked link (the store calls this once per visit)."""
    business, _ = business_for_host(session, host)
    today = datetime.now(UTC).date()
    stmt = insert(MarketingVisit).values(
        business_id=business.id, day=today, source=data.source, campaign=data.campaign or "", visits=1
    )
    session.execute(
        stmt.on_conflict_do_update(
            index_elements=["business_id", "day", "source", "campaign"],
            set_={"visits": MarketingVisit.visits + 1},
        )
    )
    session.commit()


def _feed(session: Session, host: str) -> tuple[feeds.Feed, str, object]:
    business, _ = business_for_host(session, host)
    require_module(session, business, "products")
    url = store_url(session, business)
    return feeds.build(session, business, url), url, business


@router.get("/feeds/products.xml")
def product_feed_xml(session: SessionDep, host: HostQuery) -> Response:
    """The store's products for Meta, Google, TikTok and Pinterest (XML)."""
    feed, url, business = _feed(session, host)
    return Response(feeds.as_xml(feed, business, url), media_type="application/xml")  # type: ignore[arg-type]


@router.get("/feeds/products.csv")
def product_feed_csv(session: SessionDep, host: HostQuery) -> Response:
    """The same feed as a CSV file."""
    feed, _, _ = _feed(session, host)
    return Response(feeds.as_csv(feed), media_type="text/csv")
