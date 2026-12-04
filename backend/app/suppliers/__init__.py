"""Connections to tour operators' booking systems (Bókun, FareHarbor, Viator, Rezdy, Peek).

KIKI only talks to operators through their official APIs: it asks for live times and seats
when a customer views a tour, books in the operator's system at checkout, and cancels there.
Each platform is an adapter with the same three calls. Until a platform's adapter is built
and the agency has its keys, it's listed as not connected; the test operator stands in.
"""

from dataclasses import dataclass, field
from datetime import date, datetime

from app.config import get_settings


class SupplierError(Exception):
    """Something went wrong talking to the operator's system."""


class SupplierDown(SupplierError):
    """The operator's system can't be reached right now (KIKI falls back to a request)."""


class SoldOut(SupplierError):
    """The seats were taken between viewing and booking."""


@dataclass
class LiveSlot:
    ref: str  # the operator's id for this departure
    starts_at: datetime
    ends_at: datetime
    seats_left: int


@dataclass
class Passenger:
    type: str
    quantity: int


@dataclass
class Contact:
    name: str
    email: str
    phone: str | None
    notes: str | None = None


@dataclass
class Confirmation:
    reference: str  # the operator's booking / confirmation number
    extra: dict = field(default_factory=dict)


class Supplier:
    """One operator platform. `product` is the tour's id in that platform (the tour's supplier_ref)."""

    name: str = ""

    def availability(self, product: str, first: date, last: date, tz: str) -> list[LiveSlot]:
        raise NotImplementedError

    def book(self, product: str, slot_ref: str, passengers: list[Passenger], contact: Contact, our_ref: str) -> Confirmation:
        raise NotImplementedError

    def cancel(self, product: str, confirmation: str) -> None:
        raise NotImplementedError


PLATFORMS = {
    "bokun": ("Bókun", "Connect your Bókun account (access key and secret key from Bókun's settings)."),
    "fareharbor": ("FareHarbor", "Needs FareHarbor to approve KIKI's API access, then a key per operator."),
    "viator": ("Viator", "Needs Viator's merchant-level Partner API access."),
    "rezdy": ("Rezdy", "Needs Rezdy agent API access."),
    "peek": ("Peek", "Needs Peek's partner API access."),
    "test": ("Test operator", "A pretend operator for trying live booking (not on the live site)."),
}


def adapter(supplier: str | None) -> Supplier | None:
    """The working adapter for a platform, or None if it isn't connected yet."""
    if supplier == "test" and get_settings().app_env != "production":
        from app.suppliers.test_operator import TestOperator

        return TestOperator()
    return None
