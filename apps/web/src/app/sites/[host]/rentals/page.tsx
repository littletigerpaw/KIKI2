import { Suspense } from "react";
import Link from "next/link";
import { rate } from "@/components/rentals/rate";
import { ProductImage } from "@/components/shop/price";
import { StoreShell, storeTitle } from "@/components/store-shell";
import { loadRentalItems } from "@/lib/store";

type Props = PageProps<"/sites/[host]/rentals">;

export async function generateMetadata({ params }: Props) {
  return storeTitle((await params).host, "Rentals", { path: "/rentals", description: "Rent by the hour, day or night." });
}

async function Content({ params }: Props) {
  const { host: hostParam } = await params;
  return (
    <StoreShell hostParam={hostParam}>
      {async ({ business, host, base }) => {
        if (!business.has_rentals) return <p className="py-24 text-center text-slate-500">No rentals here yet.</p>;
        const items = (await loadRentalItems(host)) ?? [];
        return (
          <div className="mx-auto max-w-6xl px-6 py-12">
            <h1 className="text-3xl font-bold text-slate-900">Rentals</h1>
            {items.length === 0 ? <p className="py-16 text-center text-slate-500">Rentals are coming soon.</p> : (
              <ul className="mt-8 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
                {items.map((i) => (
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
