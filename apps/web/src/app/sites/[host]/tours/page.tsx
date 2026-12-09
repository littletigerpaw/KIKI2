import { Suspense } from "react";
import Script from "next/script";
import { StoreShell, storeTitle } from "@/components/store-shell";
import { PartnerCard } from "@/components/tours/partner-card";
import { TourCard } from "@/components/tours/tour-card";
import { loadPartnerTours, loadTours } from "@/lib/store";

type Props = PageProps<"/sites/[host]/tours">;

export async function generateMetadata({ params }: Props) {
  return storeTitle((await params).host, "Tours", { path: "/tours", description: "Tours and trips: see dates and book online." });
}

async function Content({ params }: Props) {
  const { host: hostParam } = await params;
  return (
    <StoreShell hostParam={hostParam}>
      {async ({ business, host, base }) => {
        if (!business.has_tours) return <p className="py-24 text-center text-slate-500">No tours here yet.</p>;
        const [tours, partners] = await Promise.all([loadTours(host), loadPartnerTours(host)]);
        const own = tours ?? [];
        const others = partners ?? [];
        return (
          <div className="mx-auto max-w-6xl px-6 py-12">
            <h1 className="text-3xl font-bold text-slate-900">Tours & trips</h1>
            {own.length === 0 && others.length === 0 && <p className="py-16 text-center text-slate-500">New tours are coming soon.</p>}
            {own.length > 0 && (
              <ul className="mt-8 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
                {own.map((t) => <li key={t.id}><TourCard t={t} base={base} timeZone={business.timezone} /></li>)}
              </ul>
            )}
            {others.some((t) => t.lightframe_url) && (
              // FareHarbor's overlay: opens their live booking window on top of this page.
              <Script src="https://fareharbor.com/embeds/api/v1/?autolightframe=yes" strategy="lazyOnload" />
            )}
            {others.length > 0 && (
              <section className="mt-16">
                <h2 className="text-2xl font-bold text-slate-900">{own.length ? "More experiences from our partners" : "Experiences we recommend"}</h2>
                <p className="mt-1 text-slate-500">Hand-picked tours from trusted local operators.</p>
                <ul className="mt-6 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
                  {others.map((t) => <li key={t.id}><PartnerCard t={t} host={host} /></li>)}
                </ul>
              </section>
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
