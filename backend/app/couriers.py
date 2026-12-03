"""Booking couriers for delivery orders: DoorDash Drive, Uber Direct, or a test courier.

The restaurant keeps the customer (they ordered on its own store); a courier service just
drives the food over for a per-delivery fee. Each provider books, reports status and cancels.

- test: a pretend courier for trying everything out. It's assigned ~30s after booking, picks
  the food up ~45s after the kitchen marks it ready, and delivers ~90s later. Local only.
- doordash / uber: connected once KIKI has their developer credentials (sandbox first).
  Until then they say so clearly instead of pretending.
"""

import uuid
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta

from fastapi import HTTPException, status

from app.config import get_settings
from app.models import Business, FoodOrder

PROVIDERS = {"test": "Test courier", "doordash": "DoorDash", "uber": "Uber"}


@dataclass
class Booking:
    ref: str
    fee_cents: int
    eta: datetime  # when the food should reach the customer
    tracking_url: str | None


@dataclass
class Snapshot:
    status: str  # requested | assigned | picked_up | delivered | cancelled | failed
    courier_name: str | None = None


def available() -> dict[str, tuple[bool, str]]:
    """Each provider: can it be used right now, and a short note for the settings screen."""
    local = get_settings().app_env != "production"
    return {
        "test": (local, "Pretend deliveries for trying things out (not available on the live site)."),
        "doordash": (False, "Coming soon: KIKI is being connected to DoorDash Drive."),
        "uber": (False, "Coming soon: KIKI is being connected to Uber Direct."),
    }


def _not_connected(provider: str) -> HTTPException:
    return HTTPException(status.HTTP_503_SERVICE_UNAVAILABLE, f"{PROVIDERS.get(provider, provider)} isn't connected to KIKI yet")


def book(provider: str, business: Business, order: FoodOrder, ready_at: datetime) -> Booking:
    if not available().get(provider, (False, ""))[0]:
        raise _not_connected(provider)
    # test courier
    return Booking(ref=f"test_{uuid.uuid4().hex[:12]}", fee_cents=699, eta=ready_at + timedelta(minutes=25), tracking_url=None)


def check(order: FoodOrder, now: datetime | None = None) -> Snapshot:
    """The courier's current status."""
    provider = order.courier_provider or ""
    if order.courier_status in ("delivered", "cancelled", "failed"):
        return Snapshot(order.courier_status, order.courier_name)
    if provider != "test":
        raise _not_connected(provider)
    now = now or datetime.now(UTC)
    status_now = order.courier_status or "requested"
    name = order.courier_name
    if status_now == "requested" and order.courier_requested_at and now - order.courier_requested_at >= timedelta(seconds=30):
        status_now, name = "assigned", "Alex (test courier)"
    if status_now == "assigned" and order.status == "ready" and now - order.updated_at >= timedelta(seconds=45):
        status_now = "picked_up"
    if status_now == "picked_up" and order.status == "out_for_delivery" and now - order.updated_at >= timedelta(seconds=90):
        status_now = "delivered"
    return Snapshot(status_now, name)


def cancel(order: FoodOrder) -> None:
    if order.courier_provider != "test" and order.courier_status not in ("delivered", "cancelled", "failed"):
        raise _not_connected(order.courier_provider or "")
