import type { PublicBusiness } from "@/lib/types";

export interface StoreLink { label: string; href: string }

/** The main thing to do here (by industry), then everything else the store offers: for the
 * home page's buttons and the header's call to action. */
export function actions(b: PublicBusiness, base: string): StoreLink[] {
  const out: StoreLink[] = [];
  const add = (on: boolean, label: string, path: string) => {
    if (on && !out.some((a) => a.href === `${base}${path}`)) out.push({ label, href: `${base}${path}` });
  };
  const lead: Record<string, () => void> = {
    restaurant: () => { add(b.takes_orders, "Order online", "/menu"); add(b.takes_reservations, "Reserve a table", "/reserve"); },
    nightlife: () => { add(b.has_events, "Get tickets", "/events"); add(b.takes_reservations, "Book a table", "/reserve"); },
    fitness: () => add(b.has_schedule, "See the class schedule", "/schedule"),
    education: () => add(b.has_schedule, "See class times", "/schedule"),
    kids: () => add(b.has_schedule, "See what's on", "/schedule"),
    stays: () => add(b.has_rentals, "Check availability", "/rentals"),
    retail: () => add(b.sells_online, "Shop now", "/products"),
    real_estate: () => add(b.has_listings, "Browse homes", "/listings"),
    travel: () => add(b.has_tours, "Find a tour", "/tours"),
    tattoo: () => add(!!b.takes_design_requests, "Request a design", "/design-request"),
  };
  lead[b.industry]?.();
  add(b.takes_bookings, "Book now", "/book");
  add(b.takes_orders, "Order online", "/menu");
  add(b.takes_reservations, "Reserve a table", "/reserve");
  add(b.has_schedule, "Class schedule", "/schedule");
  add(b.has_events, "Events", "/events");
  add(b.has_tours, "Tours", "/tours");
  add(b.has_rentals, "Rentals", "/rentals");
  add(b.sells_online, "Shop", "/products");
  add(b.has_listings, "Listings", "/listings");
  add(b.has_memberships, "Memberships", "/memberships");
  add(b.has_packs, "Class packs", "/packs");
  add(b.has_gift_cards, "Gift cards", "/gift-cards");
  add(!!b.takes_design_requests, "Request a design", "/design-request");
  return out;
}

/** A short call to action for the header (the first of `actions`). */
export function headerAction(b: PublicBusiness, base: string): StoreLink | null {
  const first = actions(b, base)[0];
  if (!first) return null;
  const short: Record<string, string> = { "See the class schedule": "Book a class", "See class times": "Book a class", "See what's on": "Book now",
    "Check availability": "Book a stay", "Find a tour": "Book a tour", "Browse homes": "Browse homes" };
  return { ...first, label: short[first.label] ?? first.label };
}

// Header links per kind of business, most important first (anything else it offers follows).
const LEAD: Record<string, string[]> = {
  fitness: ["schedule", "memberships", "packs", "book"],
  education: ["schedule", "book", "packs"],
  kids: ["schedule", "events", "book", "memberships"],
  wellness: ["book", "packs", "memberships", "products"],
  pets: ["book", "packs", "memberships", "products"],
  nightlife: ["events", "reserve", "memberships"],
  restaurant: ["menu", "reserve", "events", "gift-cards"],
  stays: ["rentals", "reviews", "gift-cards"],
  travel: ["tours", "rentals", "events"],
  real_estate: ["listings", "team"],
  retail: ["products", "gift-cards"],
  tattoo: ["design-request", "book", "products"],
};

/** Every page in the store's header menu, in the order that suits the business. */
export function storeLinks(b: PublicBusiness, base: string): StoreLink[] {
  const all: [string, boolean, string][] = [
    ["products", b.sells_online, "Shop"],
    ["menu", b.takes_orders, "Menu"],
    ["reserve", b.takes_reservations, "Reserve"],
    ["schedule", b.has_schedule, "Schedule"],
    ["book", b.takes_bookings, b.has_schedule ? "Book" : "Book now"],
    ["events", b.has_events, "Events"],
    ["tours", b.has_tours, "Tours"],
    ["rentals", b.has_rentals, b.industry === "stays" ? "Rooms" : "Rentals"],
    ["listings", b.has_listings, "Listings"],
    ["memberships", b.has_memberships, "Memberships"],
    ["packs", b.has_packs, "Class packs"],
    ["gift-cards", b.has_gift_cards, "Gift cards"],
    ["reviews", b.has_reviews, "Reviews"],
    ["design-request", !!b.takes_design_requests, "Request a design"],
    ["team", b.takes_bookings, "Our team"],
  ];
  const lead = LEAD[b.industry] ?? [];
  const on = all.filter(([, enabled]) => enabled);
  on.sort((x, y) => (lead.includes(x[0]) ? lead.indexOf(x[0]) : 99) - (lead.includes(y[0]) ? lead.indexOf(y[0]) : 99));
  return on.map(([path, , label]) => ({ label, href: `${base}/${path}` }));
}
