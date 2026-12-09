import { Suspense } from "react";
import Link from "next/link";
import { Avatar } from "@/components/bookings/team-profiles";
import { TYPE_LABEL, price } from "@/components/listings/format";
import { InquiryForm } from "@/components/listings/inquiry-form";
import { Mortgage } from "@/components/listings/mortgage";
import { SaveButton } from "@/components/listings/save-button";
import { Gallery } from "@/components/shop/gallery";
import { JsonLd } from "@/components/json-ld";
import { StoreShell } from "@/components/store-shell";
import { propertyLd, storeMetadata } from "@/lib/seo";
import { loadBusiness, loadListing, toHost } from "@/lib/store";
import { dayIn, timeIn } from "@/lib/when";

type Props = PageProps<"/sites/[host]/listings/[propertyId]">;

export async function generateMetadata({ params }: Props) {
  const { host, propertyId } = await params;
  const [business, p] = await Promise.all([loadBusiness(toHost(host)), loadListing(toHost(host), propertyId)]);
  if (!business || !p) return { title: { absolute: "Not found" }, robots: { index: false } };
  return storeMetadata(business, { page: p.title, path: `/listings/${propertyId}`, description: p.description, image: p.images[0], type: "article" });
}

async function Content({ params }: Props) {
  const { host: hostParam, propertyId } = await params;
  return (
    <StoreShell hostParam={hostParam}>
      {async ({ business, host, base }) => {
        const p = await loadListing(host, propertyId);
        if (!p) {
          return (
            <div className="py-24 text-center">
              <p className="text-slate-500">This home isn&apos;t on the market anymore.</p>
              <Link href={`${base}/listings`} className="mt-4 inline-block font-semibold text-[var(--store)]">See other homes</Link>
            </div>
          );
        }
        const a = p.address;
        const place = [a.line1, a.city, a.region, a.postal_code].filter(Boolean).join(", ");
        const facts: [string, string | number | null][] = [
          ["Type", TYPE_LABEL[p.property_type]],
          ["Bedrooms", p.bedrooms],
          ["Bathrooms", p.bathrooms != null ? Number(p.bathrooms) : null],
          ["Living area", p.area_sqft != null ? `${p.area_sqft.toLocaleString()} sq ft` : null],
          ["Lot", p.lot_sqft != null ? `${p.lot_sqft.toLocaleString()} sq ft` : null],
          ["Year built", p.year_built],
          ["Parking", p.parking != null ? `${p.parking} spaces` : null],
        ];
        const upcoming = p.open_houses.filter((o) => new Date(o.ends_at).getTime() > Date.parse(new Date().toISOString()));
        return (
          <div className="mx-auto max-w-6xl px-6 py-10">
            <JsonLd data={propertyLd(business, p, `/listings/${propertyId}`)} />
            <Link href={`${base}/listings`} className="text-sm text-slate-500 hover:text-slate-800">← All listings</Link>
            <div className="mt-4 grid gap-10 lg:grid-cols-[1fr_360px]">
              <div className="space-y-8">
                <Gallery images={p.images} name={p.title} />
                <div className="flex flex-wrap items-start justify-between gap-4">
                  <div>
                    <p className="text-sm font-semibold text-slate-500">
                      {p.listing_type === "rent" ? "For rent" : "For sale"}
                      {p.status === "pending" && <span className="ml-2 rounded-full bg-amber-500 px-2 py-0.5 text-xs text-white">Pending</span>}
                    </p>
                    <h1 className="mt-1 text-3xl font-bold text-slate-900">{price(p)}</h1>
                    <p className="mt-1 text-lg text-slate-800">{p.title}</p>
                    <p className="text-slate-500">{place}</p>
                  </div>
                  <SaveButton host={host} base={base} propertyId={p.id} large />
                </div>
                <dl className="grid grid-cols-2 gap-4 rounded-2xl bg-slate-50 p-5 sm:grid-cols-4">
                  {facts.filter(([, v]) => v !== null && v !== undefined).map(([label, v]) => (
                    <div key={label}>
                      <dt className="text-xs text-slate-500">{label}</dt>
                      <dd className="font-semibold text-slate-900">{v}</dd>
                    </div>
                  ))}
                </dl>
                {p.description && <p className="leading-relaxed whitespace-pre-line text-slate-700">{p.description}</p>}
                {p.features.length > 0 && (
                  <div>
                    <h2 className="font-semibold text-slate-900">Features</h2>
                    <ul className="mt-2 flex flex-wrap gap-2">
                      {p.features.map((f) => <li key={f} className="rounded-full bg-slate-100 px-3 py-1 text-sm text-slate-700">{f}</li>)}
                    </ul>
                  </div>
                )}
                <div className="flex flex-wrap gap-3 text-sm font-semibold">
                  <a href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(place)}`} target="_blank" rel="noreferrer" className="rounded-lg px-4 py-2 ring-1 ring-slate-300 hover:bg-slate-50">
                    View on map ↗
                  </a>
                  {p.tour_url && (
                    <a href={p.tour_url} target="_blank" rel="noreferrer" className="rounded-lg px-4 py-2 ring-1 ring-slate-300 hover:bg-slate-50">
                      Virtual tour ↗
                    </a>
                  )}
                </div>
                {p.listing_type === "sale" && <Mortgage priceCents={p.price_cents} />}
              </div>
              <aside className="space-y-5 lg:sticky lg:top-6 lg:h-fit">
                {p.agent && (
                  <div className="flex items-center gap-3 rounded-2xl p-4 ring-1 ring-slate-200">
                    <Avatar src={p.agent.photo_url} name={p.agent.name} size="size-14" />
                    <div>
                      <p className="text-xs text-slate-500">Listing agent</p>
                      <p className="font-semibold text-slate-900">{p.agent.name}</p>
                      {p.agent.title && <p className="text-sm text-slate-500">{p.agent.title}</p>}
                    </div>
                  </div>
                )}
                {upcoming.length > 0 && (
                  <div className="rounded-2xl bg-slate-50 p-4">
                    <p className="font-semibold text-slate-900">Open houses</p>
                    <ul className="mt-2 space-y-1 text-sm text-slate-700">
                      {upcoming.map((o) => (
                        <li key={o.starts_at}>
                          {dayIn(o.starts_at, business.timezone, "short")}, {timeIn(o.starts_at, business.timezone)} – {timeIn(o.ends_at, business.timezone)}
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
                <InquiryForm host={host} propertyId={p.id} agentName={p.agent?.name} />
              </aside>
            </div>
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
