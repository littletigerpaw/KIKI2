"""The industries KIKI serves and the modules (tools) a business can switch on."""

from typing import Literal

Industry = Literal["retail", "beauty", "restaurant", "real_estate", "travel", "services", "other"]
Module = Literal["products", "bookings", "tours", "menu", "reservations", "listings", "memberships", "events", "gift_cards", "reviews", "invoices", "waivers", "rentals"]
Role = Literal["owner", "admin", "staff"]

INDUSTRIES: dict[str, str] = {
    "retail": "Clothing & retail",
    "beauty": "Beauty & makeup",
    "restaurant": "Restaurant & food",
    "real_estate": "Real estate",
    "travel": "Tours & travel",
    "services": "Services & appointments",
    "other": "Something else",
}

MODULES: dict[str, str] = {
    "products": "Products & checkout",
    "bookings": "Bookings & appointments",
    "tours": "Tours & trips",
    "menu": "Menu & online ordering",
    "reservations": "Table reservations",
    "listings": "Property listings",
    "memberships": "Memberships & subscriptions",
    "events": "Events & tickets",
    "gift_cards": "Gift cards",
    "reviews": "Reviews",
    "invoices": "Quotes & invoices",
    "waivers": "Waivers & forms",
    "rentals": "Rentals",
}

# What a new business starts with, based on its industry. It can change these any time.
DEFAULT_MODULES: dict[str, list[str]] = {
    "retail": ["products", "gift_cards", "reviews"],
    "beauty": ["products", "bookings", "gift_cards", "reviews", "waivers"],
    "restaurant": ["menu", "reservations", "gift_cards", "reviews"],
    "real_estate": ["listings"],
    "travel": ["tours", "gift_cards", "reviews", "waivers"],
    "services": ["bookings", "gift_cards", "reviews", "invoices", "waivers"],
    "other": [],
}

# Addresses businesses can't claim, because KIKI needs them.
RESERVED_SLUGS = {
    "www", "api", "app", "admin", "dashboard", "kiki", "mail", "email", "help", "support",
    "status", "static", "assets", "cdn", "docs", "blog", "login", "signup", "account", "billing",
}
