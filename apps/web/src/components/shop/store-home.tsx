import Link from "next/link";
import Script from "next/script";
import type { ReactNode } from "react";
import { EventCard } from "@/components/events/event-card";
import { PostCard } from "@/components/posts/post-body";
import { PropertyCard } from "@/components/listings/property-card";
import { rate } from "@/components/rentals/rate";
import { Stars } from "@/components/reviews/stars";
import { ProductImage } from "@/components/shop/price";
import { ProductGrid } from "@/components/shop/product-grid";
import { ServiceList } from "@/components/shop/service-list";
import { TourCard } from "@/components/tours/tour-card";
import { PartnerCard } from "@/components/tours/partner-card";
import { money } from "@/lib/money";
import {
  loadEvents, loadListings, loadMemberPlans, loadPacks, loadPartnerTours, loadPosts, loadProducts, loadRentalItems, loadReviews, loadSchedule, loadServices, loadTours,
} from "@/lib/store";
import type { PublicBusiness, PublicPartnerTour } from "@/lib/types";
import { actions } from "@/lib/store-links";
import { timeIn } from "@/lib/when";

export type Section = "schedule" | "events" | "tours" | "partners" | "services" | "rentals" | "products" | "listings" | "plans" | "reviews" | "news" | "gift";

// What each kind of business leads with; anything else it offers follows.
const ORDER: Record<string, Section[]> = {
  fitness: ["schedule", "plans", "services", "products"],
  education: ["schedule", "services", "plans"],
  kids: ["schedule", "events", "services", "plans"],
  wellness: ["services", "plans", "schedule", "products"],
  pets: ["services", "plans", "products"],
  nightlife: ["events", "plans"],
  restaurant: ["events", "products"],
  stays: ["rentals"],
  travel: ["tours", "partners", "rentals", "events"],
  real_estate: ["listings"],
  retail: ["products"],
};
const ALL: Section[] = ["schedule", "events", "services", "tours", "partners", "rentals", "products", "listings", "plans", "reviews", "news", "gift"];

export function ActionBar({ business, base }: { business: PublicBusiness; base: string }) {
  const list = actions(business, base);
  if (!list.length) return null;
  const [first, ...rest] = list;
  return (
    <nav aria-label="What you can do here" className="mx-auto flex max-w-6xl flex-wrap items-center justify-center gap-2 px-6 pb-14">
      <Link href={first.href} className="rounded-xl bg-[var(--store)] px-6 py-3 font-semibold text-white shadow-sm hover:opacity-90">{first.label}</Link>
      {rest.slice(0, 5).map((a) => (
        <Link key={a.href} href={a.href} className="rounded-xl bg-white px-5 py-3 text-sm font-semibold text-slate-700 ring-1 ring-slate-300 hover:ring-slate-500">{a.label}</Link>
      ))}
    </nav>
  );
}

function Block({ title, href, more = "See all", tint = false, children }: { title: string; href?: string; more?: string; tint?: boolean; children: ReactNode }) {
  return (
    <section className={tint ? "bg-slate-50 py-16" : "py-16"}>
      <div className="mx-auto max-w-6xl px-6">
        <div className="mb-6 flex items-baseline justify-between gap-4">
          <h2 className="text-2xl font-bold tracking-tight text-slate-900">{title}</h2>
          {href && <Link href={href} className="shrink-0 text-sm font-semibold text-[var(--store)] hover:underline">{more} →</Link>}
        </div>
        {children}
      </div>
    </section>
  );
}

const dayLabel = (iso: string, timeZone: string) => new Date(iso).toLocaleDateString("en-US", { timeZone, weekday: "short", month: "short", day: "numeric" });

/** What a KIKI Studio block can change about a section. */
export interface SectionOptions {
  title?: string; count?: number; link?: boolean;
  /** Partner tours: only those in this place ("Maui", "Big Island"…), matched in the tour's location, name or summary. */
  area?: string;
  /** Partner tours: load FareHarbor's booking window (off in the editor, where clicks select the block). */
  overlay?: boolean;
}

/** "Oʻahu", "O'ahu" and "Oahu" all match. */
const plain = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[ʻ'’`]/g, "").toLowerCase();
export const inArea = (t: PublicPartnerTour, area: string | undefined) =>
  !area?.trim() || plain(`${t.location ?? ""} ${t.name} ${t.summary}`).includes(plain(area.trim()));

/** Resold tours as cards with Book buttons (FareHarbor opens its booking window on the page), and its script. */
function PartnerGrid({ list, host, overlay }: { list: PublicPartnerTour[]; host: string; overlay: boolean }) {
  return (
    <>
      <ul className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">{list.map((t) => <li key={t.id}><PartnerCard t={t} host={host} /></li>)}</ul>
      {overlay && list.some((t) => t.lightframe_url) && <Script src="https://fareharbor.com/embeds/api/v1/?autolightframe=yes" strategy="lazyOnload" />}
    </>
  );
}

export type SectionData = Awaited<ReturnType<typeof loadSection>>;

/** The live data one section needs (works on the server and in the browser). */
export async function loadSection(section: Section, b: PublicBusiness, host: string) {
  const want = (s: Section, on: boolean | undefined) => section === s && !!on;
  const [schedule, events, services, tours, partners, rentals, products, listings, plans, packs, reviews, news] = await Promise.all([
    want("schedule", b.has_schedule) ? loadSchedule(host) : null,
    want("events", b.has_events) ? loadEvents(host) : null,
    want("services", b.takes_bookings) ? loadServices(host) : null,
    want("tours", b.has_tours) ? loadTours(host) : null,
    // Partner tours: their own block, and the Tours block's stand-in when the business resells only
    (section === "partners" || section === "tours") && b.has_tours ? loadPartnerTours(host) : null,
    want("rentals", b.has_rentals) ? loadRentalItems(host) : null,
    want("products", b.sells_online) ? loadProducts(host) : null,
    want("listings", b.has_listings) ? loadListings(host, "") : null,
    want("plans", b.has_memberships) ? loadMemberPlans(host) : null,
    want("plans", b.has_packs) ? loadPacks(host) : null,
    want("reviews", b.has_reviews) ? loadReviews(host) : null,
    section === "news" ? loadPosts(host, 24) : null,
  ]);
  return { schedule, events, services, tours, partners, rentals, products, listings, plans, packs, reviews, news };
}

/** One live section of the store: on the store home, and as a KIKI Studio block. */
export async function StoreSection({ section, business, host, base, options = {} }: {
  section: Section; business: PublicBusiness; host: string; base: string; options?: SectionOptions;
}) {
  return <SectionView section={section} data={await loadSection(section, business, host)} business={business} host={host} base={base} options={options} />;
}

/** Draws a section from its data (no fetching: the store and KIKI Studio's editor both use it). */
export function SectionView({ section, data, business: b, host, base, options = {} }: {
  section: Section; data: SectionData; business: PublicBusiness; host: string; base: string; options?: SectionOptions;
}) {
  const n = (fallback: number) => Math.max(1, Math.min(Math.round(options.count ?? fallback), 24));
  const t = (fallback: string) => options.title?.trim() || fallback;
  const link = (href: string) => (options.link === false ? undefined : href);
  const { schedule, events, services, tours, partners, rentals, products, listings, plans, packs, reviews, news } = data;
  const resold = (partners ?? []).filter((t) => inArea(t, options.area));
  const tz = b.timezone;
  const upcoming = (schedule?.sessions ?? []).filter((s) => s.status !== "cancelled").slice(0, n(6));

  const render: Record<Section, () => ReactNode> = {
    schedule: () => upcoming.length > 0 && (
      <Block title={t("Coming up this week")} href={link(`${base}/schedule`)} more="Full schedule">
        <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {upcoming.map((s) => (
            <li key={`${s.service_id}${s.starts_at}`}>
              <Link href={`${base}/book/${s.service_id}?start=${encodeURIComponent(s.starts_at)}`}
                className="flex items-center gap-4 rounded-2xl bg-white p-4 ring-1 ring-slate-200 transition hover:ring-[var(--store)]">
                <span className="flex w-16 shrink-0 flex-col items-center rounded-xl bg-slate-50 py-2">
                  <span className="text-[10px] font-bold tracking-wider text-[var(--store)] uppercase">{dayLabel(s.starts_at, tz).split(",")[0]}</span>
                  <span className="text-sm font-bold text-slate-900">{timeIn(s.starts_at, tz)}</span>
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-semibold text-slate-900">{s.name}</span>
                  <span className="block truncate text-sm text-slate-500">{s.instructor ? `with ${s.instructor.name}` : dayLabel(s.starts_at, tz)}</span>
                </span>
                <span className={`shrink-0 text-xs font-semibold ${s.status === "full" ? "text-slate-400" : (s.spots_left ?? 0) <= 3 ? "text-amber-600" : "text-emerald-700"}`}>
                  {s.status === "full" ? "Full" : `${s.spots_left} left`}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      </Block>
    ),
    events: () => events && events.length > 0 && (
      <Block title={t("Upcoming events")} href={link(`${base}/events`)}>
        <ul className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">{events.slice(0, n(6)).map((e) => <li key={e.id}><EventCard e={e} base={base} timeZone={tz} /></li>)}</ul>
      </Block>
    ),
    services: () => services && services.length > 0 && (
      <Block title={t(b.has_schedule ? "Book a session" : "Book an appointment")} href={link(`${base}/book`)} more="All services">
        <ServiceList services={services.slice(0, n(4))} base={base} />
      </Block>
    ),
    tours: () => tours && tours.length > 0 ? (
      <Block title={t("Tours & trips")} href={link(`${base}/tours`)}>
        <ul className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">{tours.slice(0, n(6)).map((t) => <li key={t.id}><TourCard t={t} base={base} timeZone={tz} /></li>)}</ul>
      </Block>
    ) : resold.length > 0 && (
      // A business that only resells other operators' tours: those, in the same place
      <Block title={t("Tours & trips")} href={link(`${base}/tours`)}>
        <PartnerGrid list={resold.slice(0, n(6))} host={host} overlay={options.overlay !== false} />
      </Block>
    ),
    partners: () => resold.length > 0 && (
      <Block title={t("Book a tour")} href={link(`${base}/tours`)} more="All tours">
        <PartnerGrid list={resold.slice(0, n(6))} host={host} overlay={options.overlay !== false} />
      </Block>
    ),
    rentals: () => rentals && rentals.length > 0 && (
      <Block title={t(b.industry === "stays" ? "Our rooms" : "Rentals")} href={link(`${base}/rentals`)}>
        <ul className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
          {rentals.slice(0, n(6)).map((i) => (
            <li key={i.id}>
              <Link href={`${base}/rentals/${i.id}`} className="group block overflow-hidden rounded-2xl ring-1 ring-slate-200 transition hover:ring-[var(--store)]">
                <ProductImage src={i.images[0] ?? null} name={i.name} className="aspect-[4/3] w-full transition group-hover:scale-[1.02]" />
                <div className="p-4">
                  {i.category && <p className="text-xs font-semibold tracking-wide text-slate-500 uppercase">{i.category}</p>}
                  <p className="mt-1 font-semibold text-slate-900">{i.name}</p>
                  <p className="mt-2 text-lg font-bold text-slate-900">{rate(i.price_cents, i.rate_unit)}</p>
                </div>
              </Link>
            </li>
          ))}
        </ul>
      </Block>
    ),
    products: () => products && products.length > 0 && (
      <Block title={t("Shop")} href={link(`${base}/products`)}>
        <ProductGrid products={products.slice(0, n(8))} base={base} />
      </Block>
    ),
    listings: () => listings && listings.length > 0 && (
      <Block title={t("Featured homes")} href={link(`${base}/listings`)}>
        <ul className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">{listings.slice(0, n(6)).map((p) => <li key={p.id}><PropertyCard p={p} host={host} base={base} /></li>)}</ul>
      </Block>
    ),
    plans: () => ((plans?.length ?? 0) > 0 || (packs?.length ?? 0) > 0) && (
      <Block title={t("Memberships & passes")} tint>
        <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {(plans ?? []).slice(0, 2).map((p) => (
            <li key={p.id} className="flex flex-col rounded-2xl bg-white p-5 ring-2 ring-[var(--store)]">
              <p className="text-xs font-bold tracking-wide text-[var(--store)] uppercase">Membership</p>
              <p className="mt-1 font-semibold text-slate-900">{p.name}</p>
              <p className="mt-2"><span className="text-2xl font-bold text-slate-900">{money(p.price_cents)}</span><span className="text-sm text-slate-500"> / {p.interval}</span></p>
              <ul className="mt-3 flex-1 space-y-1 text-sm text-slate-600">{p.perks.slice(0, 3).map((perk) => <li key={perk}>✓ {perk}</li>)}</ul>
              <Link href={`${base}/memberships`} className="mt-4 rounded-lg bg-[var(--store)] px-4 py-2 text-center text-sm font-semibold text-white hover:opacity-90">{p.full ? "Join the waitlist" : "Join"}</Link>
            </li>
          ))}
          {(packs ?? []).slice(0, 4 - Math.min(plans?.length ?? 0, 2)).map((p) => (
            <li key={p.id} className="flex flex-col rounded-2xl bg-white p-5 ring-1 ring-slate-200">
              <p className="text-xs font-bold tracking-wide text-slate-500 uppercase">{p.credits} {p.credits === 1 ? "visit" : "visits"}</p>
              <p className="mt-1 font-semibold text-slate-900">{p.name}</p>
              <p className="mt-2"><span className="text-2xl font-bold text-slate-900">{money(p.price_cents)}</span>
                <span className="text-sm text-slate-500"> · {money(Math.round(p.price_cents / p.credits))} each</span></p>
              <p className="mt-3 flex-1 text-sm text-slate-600">{p.description}</p>
              <Link href={`${base}/packs`} className="mt-4 rounded-lg px-4 py-2 text-center text-sm font-semibold text-slate-800 ring-1 ring-slate-300 hover:ring-slate-500">Buy</Link>
            </li>
          ))}
        </ul>
      </Block>
    ),
    reviews: () => reviews && reviews.count > 0 && (
      <Block title={t("What people say")} href={link(`${base}/reviews`)} more={`All ${reviews.count} reviews`}>
        <div className="flex flex-col gap-6 lg:flex-row">
          <div className="shrink-0 rounded-2xl bg-slate-50 p-6 text-center lg:w-56">
            <p className="text-5xl font-bold text-slate-900">{reviews.average.toFixed(1)}</p>
            <Stars rating={reviews.average} size="text-xl" />
            <p className="mt-1 text-sm text-slate-500">{reviews.count} {reviews.count === 1 ? "review" : "reviews"}</p>
          </div>
          <ul className="grid flex-1 gap-4 md:grid-cols-3">
            {reviews.reviews.filter((r) => r.body).slice(0, n(3)).map((r) => (
              <li key={r.id} className="rounded-2xl p-5 ring-1 ring-slate-200">
                <Stars rating={r.rating} size="text-sm" />
                <p className="mt-2 line-clamp-4 text-sm text-slate-700">“{r.body}”</p>
                <p className="mt-3 text-xs font-semibold text-slate-900">{r.display_name}<span className="font-normal text-slate-400"> · {r.subject_name}</span></p>
              </li>
            ))}
          </ul>
        </div>
      </Block>
    ),
    news: () => news && news.posts.length > 0 && (
      <Block title={t("Latest news")} href={link(`${base}/news`)} more="All news">
        <ul className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">{news.posts.slice(0, n(3)).map((p) => <li key={p.slug}><PostCard post={p} base={base} timeZone={tz} /></li>)}</ul>
      </Block>
    ),
    gift: () => b.has_gift_cards && (
      <section className="mx-auto max-w-6xl px-6 py-16">
        <div className="flex flex-col items-center gap-4 rounded-3xl bg-[var(--store)] px-8 py-10 text-center text-white sm:flex-row sm:text-left">
          <span className="text-5xl" aria-hidden>🎁</span>
          <div className="flex-1">
            <p className="text-xl font-bold">{t(`Give the gift of ${b.name}`)}</p>
            <p className="mt-1 text-sm opacity-90">Gift cards are sent by email in seconds and work for everything here.</p>
          </div>
          <Link href={`${base}/gift-cards`} className="rounded-xl bg-white px-6 py-3 font-semibold text-slate-900 hover:bg-slate-100">Buy a gift card</Link>
        </div>
      </section>
    ),
  };

  return <>{render[section]() || null}</>;
}

/** The sections below the store's hero, in the order that suits the business. */
export async function StoreHome({ business: b, host, base }: { business: PublicBusiness; host: string; base: string }) {
  const order = [...(ORDER[b.industry] ?? []), ...ALL.filter((s) => !(ORDER[b.industry] ?? []).includes(s))];
  // Reviews and the gift card banner always close the page.
  const sorted = [...order.filter((s) => s !== "reviews" && s !== "gift"), "reviews", "gift"] as Section[];
  return <>{sorted.map((s) => <div key={s}><StoreSection section={s} business={b} host={host} base={base} /></div>)}</>;
}
