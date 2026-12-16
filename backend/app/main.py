"""KIKI Platforms API. Run locally with:  uv run uvicorn app.main:app --reload"""

from fastapi import FastAPI, Request
from fastapi.concurrency import run_in_threadpool
from fastapi.responses import JSONResponse
from fastapi.staticfiles import StaticFiles
from sqlalchemy import text

from app.api import ab_tests, assistant as assistant_api, site_comments, books as books_api, storage_cleaner, studio_live, ai as ai_api, posts, saved_sections, site_messages, app_builds, app_listings, app_settings, design_requests, galleries, progress, admin, agency, announcements, bot, design_orders, guest_lists, home_visits, jobs, profiles, protection, rooms, venue_hire, security, support, billing, booking_shop, displays, documents, domains, pos, taxes, reminders, rentals, waivers, events, gift_cards, packs, waitlist, classes, hours, overview, my_shop, profile, reports, people, newsletters, availability, loyalty, shipping_settings, cart_reminders, checkin, reviews, members, members_shop, bookings, businesses, customers, dev, listings, listings_shop, marketing, me, menu, menu_shop, orders, payments, products, public, sales, shop, sites, staff_profiles, stats, team, timeclock, tickets, tours, tours_shop, uploads
from app import firewall, ops
from app.auth import REQUEST_METHOD
from app.config import get_settings
from app.cors import KikiCORS
from app.db import SessionLocal

app = FastAPI(
    title="KIKI Platforms API",
    version="0.1.0",
    description="The multi-tenant core: businesses, team members, customers, products, sales, orders, sites and domains.",
)


@app.middleware("http")
async def catch_unexpected_errors(request: Request, call_next):  # noqa: ANN001, ANN201
    """Anything that wasn't handled is saved for the KIKI admin (Errors) and the person gets a plain message.
    Added before CORS so the answer still reaches the browser."""
    REQUEST_METHOD.set(request.method)  # support views may only read (app/auth.py)
    try:
        return await call_next(request)
    except Exception as exc:  # noqa: BLE001
        error_id = await run_in_threadpool(ops.record_exception, exc, ops.route_of(request), request)
        ref = str(error_id)[:8] if error_id else None
        return JSONResponse({"detail": f"Something went wrong on our side. We've been told{f' (ref {ref})' if ref else ''}.",
                             "error_id": ref}, status_code=500)


@app.middleware("http")
async def kiki_firewall(request: Request, call_next):  # noqa: ANN001, ANN201
    """KIKI's own firewall (app/firewall.py): blocked networks, limits per IP, security headers.
    Added before CORS so its answers still reach the browser."""
    if firewall.active() and not firewall.EXEMPT.match(request.url.path) and await run_in_threadpool(firewall.enabled):
        ip = firewall.client_ip(request)
        if await run_in_threadpool(firewall.blocked, ip):
            await run_in_threadpool(firewall.record, ip, "blocked", request.url.path)
            return JSONResponse({"detail": "Access from your network is blocked. If this is a mistake, contact KIKI support."}, status_code=403)
        rule = firewall.over_limit(request, ip)
        if rule is not None:
            await run_in_threadpool(firewall.record, ip, rule.name, request.url.path)
            return JSONResponse({"detail": "Too many requests. Please wait a moment and try again."}, status_code=429,
                                headers={"Retry-After": str(firewall.retry_after(rule))})
        stop = await run_in_threadpool(firewall.store_check, request, ip)  # the store's own rules (Advanced protection)
        if stop is not None:
            code, rule_name, store = stop
            await run_in_threadpool(firewall.record, ip, rule_name, request.url.path, store)
            if code == 429:
                return JSONResponse({"detail": "Too many tries. Please wait a few minutes and try again."}, status_code=429,
                                    headers={"Retry-After": str(firewall.retry_after(firewall.STRICT_CHECKOUT))})
            return JSONResponse({"detail": "This store isn't available from your network or location."}, status_code=403)
        response = await call_next(request)
        if response.status_code == 401:
            firewall.failed_sign_in(ip)
    else:
        response = await call_next(request)
    for name, value in firewall.SECURITY_HEADERS.items():
        response.headers.setdefault(name, value)
    if get_settings().app_env == "production":
        response.headers.setdefault("Strict-Transport-Security", "max-age=31536000; includeSubDomains")
    return response


# Which web pages may call the API from a browser: KIKI's app, every store's address and connected
# domains (app/cors.py). Added last, so it wraps everything (its answers carry the CORS headers).
app.add_middleware(KikiCORS, allow_methods=["*"], allow_headers=["*"], max_age=3600)

app.include_router(me.router)
app.include_router(businesses.router)
app.include_router(sites.router)
app.include_router(team.router)
app.include_router(customers.router)
app.include_router(products.router)
app.include_router(sales.router)
app.include_router(orders.router)
app.include_router(uploads.router)
app.include_router(stats.router)
app.include_router(timeclock.router)
app.include_router(marketing.router)
app.include_router(bookings.router)
app.include_router(booking_shop.router)
app.include_router(staff_profiles.router)
app.include_router(menu.router)
app.include_router(menu_shop.router)
app.include_router(listings.router)
app.include_router(listings_shop.router)
app.include_router(tours.router)
app.include_router(events.router)
app.include_router(members.router)
app.include_router(members_shop.router)
app.include_router(gift_cards.router)
app.include_router(packs.router)
app.include_router(waitlist.router)
app.include_router(classes.router)
app.include_router(hours.router)
app.include_router(overview.router)
app.include_router(my_shop.router)
app.include_router(profile.router)
app.include_router(reports.router)
app.include_router(people.router)
app.include_router(newsletters.router)
app.include_router(availability.router)
app.include_router(loyalty.router)
app.include_router(shipping_settings.router)
app.include_router(cart_reminders.router)
app.include_router(checkin.router)
app.include_router(reviews.router)
app.include_router(documents.router)
app.include_router(waivers.router)
app.include_router(rentals.router)
app.include_router(reminders.router)
app.include_router(admin.router)
app.include_router(admin.public_router)
app.include_router(bot.router)
app.include_router(bot.public_router)
app.include_router(security.router)
app.include_router(design_orders.router)
app.include_router(design_orders.admin_router)
app.include_router(support.router)
app.include_router(support.admin_router)
app.include_router(announcements.router)
app.include_router(announcements.public_router)
app.include_router(protection.router)
app.include_router(guest_lists.router)
app.include_router(venue_hire.router)
app.include_router(rooms.router)
app.include_router(profiles.router)
app.include_router(jobs.router)
app.include_router(progress.router)
app.include_router(galleries.router)
app.include_router(design_requests.router)
app.include_router(app_settings.router)
app.include_router(app_listings.router)
app.include_router(app_listings.admin_router)
app.include_router(app_builds.router)
app.include_router(site_messages.router)
app.include_router(saved_sections.router)
app.include_router(site_comments.router)
app.include_router(assistant_api.router)
app.include_router(posts.router)
app.include_router(ai_api.router)
app.include_router(ab_tests.router)
app.include_router(books_api.router)
app.include_router(storage_cleaner.router)
app.include_router(studio_live.router)
app.include_router(home_visits.router)
app.include_router(pos.router)
app.include_router(displays.router)
app.include_router(taxes.router)
app.include_router(tickets.router)
app.include_router(tours_shop.router)
app.include_router(agency.router)
app.include_router(payments.router)
app.include_router(billing.router)
app.include_router(domains.router)
app.include_router(public.router)
app.include_router(shop.router)


if get_settings().app_env != "production":
    app.include_router(dev.router)

# Uploaded photos (local storage; production serves these from cloud storage instead).
if get_settings().storage_mode == "local":  # in production photos are served from cloud storage
    _uploads = uploads.upload_root()
    _uploads.mkdir(parents=True, exist_ok=True)
    app.mount("/uploads", StaticFiles(directory=_uploads), name="uploads")


@app.get("/health", tags=["platform"])
def health() -> dict[str, str]:
    """Is the API up, and can it reach the database?"""
    with SessionLocal() as session:
        session.execute(text("SELECT 1"))
    return {"status": "ok"}

