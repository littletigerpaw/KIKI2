"""Marketing for a store (owners and admins): ad tracking IDs, product feeds for ad and shopping
platforms, and campaigns with their visits, orders and revenue.

Results come from tracked links: a campaign's link carries utm_source and utm_campaign, the
store counts the visit, and an order placed afterwards remembers where the shopper came from
(last click within 30 days, kept in the shopper's browser).
"""

import re
import uuid
from datetime import date
from typing import Annotated, Literal
from urllib.parse import urlencode

from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel, Field, model_validator
from sqlalchemy import func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app import feeds
from app.auth import CurrentUser, require_member
from app.config import get_settings
from app.db import get_session
from app.emails import store_url
from app.models import Business, BusinessModule, Campaign, Domain, MarketingVisit, Order, User

router = APIRouter(prefix="/businesses/{business_id}/marketing", tags=["marketing"])
SessionDep = Annotated[Session, Depends(get_session)]

Platform = Literal["instagram", "facebook", "tiktok", "google", "pinterest", "snapchat", "youtube", "email", "other"]
# Each platform's utm_source and utm_medium, so reports group the same way platforms do.
PLATFORMS: dict[str, tuple[str, str, str]] = {
    "instagram": ("Instagram", "instagram", "social"),
    "facebook": ("Facebook", "facebook", "social"),
    "tiktok": ("TikTok", "tiktok", "social"),
    "google": ("Google", "google", "cpc"),
    "pinterest": ("Pinterest", "pinterest", "social"),
    "snapchat": ("Snapchat", "snapchat", "social"),
    "youtube": ("YouTube", "youtube", "video"),
    "email": ("Email", "email", "email"),
    "other": ("Other", "other", "referral"),
}


# ---------- Tracking IDs ----------

class TrackingSettings(BaseModel):
    """Checked against each platform's ID format, because these go into the store's pages."""

    meta_pixel_id: str | None = Field(default=None, pattern=r"^\d{10,20}$", description="Meta (Facebook/Instagram) Pixel ID")
    google_tag_id: str | None = Field(default=None, pattern=r"^(G|AW|GT)-[A-Z0-9]{4,16}$", description="e.g. G-ABC123 or AW-123456")
    tiktok_pixel_id: str | None = Field(default=None, pattern=r"^[A-Z0-9]{15,30}$", description="TikTok Pixel ID")

    @model_validator(mode="before")
    @classmethod
    def _clean(cls, data: dict) -> dict:
        cleaned = {}
        for key, value in (data or {}).items():
            value = value.strip() if isinstance(value, str) else value
            cleaned[key] = (value.upper() if key != "meta_pixel_id" else value) if value else None
        return cleaned


class FeedInfo(BaseModel):
    xml_url: str
    csv_url: str
    items: int
    products_without_photos: int


class MarketingOverview(BaseModel):
    tracking: TrackingSettings
    store_url: str
    feed: FeedInfo | None  # None when Products & checkout is off


def _business(session: Session, user: User, business_id: uuid.UUID) -> Business:
    require_member(session, user, business_id, minimum_role="admin")
    business = session.get(Business, business_id)
    if business is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Business not found")
    return business


@router.get("", response_model=MarketingOverview)
def overview(business_id: uuid.UUID, user: CurrentUser, session: SessionDep) -> MarketingOverview:
    business = _business(session, user, business_id)
    url = store_url(session, business)
    host = session.scalar(select(Domain.hostname).where(Domain.business_id == business.id, Domain.is_primary)) or ""
    sells = session.scalar(
        select(BusinessModule.enabled).where(BusinessModule.business_id == business.id, BusinessModule.module == "products")
    )
    feed_info = None
    if sells:
        feed = feeds.build(session, business, url)
        urls = feeds.feed_urls(get_settings().public_api_url, host)
        feed_info = FeedInfo(xml_url=urls["xml"], csv_url=urls["csv"], items=len(feed.items), products_without_photos=feed.left_out)
    return MarketingOverview(
        tracking=TrackingSettings(
            meta_pixel_id=business.meta_pixel_id, google_tag_id=business.google_tag_id, tiktok_pixel_id=business.tiktok_pixel_id
        ),
        store_url=url,
        feed=feed_info,
    )


@router.put("/tracking", response_model=TrackingSettings)
def set_tracking(business_id: uuid.UUID, data: TrackingSettings, user: CurrentUser, session: SessionDep) -> TrackingSettings:
    business = _business(session, user, business_id)
    business.meta_pixel_id, business.google_tag_id, business.tiktok_pixel_id = (
        data.meta_pixel_id, data.google_tag_id, data.tiktok_pixel_id,
    )
    session.commit()
    return data


# ---------- Campaigns ----------

class CampaignIn(BaseModel):
    name: str = Field(min_length=1, max_length=120)
    platform: Platform
    landing_path: str = Field(default="/", max_length=200, pattern=r"^/[A-Za-z0-9/_?=&.-]*$")
    spend_cents: int | None = Field(default=None, ge=0, le=1_000_000_000, description="What was spent on it, in cents")
    starts_on: date | None = None
    ends_on: date | None = None
    notes: str | None = Field(default=None, max_length=1000)

    @model_validator(mode="after")
    def _dates(self) -> "CampaignIn":
        if self.starts_on and self.ends_on and self.ends_on < self.starts_on:
            raise ValueError("The campaign must end on or after its start")
        return self


class CampaignOut(CampaignIn):
    id: uuid.UUID
    code: str
    platform_name: str
    link: str
    visits: int
    orders: int
    revenue_cents: int
    conversion_rate: float | None  # orders ÷ visits
    roas: float | None  # revenue ÷ spend ("return on ad spend")


class SourceResult(BaseModel):
    source: str
    campaign: str | None
    visits: int
    orders: int
    revenue_cents: int


class CampaignReport(BaseModel):
    campaigns: list[CampaignOut]
    other_sources: list[SourceResult]  # tracked links not made in KIKI (e.g. Instagram Shop, link in bio)


def _code(session: Session, business_id: uuid.UUID, name: str) -> str:
    """A readable, unique utm_campaign, e.g. "summer-sale" or "summer-sale-2"."""
    base = re.sub(r"[^a-z0-9]+", "-", name.lower()).strip("-")[:50] or "campaign"
    taken = set(session.scalars(select(Campaign.code).where(Campaign.business_id == business_id)))
    code, n = base, 2
    while code in taken:
        code, n = f"{base}-{n}", n + 1
    return code


def _link(url: str, campaign: Campaign) -> str:
    _, source, medium = PLATFORMS[campaign.platform]
    separator = "&" if "?" in campaign.landing_path else "?"
    query = urlencode({"utm_source": source, "utm_medium": medium, "utm_campaign": campaign.code})
    return f"{url}{campaign.landing_path}{separator}{query}"


def _report(session: Session, business: Business) -> CampaignReport:
    url = store_url(session, business)
    visits: dict[tuple[str, str], int] = {
        (row.source, row.campaign): row.visits
        for row in session.execute(
            select(MarketingVisit.source, MarketingVisit.campaign, func.sum(MarketingVisit.visits).label("visits"))
            .where(MarketingVisit.business_id == business.id)
            .group_by(MarketingVisit.source, MarketingVisit.campaign)
        )
    }
    sales: dict[tuple[str, str], tuple[int, int]] = {
        (row.source, row.campaign or ""): (row.orders, int(row.revenue))
        for row in session.execute(
            select(Order.utm_source.label("source"), Order.utm_campaign.label("campaign"),
                   func.count().label("orders"), func.sum(Order.total_cents).label("revenue"))
            .where(Order.business_id == business.id, Order.utm_source.is_not(None), Order.status != "cancelled")
            .group_by(Order.utm_source, Order.utm_campaign)
        )
    }

    campaigns = list(session.scalars(select(Campaign).where(Campaign.business_id == business.id).order_by(Campaign.created_at.desc())))
    claimed: set[tuple[str, str]] = set()
    out = []
    for c in campaigns:
        key = (PLATFORMS[c.platform][1], c.code)
        claimed.add(key)
        v = visits.get(key, 0)
        orders, revenue = sales.get(key, (0, 0))
        out.append(
            CampaignOut(
                **{f: getattr(c, f) for f in CampaignIn.model_fields},
                id=c.id,
                code=c.code,
                platform_name=PLATFORMS[c.platform][0],
                link=_link(url, c),
                visits=v,
                orders=orders,
                revenue_cents=revenue,
                conversion_rate=round(orders / v, 4) if v else None,
                roas=round(revenue / c.spend_cents, 2) if c.spend_cents else None,
            )
        )

    others = []
    for key in sorted((set(visits) | set(sales)) - claimed):
        orders, revenue = sales.get(key, (0, 0))
        others.append(SourceResult(source=key[0], campaign=key[1] or None, visits=visits.get(key, 0), orders=orders, revenue_cents=revenue))
    others.sort(key=lambda r: (-r.revenue_cents, -r.visits))
    return CampaignReport(campaigns=out, other_sources=others)


def _campaign(session: Session, business_id: uuid.UUID, campaign_id: uuid.UUID) -> Campaign:
    campaign = session.scalar(select(Campaign).where(Campaign.id == campaign_id, Campaign.business_id == business_id))
    if campaign is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Campaign not found")
    return campaign


@router.get("/campaigns", response_model=CampaignReport)
def campaigns(business_id: uuid.UUID, user: CurrentUser, session: SessionDep) -> CampaignReport:
    return _report(session, _business(session, user, business_id))


@router.post("/campaigns", status_code=status.HTTP_201_CREATED, response_model=CampaignOut)
def create_campaign(business_id: uuid.UUID, data: CampaignIn, user: CurrentUser, session: SessionDep) -> CampaignOut:
    business = _business(session, user, business_id)
    campaign = Campaign(business_id=business_id, code=_code(session, business_id, data.name), **data.model_dump())
    session.add(campaign)
    try:
        session.commit()
    except IntegrityError:
        session.rollback()
        raise HTTPException(status.HTTP_409_CONFLICT, "Please try again") from None
    return next(c for c in _report(session, business).campaigns if c.id == campaign.id)


@router.put("/campaigns/{campaign_id}", response_model=CampaignOut)
def update_campaign(
    business_id: uuid.UUID, campaign_id: uuid.UUID, data: CampaignIn, user: CurrentUser, session: SessionDep
) -> CampaignOut:
    """Edits a campaign. Its tracked link (code) stays the same, so links already posted keep counting."""
    business = _business(session, user, business_id)
    campaign = _campaign(session, business_id, campaign_id)
    for key, value in data.model_dump().items():
        setattr(campaign, key, value)
    session.commit()
    return next(c for c in _report(session, business).campaigns if c.id == campaign.id)


@router.delete("/campaigns/{campaign_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_campaign(business_id: uuid.UUID, campaign_id: uuid.UUID, user: CurrentUser, session: SessionDep) -> None:
    """Removes the campaign. Its visits and orders then show under other sources."""
    _business(session, user, business_id)
    session.delete(_campaign(session, business_id, campaign_id))
    session.commit()
