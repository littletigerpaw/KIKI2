"""KIKI Platforms API. Run locally with:  uv run uvicorn app.main:app --reload"""

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from sqlalchemy import text

from app.api import businesses, customers, me, orders, products, public, sales, shop, sites, team
from app.config import get_settings
from app.db import SessionLocal

app = FastAPI(
    title="KIKI Platforms API",
    version="0.1.0",
    description="The multi-tenant core: businesses, team members, customers, products, sales, orders, sites and domains.",
)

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
app.include_router(public.router)
app.include_router(shop.router)


@app.get("/health", tags=["platform"])
def health() -> dict[str, str]:
    """Is the API up, and can it reach the database?"""
    with SessionLocal() as session:
        session.execute(text("SELECT 1"))
    return {"status": "ok"}
