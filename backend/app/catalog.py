"""The industries KIKI serves and the modules (tools) a business can switch on."""

from typing import Literal

Industry = Literal["retail", "beauty", "fitness", "restaurant", "real_estate", "travel", "services", "other"]
Module = Literal["products", "bookings", "tours", "menu", "reservations", "listings", "memberships", "packs", "events", "gift_cards", "reviews", "invoices", "waivers", "rentals", "reminders", "waitlist"]
Role = Literal["owner", "admin", "staff"]

INDUSTRIES: dict[str, str] = {
    "retail": "Clothing & retail",
    "beauty": "Beauty & makeup",
    "fitness": "Fitness, gyms & studios",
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
    "packs": "Class packs & credits",
    "events": "Events & tickets",
    "gift_cards": "Gift cards",
    "reviews": "Reviews",
    "invoices": "Quotes & invoices",
    "waivers": "Waivers & forms",
    "rentals": "Rentals",
    "reminders": "Reminders",
    "waitlist": "Waitlists",
}

# What a new business starts with, based on its industry. It can change these any time.
DEFAULT_MODULES: dict[str, list[str]] = {
    "retail": ["products", "gift_cards", "reviews"],
    "beauty": ["products", "bookings", "gift_cards", "reviews", "waivers", "reminders"],
    "fitness": ["bookings", "packs", "memberships", "products", "gift_cards", "reviews", "waivers", "reminders", "waitlist"],
    "restaurant": ["menu", "reservations", "gift_cards", "reviews", "reminders"],
    "real_estate": ["listings"],
    "travel": ["tours", "gift_cards", "reviews", "waivers", "reminders", "waitlist"],
    "services": ["bookings", "packs", "gift_cards", "reviews", "invoices", "waivers", "reminders"],
    "other": [],
}

# Addresses businesses can't claim, because KIKI needs them.
RESERVED_SLUGS = {
    "www", "api", "app", "admin", "dashboard", "kiki", "mail", "email", "help", "support",
    "status", "static", "assets", "cdn", "docs", "blog", "login", "signup", "account", "billing",
}
