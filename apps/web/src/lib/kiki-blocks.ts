// KIKI's live blocks for KIKI Studio: each one is a live section of the store (see components/shop/store-home).
// Studio stores them as plugin nodes { kind, settings: { title, count, link } }.

export type BlockKind = "actions" | "hours" | "contact" | "newsletter" | "partners" | "schedule" | "services" | "events" | "tours" | "rentals" | "products" | "listings" | "plans" | "reviews" | "news" | "gift";

export interface KikiBlock {
  kind: BlockKind;
  label: string;
  icon: string;
  description: string;
  title?: string; // default heading (blank = the store's usual one)
  count?: number; // how many to show by default (blocks that list things)
  modules: string[]; // shown in Studio when the business has any of these tools on ([] = always)
}

export const KIKI_BLOCKS: KikiBlock[] = [
  { kind: "actions", label: "Action buttons", icon: "⏵", description: "The main things to do here (book, shop, order...), always up to date.", modules: [] },
  { kind: "services", label: "Services", icon: "📅", description: "Your services, with prices and a Book button.", count: 4, modules: ["bookings"] },
  { kind: "schedule", label: "Class schedule", icon: "🗓", description: "Classes coming up this week, with spots left.", count: 6, modules: ["bookings"] },
  { kind: "products", label: "Products", icon: "🛍", description: "Products from your shop, newest first.", count: 8, modules: ["products"] },
  { kind: "events", label: "Events", icon: "🎟", description: "Upcoming events with dates and tickets.", count: 6, modules: ["events"] },
  { kind: "tours", label: "Tours", icon: "🧭", description: "Your tours and trips.", count: 6, modules: ["tours"] },
  { kind: "rentals", label: "Rentals & rooms", icon: "🔑", description: "Things to rent, or rooms to stay in.", count: 6, modules: ["rentals"] },
  { kind: "listings", label: "Homes for sale", icon: "🏠", description: "Your featured listings.", count: 6, modules: ["listings"] },
  { kind: "plans", label: "Memberships & passes", icon: "⭐", description: "Memberships and class packs people can buy.", modules: ["memberships", "packs"] },
  { kind: "reviews", label: "Reviews", icon: "★", description: "Your rating and recent reviews.", count: 3, modules: ["reviews"] },
  { kind: "news", label: "Latest news", icon: "📰", description: "Your newest posts from News & blog, with photos.", count: 3, modules: [] },
  { kind: "partners", label: "Partner tours", icon: "🌴", description: "Tours you resell from FareHarbor and other operators, with Book buttons credited to you: FareHarbor's booking window opens right on your page. Show them all, or only one island or area.", title: "Book a tour", count: 6, modules: ["tours"] },
  { kind: "contact", label: "Contact details", icon: "📍", description: "Your address with directions, phone and email (tap to call or write), social links and opening hours, all from your KIKI profile.", title: "Visit us", modules: [] },
  { kind: "hours", label: "Opening hours", icon: "🕒", description: "Your opening hours from KIKI, with Open now and closed days coming up. Change them in your dashboard and your site follows.", title: "Opening hours", modules: [] },
  { kind: "newsletter", label: "Newsletter sign-up", icon: "✉️", description: "A Join our list form: visitors leave their email (and name if you like) and land on your subscriber list in Marketing → Newsletters, with a welcome email and an unsubscribe link.", title: "Get news and offers", modules: [] },
  { kind: "gift", label: "Gift cards", icon: "🎁", description: "A banner for buying gift cards.", modules: ["gift_cards"] },
];

export const blockFor = (kind: string) => KIKI_BLOCKS.find((b) => b.kind === kind);

/** The block's settings, cleaned (anything can be in a saved design). */
export function blockSettings(settings: Record<string, string | number | boolean>) {
  const count = Number(settings.count);
  return {
    title: typeof settings.title === "string" ? settings.title.slice(0, 120) : "",
    count: Number.isFinite(count) && count > 0 ? Math.min(Math.round(count), 24) : undefined,
    link: settings.link !== false,
    area: typeof settings.area === "string" ? settings.area.slice(0, 60) : "", // partner tours: only this island or area
    hours: settings.hours !== false, // contact details: show the opening hours too
    // newsletter sign-up: the line under the heading, the button's words, and asking for a name too
    text: typeof settings.text === "string" ? settings.text.slice(0, 300) : "",
    button: typeof settings.button === "string" ? settings.button.slice(0, 40) : "",
    askName: settings.askName === true,
  };
}
