import { API_URL, PLATFORM_DOMAIN, isStoreHost } from "./config";
import type { PublicBusiness, PublicProduct, PublicSite } from "./types";

/** Accepts a full address (shop.kiki.localhost) or just the slug (shop). */
export function toHost(raw: string) {
  const host = decodeURIComponent(raw).toLowerCase();
  return host.includes(".") ? host : `${host}.${PLATFORM_DOMAIN}`;
}

/**
 * Where a store's pages live. On the store's own address (luna.kiki.localhost or www.luna.com) that's "/";
 * on the fallback address (localhost:3000/sites/luna) it's "/sites/luna".
 */
export function storeBase(requestHost: string | null, hostParam: string) {
  return isStoreHost(requestHost) ? "" : `/sites/${hostParam}`;
}

/** In the browser: the store address the dashboard is open on, if any (employee login). */
export function currentStoreHost(): string | null {
  if (typeof window === "undefined") return null;
  const host = window.location.hostname.toLowerCase();
  return isStoreHost(host) ? host : null;
}

/** On the web server: proves to the API's firewall that these page loads are KIKI's own (see firewall.py).
 * KIKI_WEB_SECRET is a server-only setting, so it never reaches the browser. */
export function serverHeaders(): HeadersInit {
  const secret = typeof window === "undefined" ? process.env.KIKI_WEB_SECRET : undefined;
  return secret ? { "x-kiki-web": secret } : {};
}

export async function loadBusiness(host: string): Promise<PublicBusiness | null> {
  try {
    const res = await fetch(`${API_URL}/public/business?host=${encodeURIComponent(host)}`, { cache: "no-store", headers: serverHeaders() });
    return res.ok ? res.json() : null;
  } catch {
    return null;
  }
}

/** The app icon's address; changes when a new icon is saved, so phones and browsers fetch the new one. */
export function appIconUrl(b: PublicBusiness, base: string, size: number): string {
  const version = b.app_icon ? b.app_icon.replace(/^.*\//, "").replace(/\.[a-z]+$/i, "").slice(-10) : "";
  return `${base}/app-icon/${size}${version ? `?v=${version}` : ""}`;
}

/** The business's published KIKI Studio site (null if it hasn't published one). */
/** The published site; unlock tokens bring back the password-protected pages they open. */
export async function loadSite(host: string, unlock: string[] = []): Promise<PublicSite | null> {
  try {
    const extra = unlock.map((t) => `&unlock=${encodeURIComponent(t)}`).join("");
    const res = await fetch(`${API_URL}/public/site?host=${encodeURIComponent(host)}${extra}`, { cache: "no-store", headers: serverHeaders() });
    return res.ok ? res.json() : null;
  } catch {
    return null;
  }
}

async function getJson<T>(path: string): Promise<T | null> {
  try {
    const res = await fetch(`${API_URL}${path}`, { cache: "no-store", headers: serverHeaders() });
    return res.ok ? res.json() : null;
  } catch {
    return null;
  }
}

export const loadProducts = (host: string) =>
  getJson<PublicProduct[]>(`/shop/products?host=${encodeURIComponent(host)}`);

export const loadProduct = (host: string, id: string) =>
  getJson<PublicProduct>(`/shop/products/${encodeURIComponent(id)}?host=${encodeURIComponent(host)}`);

export const loadServices = (host: string) =>
  getJson<import("./types").PublicService[]>(`/shop/services?host=${encodeURIComponent(host)}`);

export const loadTeam = (host: string) =>
  getJson<import("./types").TeamMember[]>(`/shop/team?host=${encodeURIComponent(host)}`);

export const loadListings = (host: string, query: string) =>
  getJson<import("./types").PublicProperty[]>(`/shop/listings?host=${encodeURIComponent(host)}${query ? `&${query}` : ""}`);

export const loadListing = (host: string, id: string) =>
  getJson<import("./types").PublicProperty>(`/shop/listings/${encodeURIComponent(id)}?host=${encodeURIComponent(host)}`);

export const loadCities = (host: string) => getJson<string[]>(`/shop/listings/cities?host=${encodeURIComponent(host)}`);

export const loadTours = (host: string) => getJson<import("./types").PublicTour[]>(`/shop/tours?host=${encodeURIComponent(host)}`);

export const loadTour = (host: string, id: string) =>
  getJson<import("./types").TourDetail>(`/shop/tours/${encodeURIComponent(id)}?host=${encodeURIComponent(host)}`);

export const loadEvents = (host: string) => getJson<import("./types").PublicEvent[]>(`/shop/events?host=${encodeURIComponent(host)}`);

export const loadEvent = (host: string, id: string) =>
  getJson<import("./types").PublicEvent>(`/shop/events/${encodeURIComponent(id)}?host=${encodeURIComponent(host)}`);

export const loadMemberPlans = (host: string) =>
  getJson<import("./types").PublicMemberPlan[]>(`/shop/member-plans?host=${encodeURIComponent(host)}`);

export const loadGiftCardInfo = (host: string) =>
  getJson<{ presets: number[]; min_cents: number; max_cents: number }>(`/shop/gift-cards?host=${encodeURIComponent(host)}`);

export const loadRentalItems = (host: string) => getJson<import("./types").RentalItem[]>(`/shop/rentals?host=${encodeURIComponent(host)}`);

export const loadRentalItem = (host: string, id: string) =>
  getJson<import("./types").RentalItem>(`/shop/rentals/${encodeURIComponent(id)}?host=${encodeURIComponent(host)}`);

export const loadPartnerTours = (host: string) =>
  getJson<import("./types").PublicPartnerTour[]>(`/shop/partner-tours?host=${encodeURIComponent(host)}`);

/** Where a partner tour's Book button goes: KIKI counts the click, then sends them on. */
export const partnerBookUrl = (host: string, id: string) =>
  `${API_URL}/shop/partner-tours/${encodeURIComponent(id)}/go?host=${encodeURIComponent(host)}`;

export const loadPackPlans = (host: string) =>
  getJson<import("@/components/packs/store-packs").PublicPackPlan[]>(`/shop/packs?host=${encodeURIComponent(host)}`);

export interface StorePack { id: string; name: string; description: string; credits: number; price_cents: number; expires_days: number | null; covers: string[] }
export const loadPacks = (host: string) => getJson<StorePack[]>(`/shop/packs?host=${encodeURIComponent(host)}`);

export const loadSchedule = (host: string) =>
  getJson<import("@/components/classes/class-schedule").Week>(`/shop/schedule?days=7&host=${encodeURIComponent(host)}`);

export interface StoreReviews {
  average: number; count: number; stars: Record<string, number>;
  reviews: { id: string; subject_name: string; rating: number; body: string; display_name: string; created_at: string }[];
}
export const loadReviews = (host: string) => getJson<StoreReviews>(`/shop/reviews?host=${encodeURIComponent(host)}`);

export const loadPosts = (host: string, limit = 12, offset = 0) =>
  getJson<import("./types").PostPage>(`/shop/posts?host=${encodeURIComponent(host)}&limit=${limit}&offset=${offset}`);

export const loadPost = (host: string, slug: string) =>
  getJson<import("./types").PublicPostFull>(`/shop/posts/${encodeURIComponent(slug)}?host=${encodeURIComponent(host)}`);
