// Search and sharing for stores: page titles and descriptions, link previews (Open Graph,
// X/Twitter), canonical addresses, no-index on private pages, and schema.org structured data so
// Google can show hours, star ratings, prices and event dates.
import type { Metadata } from "next";
import { API_URL, PLATFORM_DOMAIN } from "@/lib/config";
import type { PublicBusiness, PublicEvent, PublicProduct, PublicProperty, PublicTour, RentalItem } from "@/lib/types";

const DEV = PLATFORM_DOMAIN.endsWith("localhost");
const PROTOCOL = process.env.NEXT_PUBLIC_STORE_PROTOCOL ?? (DEV ? "http" : "https");
const PORT = process.env.NEXT_PUBLIC_STORE_PORT ?? (DEV ? "3000" : "");

/** "https://luna.kiki.app" for a store's address. */
export const storeOrigin = (hostname: string) => `${PROTOCOL}://${hostname}${PORT ? `:${PORT}` : ""}`;

/** Images can be stored as paths on the API; previews need full addresses. */
export const absolute = (src: string | null | undefined) => (!src ? undefined : src.startsWith("/") ? `${API_URL}${src}` : src);

const clip = (text: string, n = 160) => {
  const flat = text.replace(/\s+/g, " ").trim();
  return flat.length > n ? `${flat.slice(0, n - 1).trimEnd()}…` : flat;
};

export interface PageSeo {
  page?: string; // e.g. "Shop" -> "Shop · Luna Boutique"
  title?: string; // a full title of the owner's own (KIKI Studio page settings), used as it is
  path?: string; // e.g. "/products" (for the canonical address and previews)
  description?: string;
  image?: string | null;
  type?: "website" | "article";
  private?: boolean; // accounts, checkouts, tickets: kept out of search engines
}

export function storeMetadata(business: PublicBusiness, seo: PageSeo = {}): Metadata {
  const title = seo.title?.trim() || (seo.page ? `${seo.page} · ${business.name}` : business.name);
  const description = clip(seo.description || business.description || `${business.name}`);
  if (seo.private) return { title: { absolute: title }, robots: { index: false, follow: false } };
  const url = `${storeOrigin(business.hostname)}${seo.path ?? ""}`;
  const image = absolute(seo.image) ?? absolute(business.contact.logo_url);
  const verification = business.google_verification || business.bing_verification
    ? { ...(business.google_verification ? { google: business.google_verification } : {}), ...(business.bing_verification ? { other: { "msvalidate.01": business.bing_verification } } : {}) }
    : undefined;
  return {
    title: { absolute: title },
    description,
    ...(verification ? { verification } : {}),
    alternates: { canonical: url },
    openGraph: { title, description, url, siteName: business.name, type: seo.type ?? "website", ...(image ? { images: [{ url: image }] } : {}) },
    twitter: { card: image ? "summary_large_image" : "summary", title, description, ...(image ? { images: [image] } : {}) },
  };
}

// ---------- Structured data (schema.org JSON-LD) ----------

const BUSINESS_TYPE: Record<string, string> = {
  retail: "ClothingStore", beauty: "BeautySalon", fitness: "ExerciseGym", restaurant: "Restaurant", nightlife: "NightClub",
  wellness: "DaySpa", pets: "LocalBusiness", // schema.org has no pet groomer type home_services: "HomeAndConstructionBusiness", education: "EducationalOrganization",
  auto: "AutoRepair", stays: "LodgingBusiness", creative: "ProfessionalService", tattoo: "TattooParlor", kids: "ChildCare",
  real_estate: "RealEstateAgent", travel: "TravelAgency", services: "LocalBusiness", other: "LocalBusiness",
};

const DAY = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
const usd = (cents: number) => (cents / 100).toFixed(2);

export function businessLd(b: PublicBusiness, rating?: { average: number; count: number } | null) {
  const url = storeOrigin(b.hostname);
  return {
    "@context": "https://schema.org",
    "@type": BUSINESS_TYPE[b.industry] ?? "LocalBusiness",
    "@id": `${url}/#business`,
    name: b.name,
    url,
    description: b.description || undefined,
    image: absolute(b.contact.logo_url),
    logo: absolute(b.contact.logo_url),
    telephone: b.contact.phone ?? undefined,
    email: b.contact.email ?? undefined,
    address: b.contact.address
      ? { "@type": "PostalAddress", streetAddress: [b.contact.address.line1, b.contact.address.line2].filter(Boolean).join(", "),
          addressLocality: b.contact.address.city, addressRegion: b.contact.address.region ?? undefined,
          postalCode: b.contact.address.postal_code, addressCountry: b.contact.address.country }
      : undefined,
    sameAs: Object.values(b.contact.socials).length ? Object.values(b.contact.socials) : undefined,
    openingHoursSpecification: b.hours.length
      ? b.hours.map((h) => ({ "@type": "OpeningHoursSpecification", dayOfWeek: DAY[h.weekday], opens: h.opens, closes: h.closes }))
      : undefined,
    aggregateRating: rating && rating.count > 0
      ? { "@type": "AggregateRating", ratingValue: Number(rating.average.toFixed(1)), reviewCount: rating.count, bestRating: 5 }
      : undefined,
  };
}

const seller = (b: PublicBusiness) => ({ "@type": "Organization", name: b.name, url: storeOrigin(b.hostname) });

export function productLd(b: PublicBusiness, p: PublicProduct, path: string) {
  const price = p.sale_price_cents ?? p.price_cents;
  return {
    "@context": "https://schema.org",
    "@type": "Product",
    name: p.name,
    description: clip(p.description || p.name, 5000),
    image: p.images.map(absolute).filter(Boolean),
    category: p.category ?? undefined,
    brand: { "@type": "Brand", name: b.name },
    offers: {
      "@type": "Offer", url: `${storeOrigin(b.hostname)}${path}`, priceCurrency: "USD", price: usd(price),
      availability: p.in_stock ? "https://schema.org/InStock" : "https://schema.org/OutOfStock", seller: seller(b),
    },
  };
}

export function eventLd(b: PublicBusiness, e: PublicEvent, path: string) {
  if (!e.next_date) return null;
  const end = new Date(new Date(e.next_date).getTime() + e.duration_minutes * 60_000).toISOString();
  return {
    "@context": "https://schema.org",
    "@type": "Event",
    name: e.name,
    description: clip(e.summary || e.description || e.name, 5000),
    startDate: e.next_date,
    endDate: end,
    eventStatus: "https://schema.org/EventScheduled",
    eventAttendanceMode: e.online ? "https://schema.org/OnlineEventAttendanceMode" : "https://schema.org/OfflineEventAttendanceMode",
    location: e.online
      ? { "@type": "VirtualLocation", url: `${storeOrigin(b.hostname)}${path}` }
      : { "@type": "Place", name: e.venue_name ?? b.name, address: e.venue_address ?? undefined },
    image: e.images.map(absolute).filter(Boolean),
    organizer: seller(b),
    offers: { "@type": "Offer", url: `${storeOrigin(b.hostname)}${path}`, priceCurrency: "USD", price: usd(e.from_price_cents), availability: "https://schema.org/InStock" },
  };
}

export function tourLd(b: PublicBusiness, t: PublicTour, path: string) {
  return {
    "@context": "https://schema.org",
    "@type": "TouristTrip",
    name: t.name,
    description: clip(t.summary || t.description || t.name, 5000),
    image: t.images.map(absolute).filter(Boolean),
    provider: seller(b),
    offers: { "@type": "Offer", url: `${storeOrigin(b.hostname)}${path}`, priceCurrency: "USD", price: usd(t.from_price_cents) },
  };
}

export function propertyLd(b: PublicBusiness, p: PublicProperty, path: string) {
  return {
    "@context": "https://schema.org",
    "@type": "RealEstateListing",
    name: p.title,
    description: clip(p.description || p.title, 5000),
    url: `${storeOrigin(b.hostname)}${path}`,
    image: p.images.map(absolute).filter(Boolean),
    offers: { "@type": "Offer", priceCurrency: "USD", price: usd(p.price_cents), businessFunction: p.listing_type === "rent" ? "LeaseOut" : "Sell" },
  };
}

export function rentalLd(b: PublicBusiness, i: RentalItem, path: string) {
  return {
    "@context": "https://schema.org",
    "@type": "Product",
    name: i.name,
    description: clip(i.description || i.name, 5000),
    image: i.images.map(absolute).filter(Boolean),
    offers: {
      "@type": "Offer", url: `${storeOrigin(b.hostname)}${path}`, priceCurrency: "USD", price: usd(i.price_cents), seller: seller(b),
      priceSpecification: { "@type": "UnitPriceSpecification", price: usd(i.price_cents), priceCurrency: "USD", unitText: i.rate_unit },
    },
  };
}

/** The JSON for a <script type="application/ld+json"> tag (safe to put in HTML). */
export const ldJson = (data: object | null) => (data ? JSON.stringify(data).replace(/</g, "\\u003c") : "");
