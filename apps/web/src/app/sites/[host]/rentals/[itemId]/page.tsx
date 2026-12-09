import { Suspense } from "react";
import Link from "next/link";
import { clock, plural, rate } from "@/components/rentals/rate";
import { RentBox } from "@/components/rentals/rent-box";
import { ReviewsSection } from "@/components/reviews/reviews-section";
import { Gallery } from "@/components/shop/gallery";
import { JsonLd } from "@/components/json-ld";
import { StoreShell } from "@/components/store-shell";
import { rentalLd, storeMetadata } from "@/lib/seo";
import { loadBusiness, loadRentalItem, toHost } from "@/lib/store";
import { money } from "@/lib/money";

type Props = PageProps<"/sites/[host]/rentals/[itemId]">;

export async function generateMetadata({ params }: Props) {
  const { host, itemId } = await params;
  const [business, item] = await Promise.all([loadBusiness(toHost(host)), loadRentalItem(toHost(host), itemId)]);
  if (!business || !item) return { title: { absolute: "Not found" }, robots: { index: false } };
  return storeMetadata(business, { page: item.name, path: `/rentals/${itemId}`, description: item.description, image: item.images[0], type: "article" });
}

async function Content({ params }: Props) {
  const { host: hostParam, itemId } = await params;
  return (
    <StoreShell hostParam={hostParam}>
      {async ({ business, host, base }) => {
        const item = await loadRentalItem(host, itemId);
        if (!item) return <p className="py-24 text-center text-slate-500">This item isn&apos;t available.</p>;
        const facts = [
          ["Price", rate(item.price_cents, item.rate_unit)],
          ["Rent for", item.min_length === item.max_length ? plural(item.rate_unit, item.min_length) : `${plural(item.rate_unit, item.min_length)} to ${plural(item.rate_unit, item.max_length)}`],
          [item.rate_unit === "night" ? "Check in / out" : "Pick up / return", item.rate_unit === "hour" ? `${clock(item.pickup_time)} – ${clock(item.return_time)}` : `${clock(item.pickup_time)} / ${clock(item.return_time)}`],
          ["Damage deposit", item.deposit_cents ? `${money(item.deposit_cents)} (only if needed)` : "None"],
        ];
        return (
          <div className="mx-auto max-w-6xl px-6 py-10">
            <JsonLd data={rentalLd(business, item, `/rentals/${itemId}`)} />
            <Link href={`${base}/rentals`} className="text-sm text-slate-500 hover:text-slate-800">← All rentals</Link>
            <div className="mt-4 grid gap-10 lg:grid-cols-[1fr_400px]">
              <div className="space-y-8">
                <h1 className="text-3xl font-bold text-slate-900">{item.name}</h1>
                {item.images.length > 0 && <Gallery images={item.images} name={item.name} />}
                <dl className="grid grid-cols-2 gap-4 rounded-2xl bg-slate-50 p-5 sm:grid-cols-4">
                  {facts.map(([k, v]) => <div key={k}><dt className="text-xs text-slate-500">{k}</dt><dd className="font-semibold text-slate-900">{v}</dd></div>)}
                </dl>
                {item.description && <p className="leading-relaxed whitespace-pre-line text-slate-700">{item.description}</p>}
                {item.location && <p className="text-slate-700"><span className="font-semibold">Pick up at:</span> {item.location}</p>}
                {business.has_reviews && <ReviewsSection host={host} kind="rental" id={item.id} storeName={business.name} />}
              </div>
              <aside className="lg:sticky lg:top-6 lg:h-fit">
                <RentBox item={item} host={host} base={base} timeZone={business.timezone} giftCards={business.has_gift_cards} taxPercent={business.tax_on.includes("rentals") ? business.tax_rate : 0} />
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
