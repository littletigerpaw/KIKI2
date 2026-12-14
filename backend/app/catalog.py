"""The industries KIKI serves and the modules (tools) a business can switch on."""

from typing import Literal

Industry = Literal[
    "retail", "beauty", "fitness", "restaurant", "nightlife", "wellness", "pets", "home_services", "education", "auto",
    "stays", "creative", "tattoo", "kids", "real_estate", "travel", "services", "other",
]
Module = Literal["products", "bookings", "tours", "menu", "reservations", "listings", "memberships", "packs", "events", "gift_cards", "reviews", "invoices", "waivers", "rentals", "reminders", "waitlist", "loyalty", "galleries", "requests"]
Role = Literal["owner", "admin", "staff", "bookkeeper"]

INDUSTRIES: dict[str, str] = {
    "retail": "Clothing & retail",
    "beauty": "Beauty & makeup",
    "fitness": "Fitness, gyms & studios",
    "restaurant": "Restaurant & food",
    "nightlife": "Clubs, bars & venues",
    "wellness": "Spa, massage & wellness",
    "pets": "Pet grooming & care",
    "home_services": "Home services & trades",
    "education": "Lessons, tutoring & classes",
    "auto": "Auto repair & detailing",
    "stays": "Hotels, B&Bs & vacation rentals",
    "creative": "Photography & creative",
    "tattoo": "Tattoo & piercing",
    "kids": "Kids activities & parties",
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
    "loyalty": "Loyalty & rewards",
    "galleries": "Client galleries",
    "requests": "Custom design requests",
}

# What a new business starts with, based on its industry. It can change these any time.
DEFAULT_MODULES: dict[str, list[str]] = {
    "retail": ["products", "gift_cards", "reviews"],
    "beauty": ["products", "bookings", "gift_cards", "reviews", "waivers", "reminders", "loyalty"],
    "fitness": ["bookings", "packs", "memberships", "products", "gift_cards", "reviews", "waivers", "reminders", "waitlist"],
    "restaurant": ["menu", "reservations", "gift_cards", "reviews", "reminders", "loyalty"],
    "nightlife": ["events", "reservations", "memberships", "gift_cards", "reviews", "waitlist", "reminders", "invoices"],  # invoices: quotes for venue hire
    "wellness": ["bookings", "packs", "memberships", "products", "gift_cards", "reviews", "waivers", "reminders"],
    "pets": ["bookings", "packs", "memberships", "products", "gift_cards", "reviews", "waivers", "reminders", "waitlist", "rentals"],  # rentals: boarding
    "home_services": ["bookings", "packs", "memberships", "invoices", "reviews", "reminders", "gift_cards"],
    "education": ["bookings", "events", "packs", "invoices", "waivers", "reminders", "waitlist", "gift_cards"],
    "auto": ["bookings", "packs", "memberships", "invoices", "reviews", "reminders", "gift_cards", "loyalty"],
    "stays": ["rentals", "gift_cards", "reviews", "waivers", "reminders"],
    "creative": ["bookings", "galleries", "invoices", "products", "reviews", "waivers", "gift_cards", "reminders"],
    "tattoo": ["bookings", "requests", "invoices", "products", "waivers", "gift_cards", "reviews", "reminders", "waitlist"],
    "kids": ["bookings", "events", "packs", "memberships", "waivers", "waitlist", "reminders", "gift_cards"],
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
