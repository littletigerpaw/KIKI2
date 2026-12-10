"""KIKI Platforms API. Run locally with:  uv run uvicorn app.main:app --reload"""

from fastapi import FastAPI, Request
from fastapi.concurrency import run_in_threadpool
from fastapi.responses import JSONResponse
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles
from sqlalchemy import text

from app.api import admin, agency, bot, billing, booking_shop, displays, documents, domains, pos, taxes, reminders, rentals, waivers, events, gift_cards, packs, waitlist, classes, hours, overview, my_shop, profile, reports, people, newsletters, availability, loyalty, shipping_settings, cart_reminders, checkin, reviews, members, members_shop, bookings, businesses, customers, dev, listings, listings_shop, marketing, me, menu, menu_shop, orders, payments, products, public, sales, shop, sites, staff_profiles, stats, team, timeclock, tickets, tours, tours_shop, uploads
from app import ops
from app.auth import REQUEST_METHOD
from app.config import get_settings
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


if get_settings().app_env != "production":
    # The local web app (Next.js) runs on a different port and calls this API from the browser.
    app.add_middleware(
        CORSMiddleware,
        allow_origin_regex=r"^http://([a-z0-9-]+\.)*localhost(:\d+)?$",
        allow_methods=["*"],
        allow_headers=["*"],
    )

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

