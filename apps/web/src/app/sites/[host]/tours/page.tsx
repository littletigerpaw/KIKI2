import { Suspense } from "react";
import { StoreShell, storeTitle } from "@/components/store-shell";
import { TourCard } from "@/components/tours/tour-card";
import { loadTours } from "@/lib/store";

type Props = PageProps<"/sites/[host]/tours">;

export async function generateMetadata({ params }: Props) {
  return storeTitle((await params).host, "Tours");
}

async function Content({ params }: Props) {
  const { host: hostParam } = await params;
  return (
    <StoreShell hostParam={hostParam}>
      {async ({ business, host, base }) => {
        if (!business.has_tours) return <p className="py-24 text-center text-slate-500">No tours here yet.</p>;
        const tours = (await loadTours(host)) ?? [];
        return (
          <div className="mx-auto max-w-6xl px-6 py-12">
            <h1 className="text-3xl font-bold text-slate-900">Tours & trips</h1>
            {tours.length === 0 ? (
              <p className="py-16 text-center text-slate-500">New tours are coming soon.</p>
            ) : (
              <ul className="mt-8 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
                {tours.map((t) => <li key={t.id}><TourCard t={t} base={base} timeZone={business.timezone} /></li>)}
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
