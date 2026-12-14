"""KIKI's own subscriptions: what each business pays KIKI (Stripe Billing on KIKI's Stripe account).

Separate from `payments`, where customers pay businesses. Here the business is the customer:
- It picks a plan (monthly or yearly) and how its site gets designed, each a one-time fee:
  KIKI Studio access to build it yourself ($100), a quick-start design by KIKI ($300) or a custom
  design by KIKI ($2,000). Both KIKI designs include Studio access to keep editing; Premium
  includes everything. The Studio fee isn't charged until Studio launches (settings.studio_live).
- Signing up and managing the plan happen on Stripe's hosted pages (Checkout and the billing
  portal), so card details never touch KIKI.
- Stripe is the source of truth: `sync` copies the subscription onto the business, after Checkout,
  from webhooks, and when the billing page is opened.

Prices live here and become Stripe products/prices on first use (found again by lookup key), so
changing a price means a new lookup key (Stripe prices can't be edited).
"""

import time
from dataclasses import dataclass, field
from datetime import UTC, datetime

from app import stripe_pay
from app.config import get_settings
from app.models import Business

VERSION = "v2"  # bump when prices change: creates new Stripe prices, existing subscribers keep theirs


@dataclass(frozen=True)
class Plan:
    key: str
    name: str
    monthly_cents: int
    yearly_cents: int  # about 20% off 12 months
    fee_percent: float  # KIKI's cut of the business's online sales
    tagline: str
    features: list[str] = field(default_factory=list)


# One-time design prices (also in DESIGNS below), named in the plans' features.
STUDIO_CENTS, QUICK_CENTS, CUSTOM_CENTS = 10000, 30000, 200000


def _usd(cents: int) -> str:
    return f"${cents // 100:,}"


PLANS: dict[str, Plan] = {p.key: p for p in [
    Plan("starter", "Starter", 2900, 27800, 2.0, "Everything to start selling online",
         ["Website, online store and booking pages", "Card, Apple Pay and Google Pay checkout", "All your industry tools", "2% KIKI fee on online sales", "Email support",
          f"Design your site with KIKI Studio: {_usd(STUDIO_CENTS)} one-time (free with a KIKI design)"]),
    Plan("growth", "Growth", 7900, 75800, 1.0, "For businesses ready to grow",
         ["Everything in Starter", "24/7 AI support assistant", "AI writing help for your site, blog and photo descriptions", "Marketing and ad tracking tools", "1% KIKI fee on online sales"]),
    Plan("pro", "Pro", 14900, 143000, 0.5, "More tools for busy teams",
         ["Everything in Growth", "Sell in store: KIKI Register, card readers, barcode scanning, customer screen", "Advanced reports", "Advanced protection: block countries and IPs, stricter fraud limits at checkout", "Priority support", "0.5% KIKI fee on online sales"]),
    Plan("premium", "Premium", 29900, 287000, 0.0, "Done for you, no KIKI fees",
         ["Everything in Pro (including selling in store)", f"Custom design by KIKI included ({_usd(CUSTOM_CENTS)} value)",
          f"KIKI Studio included ({_usd(STUDIO_CENTS)} value)", "Dedicated account manager", "No KIKI fee on online sales"]),
]}


@dataclass(frozen=True)
class Design:
    key: str
    name: str
    price_cents: int  # one-time; 0 = included
    description: str


DESIGNS: dict[str, Design] = {d.key: d for d in [
    Design("studio", "Build it yourself with KIKI Studio", STUDIO_CENTS, "Lifetime access to KIKI Studio: pick a starter design and make it yours in the editor."),
    Design("quick", "Quick-start design by KIKI", QUICK_CENTS, "Our designers set up your site from your logo, photos and colors in about a week. Includes KIKI Studio."),
    Design("custom", "Custom design by KIKI", CUSTOM_CENTS, "A one-of-a-kind site designed around your brand, with two rounds of changes. Includes KIKI Studio."),
]}

ACTIVE = ("trialing", "active", "past_due")  # the business has a plan


def design_cost(plan: str, design: str, business: Business | None = None) -> int:
    """What the design costs now. Premium includes every design; Studio access is bought once and
    isn't charged before Studio launches."""
    if plan == "premium":
        return 0
    if design == "studio" and (not get_settings().studio_live or (business is not None and business.studio_access)):
        return 0
    return DESIGNS[design].price_cents


def has_studio(business: Business) -> bool:
    return business.studio_access or business.plan == "premium"


IN_STORE_PLANS = ("pro", "premium")


def protection_allowed(business: Business) -> bool:
    """Advanced protection (a store's own firewall rules) comes with Pro and Premium, like selling in store."""
    return in_store_allowed(business)


AI_PLANS = ("growth", "pro", "premium")


def ai_allowed(business: Business) -> bool:
    """AI writing help comes with Growth and up. Locally, a business without a plan can try it."""
    if business.subscription_status in ACTIVE:
        return business.plan in AI_PLANS
    return get_settings().app_env != "production" and business.subscription_status == "none"


def in_store_allowed(business: Business) -> bool:
    """The In store workspace (Register, card readers, scanning, customer screen) is on Pro and Premium.
    Locally, a business that hasn't chosen a plan gets everything, for trying things out."""
    if business.subscription_status in ACTIVE:
        return business.plan in IN_STORE_PLANS
    return get_settings().app_env != "production" and business.subscription_status == "none"


def fee_percent(business: Business) -> float:
    """KIKI's cut of this business's online sales."""
    if business.subscription_status in ACTIVE and business.plan in PLANS:
        return PLANS[business.plan].fee_percent
    return get_settings().platform_fee_percent


# ---------- Stripe objects (on KIKI's own account) ----------

_prices: dict[str, str] = {}


def _lookup(kind: str, key: str, interval: str | None = None) -> str:
    return f"kiki_{VERSION}_{kind}_{key}" + (f"_{interval}" if interval else "")


@stripe_pay._wrap
def price_id(lookup_key: str, product_name: str, amount: int, interval: str | None, sibling: str | None = None) -> str:
    """The Stripe price for this lookup key, created the first time it's needed. A plan's monthly
    and yearly prices share one product (`sibling` is the other one's lookup key)."""
    if lookup_key in _prices:
        return _prices[lookup_key]
    client = stripe_pay._client()
    found = {p.lookup_key: p for p in client.v1.prices.list({"lookup_keys": [k for k in (lookup_key, sibling) if k], "active": True, "limit": 2}).data}
    if lookup_key in found:
        price = found[lookup_key]
    else:
        if sibling in found:
            product_id = found[sibling].product
        else:
            product_id = client.v1.products.create({"name": product_name, "metadata": {"kiki": lookup_key.rsplit("_", 1)[0] if sibling else lookup_key}}).id
        params: dict = {"product": product_id, "currency": "usd", "unit_amount": amount, "lookup_key": lookup_key,
                        "transfer_lookup_key": True, "metadata": {"kiki": lookup_key}}
        if interval:
            params["recurring"] = {"interval": interval}
        price = client.v1.prices.create(params)
    _prices[lookup_key] = price.id
    return price.id


def plan_price(plan: str, interval: str) -> str:
    p = PLANS[plan]
    other = "year" if interval == "month" else "month"
    return price_id(_lookup("plan", plan, interval), f"KIKI {p.name}", p.yearly_cents if interval == "year" else p.monthly_cents,
                    interval, sibling=_lookup("plan", plan, other))


def design_price(design: str) -> str:
    d = DESIGNS[design]
    return price_id(_lookup("design", design), d.name.replace("by KIKI", "(KIKI)"), d.price_cents, None)


def plan_from_price(lookup_key: str | None) -> tuple[str, str] | None:
    """'kiki_v1_plan_growth_month' -> ('growth', 'month')."""
    parts = (lookup_key or "").split("_")
    if len(parts) == 5 and parts[0] == "kiki" and parts[2] == "plan" and parts[3] in PLANS:
        return parts[3], parts[4]
    return None


@stripe_pay._wrap
def customer_id(business: Business, email: str) -> str:
    """The business as a KIKI customer (created once)."""
    if business.billing_customer_id:
        return business.billing_customer_id
    c = stripe_pay._client().v1.customers.create({"email": email, "name": business.name, "metadata": {"kiki_business": str(business.id)}})
    business.billing_customer_id = c.id
    return c.id


@stripe_pay._wrap
def checkout_url(business: Business, email: str, plan: str, interval: str, design: str, back: str) -> str:
    """Stripe Checkout for a new subscription (with the design package on the first invoice),
    or, for a business that already has a plan, just the design package."""
    client = stripe_pay._client()
    meta = {"kiki_business": str(business.id), "plan": plan, "design": design}
    design_line = [{"price": design_price(design), "quantity": 1}] if design_cost(plan, design, business) else []
    common = {
        "customer": customer_id(business, email),
        "success_url": f"{back}?checkout={{CHECKOUT_SESSION_ID}}",
        "cancel_url": back,
        "metadata": meta,
    }
    if business.subscription_status in ACTIVE:
        session = client.v1.checkout.sessions.create({**common, "mode": "payment", "line_items": design_line,
                                                      "payment_intent_data": {"metadata": meta}})
    else:
        sub: dict = {"metadata": meta}
        if not business.had_trial and get_settings().trial_days:
            sub["trial_period_days"] = get_settings().trial_days
        session = client.v1.checkout.sessions.create({
            **common, "mode": "subscription",
            "line_items": [{"price": plan_price(plan, interval), "quantity": 1}, *design_line],
            "subscription_data": sub, "allow_promotion_codes": True, "payment_method_collection": "always",
        })
    return session.url


_portal_config: str | None = None


@stripe_pay._wrap
def portal_url(business: Business, back: str) -> str:
    """Stripe's billing portal: change plan, update the card, see invoices, cancel."""
    global _portal_config
    client = stripe_pay._client()
    if _portal_config is None:
        mine = [c for c in client.v1.billing_portal.configurations.list({"limit": 100}).data if (c.metadata or {}).get("kiki") == VERSION]
        if mine:
            _portal_config = mine[0].id
        else:
            products = []
            for plan in PLANS:
                prices = [plan_price(plan, "month"), plan_price(plan, "year")]
                product = client.v1.prices.retrieve(prices[0]).product
                products.append({"product": product if isinstance(product, str) else product.id, "prices": prices})
            _portal_config = client.v1.billing_portal.configurations.create({
                "business_profile": {"headline": "Manage your KIKI plan"},
                "features": {
                    "invoice_history": {"enabled": True},
                    "payment_method_update": {"enabled": True},
                    "customer_update": {"enabled": True, "allowed_updates": ["email", "address", "tax_id"]},
                    "subscription_cancel": {"enabled": True, "mode": "at_period_end"},
                    "subscription_update": {"enabled": True, "default_allowed_updates": ["price"], "products": products,
                                            "proration_behavior": "create_prorations"},
                },
                "metadata": {"kiki": VERSION},
            }).id
    assert business.billing_customer_id
    return client.v1.billing_portal.sessions.create({"customer": business.billing_customer_id, "return_url": back, "configuration": _portal_config}).url


# ---------- Keeping the business in sync with Stripe ----------

_synced: dict[str, float] = {}


def _when(ts: int | None) -> datetime | None:
    return datetime.fromtimestamp(ts, UTC) if ts else None


@stripe_pay._wrap
def sync(business: Business, force: bool = False) -> None:
    """Copies the subscription from Stripe onto the business (at most every minute unless forced)."""
    if not business.subscription_id or (not force and time.monotonic() - _synced.get(business.subscription_id, -1e9) < 60):
        return
    sub = stripe_pay._client().v1.subscriptions.retrieve(business.subscription_id)
    _synced[business.subscription_id] = time.monotonic()
    apply(business, sub)


def apply(business: Business, sub) -> None:  # type: ignore[no-untyped-def]
    item = sub["items"]["data"][0] if sub["items"]["data"] else None
    found = plan_from_price(item["price"]["lookup_key"]) if item else None
    if found:
        business.plan, business.billing_interval = found
    business.subscription_id = sub["id"]
    business.subscription_status = sub["status"]
    business.cancel_at_period_end = bool(sub.get("cancel_at_period_end")) or bool(sub.get("cancel_at"))
    business.trial_ends_at = _when(sub.get("trial_end"))
    business.renews_at = _when((item or {}).get("current_period_end") or sub.get("current_period_end"))
    if sub["status"] in ("trialing", "active", "past_due", "canceled"):
        business.had_trial = business.had_trial or bool(sub.get("trial_end"))


@stripe_pay._wrap
def finish_checkout(business: Business, session_id: str) -> bool:
    """After Stripe Checkout sends the owner back: record what they bought. False if it isn't theirs."""
    session = stripe_pay._client().v1.checkout.sessions.retrieve(session_id)
    meta = session.metadata or {}
    if meta.get("kiki_business") != str(business.id) or session.status != "complete":
        return False
    paid_design = meta.get("design") in ("quick", "custom") or (meta.get("plan") == "premium" and meta.get("design") == "custom")
    if paid_design and business.design_status == "none":
        business.design_choice, business.design_status = meta.get("design", "custom"), "paid"
    elif meta.get("design") == "studio" and business.design_status == "none":
        business.design_choice = "studio"
    if meta.get("design") in ("quick", "custom") or (meta.get("design") == "studio" and get_settings().studio_live):
        business.studio_access = True  # the Studio fee, or a KIKI design (which includes Studio)
    if session.mode == "subscription" and session.subscription:
        business.subscription_id = session.subscription if isinstance(session.subscription, str) else session.subscription.id
        sync(business, force=True)
    return True
