import { Suspense } from "react";
import Link from "next/link";
import { SiteRenderer } from "@/components/site-renderer";
import { ProductGrid } from "@/components/shop/product-grid";
import { ServiceList } from "@/components/shop/service-list";
import { PropertyCard } from "@/components/listings/property-card";
import { TourCard } from "@/components/tours/tour-card";
import { StoreShell, storeTitle } from "@/components/store-shell";
import { API_URL } from "@/lib/config";
import { loadListings, loadProducts, loadServices, loadTours } from "@/lib/store";
import type { PublicSite } from "@/lib/types";

type Props = PageProps<"/sites/[host]/[[...path]]">;

async function loadSite(host: string): Promise<PublicSite | null> {
  try {
    const res = await fetch(`${API_URL}/public/site?host=${encodeURIComponent(host)}`, { cache: "no-store" });
    return res.ok ? res.json() : null;
  } catch {
    return null;
  }
}

export async function generateMetadata({ params }: Props) {
  return storeTitle((await params).host);
}

async function Storefront({ params }: Props) {
  const { host: hostParam, path } = await params;
  const isHome = !path || path.length === 0;
  return (
    <StoreShell hostParam={hostParam}>
      {async ({ business, host, base }) => {
        const [site, products, services, homes, tours] = await Promise.all([
          loadSite(host),
          isHome && business.sells_online ? loadProducts(host) : null,
          isHome && business.takes_bookings ? loadServices(host) : null,
          isHome && business.has_listings ? loadListings(host, "") : null,
          isHome && business.has_tours ? loadTours(host) : null,
        ]);
        return (
          <>
            {site ? (
              <SiteRenderer design={site.design} path={"/" + (path ?? []).join("/")} />
            ) : (
              <div className="flex flex-col items-center gap-2 px-6 py-32 text-center">
                <h1 className="text-3xl font-bold text-slate-900">{business.name}</h1>
                <p className="text-slate-500">Our website is coming soon.</p>
              </div>
            )}
            {isHome && (business.takes_orders || business.takes_reservations) && (
              <section className="mx-auto flex max-w-6xl flex-wrap justify-center gap-3 px-6 pb-16">
                {business.takes_orders && (
                  <Link href={`${base}/menu`} className="rounded-xl bg-[var(--store)] px-6 py-3 font-semibold text-white hover:opacity-90">
                    Order online
                  </Link>
                )}
                {business.takes_reservations && (
                  <Link href={`${base}/reserve`} className="rounded-xl px-6 py-3 font-semibold text-slate-800 ring-1 ring-slate-300 hover:bg-slate-50">
                    Reserve a table
                  </Link>
                )}
              </section>
            )}
            {tours && tours.length > 0 && (
              <section className="mx-auto max-w-6xl px-6 pb-20">
                <div className="mb-6 flex items-baseline justify-between">
                  <h2 className="text-2xl font-bold text-slate-900">Tours & trips</h2>
                  <Link href={`${base}/tours`} className="text-sm font-semibold text-[var(--store)]">See all →</Link>
                </div>
                <ul className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
                  {tours.slice(0, 6).map((t) => <li key={t.id}><TourCard t={t} base={base} timeZone={business.timezone} /></li>)}
                </ul>
              </section>
            )}
            {homes && homes.length > 0 && (
              <section className="mx-auto max-w-6xl px-6 pb-20">
                <div className="mb-6 flex items-baseline justify-between">
                  <h2 className="text-2xl font-bold text-slate-900">Featured homes</h2>
                  <Link href={`${base}/listings`} className="text-sm font-semibold text-[var(--store)]">See all →</Link>
                </div>
                <ul className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
                  {homes.slice(0, 6).map((p) => <li key={p.id}><PropertyCard p={p} host={host} base={base} /></li>)}
                </ul>
              </section>
            )}
            {services && services.length > 0 && (
              <section className="mx-auto max-w-6xl px-6 pb-20">
                <div className="mb-6 flex items-baseline justify-between">
                  <h2 className="text-2xl font-bold text-slate-900">Book an appointment</h2>
                  <Link href={`${base}/book`} className="text-sm font-semibold text-[var(--store)]">
                    All services →
                  </Link>
                </div>
                <ServiceList services={services.slice(0, 4)} base={base} />
              </section>
            )}
            {products && products.length > 0 && (
              <section className="mx-auto max-w-6xl px-6 pb-20">
                <div className="mb-6 flex items-baseline justify-between">
                  <h2 className="text-2xl font-bold text-slate-900">Shop</h2>
                  <Link href={`${base}/products`} className="text-sm font-semibold text-[var(--store)]">
                    View all →
                  </Link>
                </div>
                <ProductGrid products={products.slice(0, 8)} base={base} />
              </section>
            )}
          </>
        );
      }}
    </StoreShell>
  );
}

export default function Page(props: Props) {
  return (
    <Suspense>
      <Storefront {...props} />
    </Suspense>
  );
}
