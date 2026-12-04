"""A pretend operator booking system, for trying live tours before a real platform is connected.

Every product has departures at 9:00 and 14:00 each day for 3 weeks, 12 seats each, some
already partly or fully booked. Bookings made through KIKI take seats here. Products whose id
contains "down" act unreachable; "flaky" ones show times but fail when booking.
State lives in memory, so it resets when the API restarts.
"""

import hashlib
import uuid
from datetime import date, datetime, time, timedelta
from zoneinfo import ZoneInfo

from app.suppliers import Confirmation, Contact, LiveSlot, Passenger, SoldOut, Supplier, SupplierDown

SEATS = 12
TIMES = (time(9, 0), time(14, 0))
DAYS = 21
TAKEN: dict[tuple[str, str], int] = {}  # (product, slot) -> seats booked through KIKI
BOOKINGS: dict[str, tuple[str, str, int]] = {}  # confirmation -> (product, slot, seats)


def _already(product: str, slot: str) -> int:
    """Seats other agencies/customers took (stable per departure)."""
    return int(hashlib.sha256(f"{product}:{slot}".encode()).hexdigest(), 16) % (SEATS + 3)


def seats_left(product: str, slot: str) -> int:
    return max(SEATS - _already(product, slot) - TAKEN.get((product, slot), 0), 0)


class TestOperator(Supplier):
    name = "Test operator"

    def availability(self, product: str, first: date, last: date, tz: str) -> list[LiveSlot]:
        if "down" in product:
            raise SupplierDown("The test operator is offline")
        zone = ZoneInfo(tz)
        today = datetime.now(zone).date()
        slots = []
        day = max(first, today)
        while day <= min(last, today + timedelta(days=DAYS)):
            for t in TIMES:
                start = datetime.combine(day, t, tzinfo=zone)
                ref = start.strftime("%Y%m%d%H%M")
                if start > datetime.now(zone):  # sold-out departures too, like real systems report them
                    slots.append(LiveSlot(ref=ref, starts_at=start, ends_at=start + timedelta(hours=3), seats_left=seats_left(product, ref)))
            day += timedelta(days=1)
        return slots

    def book(self, product: str, slot_ref: str, passengers: list[Passenger], contact: Contact, our_ref: str) -> Confirmation:
        if "down" in product or "flaky" in product:
            raise SupplierDown("The test operator didn't answer")
        wanted = sum(p.quantity for p in passengers)
        if wanted > seats_left(product, slot_ref):
            raise SoldOut("Not enough seats")
        TAKEN[(product, slot_ref)] = TAKEN.get((product, slot_ref), 0) + wanted
        code = f"TEST-{uuid.uuid4().hex[:6].upper()}"
        BOOKINGS[code] = (product, slot_ref, wanted)
        return Confirmation(reference=code)

    def cancel(self, product: str, confirmation: str) -> None:
        if "down" in product:
            raise SupplierDown("The test operator is offline")
        if (booked := BOOKINGS.pop(confirmation, None)) is not None:
            p, slot, seats = booked
            TAKEN[(p, slot)] = max(TAKEN.get((p, slot), 0) - seats, 0)
