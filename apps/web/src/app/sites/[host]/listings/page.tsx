import { Suspense } from "react";
import { PropertyCard } from "@/components/listings/property-card";
import { TYPE_LABEL } from "@/components/listings/format";
import { StoreShell, storeTitle } from "@/components/store-shell";
import { loadCities, loadListings } from "@/lib/store";

type Props = PageProps<"/sites/[host]/listings">;
const FILTERS = ["type", "min_price", "max_price", "beds", "baths", "kind", "city", "sort"] as const;

export async function generateMetadata({ params }: Props) {
  return storeTitle((await params).host, "Listings", { path: "/listings", description: "Homes for sale and rent." });
}

async function Content({ params, searchParams }: Props) {
  const { host: hostParam } = await params;
  const raw = await searchParams;
  const value = (key: string) => (typeof raw[key] === "string" ? (raw[key] as string) : "");
  // Prices are typed in dollars; the API takes cents.
  const query = new URLSearchParams();
  for (const key of FILTERS) {
    const v = value(key);
    if (!v) continue;
    query.set(key, key.endsWith("price") ? String(Math.round(Number(v) * 100)) : v);
  }
  return (
    <StoreShell hostParam={hostParam}>
      {async ({ business, host, base }) => {
        if (!business.has_listings) return <p className="py-24 text-center text-slate-500">No listings here yet.</p>;
        const [found, cities] = await Promise.all([loadListings(host, query.toString()), loadCities(host)]);
        const field = "rounded-lg border-0 px-3 py-2 text-sm ring-1 ring-slate-300";
        return (
          <div className="mx-auto max-w-6xl px-6 py-10">
            <h1 className="text-3xl font-bold text-slate-900">Homes for sale and rent</h1>
            <form className="mt-6 flex flex-wrap items-end gap-3 rounded-2xl bg-slate-50 p-4">
              <select name="type" defaultValue={value("type")} aria-label="Buy or rent" className={field}>
                <option value="">Buy or rent</option>
                <option value="sale">For sale</option>
                <option value="rent">For rent</option>
              </select>
              <select name="city" defaultValue={value("city")} aria-label="City" className={field}>
                <option value="">Any city</option>
                {(cities ?? []).map((c) => <option key={c} value={c}>{c}</option>)}
              </select>
              <input name="min_price" type="number" min={0} defaultValue={value("min_price")} placeholder="Min $" aria-label="Minimum price in dollars" className={`w-28 ${field}`} />
              <input name="max_price" type="number" min={0} defaultValue={value("max_price")} placeholder="Max $" aria-label="Maximum price in dollars" className={`w-28 ${field}`} />
              <select name="beds" defaultValue={value("beds")} aria-label="Bedrooms" className={field}>
                <option value="">Beds</option>
                {[1, 2, 3, 4, 5].map((n) => <option key={n} value={n}>{n}+ beds</option>)}
              </select>
              <select name="baths" defaultValue={value("baths")} aria-label="Bathrooms" className={field}>
                <option value="">Baths</option>
                {[1, 2, 3, 4].map((n) => <option key={n} value={n}>{n}+ baths</option>)}
              </select>
              <select name="kind" defaultValue={value("kind")} aria-label="Home type" className={field}>
                <option value="">Any type</option>
                {Object.entries(TYPE_LABEL).map(([k, label]) => <option key={k} value={k}>{label}</option>)}
              </select>
              <select name="sort" defaultValue={value("sort") || "newest"} aria-label="Sort" className={field}>
                <option value="newest">Newest</option>
                <option value="price_low">Price: low to high</option>
                <option value="price_high">Price: high to low</option>
              </select>
              <button className="rounded-lg bg-[var(--store)] px-4 py-2 text-sm font-semibold text-white hover:opacity-90">Search</button>
              <a href={`${base}/listings`} className="py-2 text-sm text-slate-500 hover:text-slate-800">Clear</a>
            </form>
            <p className="mt-6 text-sm text-slate-500">{found?.length ?? 0} {found?.length === 1 ? "home" : "homes"}</p>
            {found && found.length > 0 ? (
              <ul className="mt-4 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
                {found.map((p) => <li key={p.id}><PropertyCard p={p} host={host} base={base} /></li>)}
              </ul>
            ) : (
              <p className="py-16 text-center text-slate-500">No homes match. Try widening your search.</p>
            )}
          </div>
        );
      }}
    </StoreShell>
  );
}

export default function Page(props: Props) {
  return (
    <Suspense>
      <Content {...props} />
    </Suspense>
  );
}
