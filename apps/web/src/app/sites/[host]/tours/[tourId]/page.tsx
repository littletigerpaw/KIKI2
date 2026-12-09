import { Suspense } from "react";
import Link from "next/link";
import { ReviewsSection } from "@/components/reviews/reviews-section";
import { Gallery } from "@/components/shop/gallery";
import { JsonLd } from "@/components/json-ld";
import { StoreShell } from "@/components/store-shell";
import { tourLd, storeMetadata } from "@/lib/seo";
import { TicketPicker } from "@/components/tours/ticket-picker";
import { loadBusiness, loadTour, toHost } from "@/lib/store";
import { tripLength } from "@/lib/when";

type Props = PageProps<"/sites/[host]/tours/[tourId]">;

export async function generateMetadata({ params }: Props) {
  const { host, tourId } = await params;
  const [business, tour] = await Promise.all([loadBusiness(toHost(host)), loadTour(toHost(host), tourId)]);
  if (!business || !tour) return { title: { absolute: "Not found" }, robots: { index: false } };
  return storeMetadata(business, { page: tour.name, path: `/tours/${tourId}`, description: tour.summary || tour.description, image: tour.images[0], type: "article" });
}

function List({ title, items, mark }: { title: string; items: string[]; mark: string }) {
  if (!items.length) return null;
  return (
    <div>
      <h3 className="font-semibold text-slate-900">{title}</h3>
      <ul className="mt-2 space-y-1 text-sm text-slate-700">
        {items.map((i) => <li key={i}><span className="mr-2 text-slate-400">{mark}</span>{i}</li>)}
      </ul>
    </div>
  );
}

async function Content({ params }: Props) {
  const { host: hostParam, tourId } = await params;
  return (
    <StoreShell hostParam={hostParam}>
      {async ({ business, host, base }) => {
        const t = await loadTour(host, tourId);
        if (!t) {
          return (
            <div className="py-24 text-center">
              <p className="text-slate-500">This tour isn&apos;t available.</p>
              <Link href={`${base}/tours`} className="mt-4 inline-block font-semibold text-[var(--store)]">See all tours</Link>
            </div>
          );
        }
        const facts = [
          ["Duration", tripLength(t.duration_minutes)],
          ["Difficulty", t.difficulty],
          ["Ages", t.min_age != null ? `${t.min_age}+` : null],
          ["Languages", t.languages.join(", ") || null],
        ].filter(([, v]) => v) as [string, string][];
        return (
          <div className="mx-auto max-w-6xl px-6 py-10">
            <JsonLd data={tourLd(business, t, `/tours/${tourId}`)} />
            <Link href={`${base}/tours`} className="text-sm text-slate-500 hover:text-slate-800">← All tours</Link>
            <div className="mt-4 grid gap-10 lg:grid-cols-[1fr_380px]">
              <div className="space-y-8">
                <div>
                  <h1 className="text-3xl font-bold text-slate-900">{t.name}</h1>
                  {t.summary && <p className="mt-2 text-lg text-slate-600">{t.summary}</p>}
                  {t.operator_name && <p className="mt-1 text-sm text-slate-500">Operated by {t.operator_name} · Booked with {business.name}</p>}
                </div>
                {t.images.length > 0 && <Gallery images={t.images} name={t.name} />}
                <dl className="grid grid-cols-2 gap-4 rounded-2xl bg-slate-50 p-5 sm:grid-cols-4">
                  {facts.map(([k, v]) => (
                    <div key={k}><dt className="text-xs text-slate-500">{k}</dt><dd className="font-semibold text-slate-900 capitalize">{v}</dd></div>
                  ))}
                </dl>
                {t.description && <p className="leading-relaxed whitespace-pre-line text-slate-700">{t.description}</p>}
                {t.itinerary.length > 0 && (
                  <section>
                    <h2 className="text-xl font-bold text-slate-900">Itinerary</h2>
                    <ol className="mt-4 space-y-4 border-l-2 border-slate-200 pl-6">
                      {t.itinerary.map((s, i) => (
                        <li key={i} className="relative">
                          <span className="absolute top-0.5 -left-[33px] flex size-5 items-center justify-center rounded-full bg-[var(--store)] text-[10px] font-bold text-white">{i + 1}</span>
                          <p className="font-semibold text-slate-900">{s.title}</p>
                          {s.details && <p className="mt-1 text-sm whitespace-pre-line text-slate-600">{s.details}</p>}
                        </li>
                      ))}
                    </ol>
                  </section>
                )}
                <div className="grid gap-6 sm:grid-cols-3">
                  <List title="Included" items={t.includes} mark="✓" />
                  <List title="Not included" items={t.excludes} mark="✕" />
                  <List title="What to bring" items={t.bring} mark="•" />
                </div>
                {t.meeting_point && (
                  <section className="rounded-2xl p-5 ring-1 ring-slate-200">
                    <h2 className="font-semibold text-slate-900">Meeting point</h2>
                    <p className="mt-1 text-slate-700">{t.meeting_point}</p>
                    <a href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(t.meeting_point)}`} target="_blank" rel="noreferrer" className="mt-2 inline-block text-sm font-semibold text-[var(--store)]">
                      Open in maps ↗
                    </a>
                  </section>
                )}
                {business.has_reviews && <ReviewsSection host={host} kind="tour" id={t.id} storeName={business.name} />}
              </div>
              <aside className="lg:sticky lg:top-6 lg:h-fit">
                <TicketPicker tour={t} host={host} base={base} timeZone={business.timezone} giftCards={business.has_gift_cards} packs={business.has_packs} waitlist={business.has_waitlist} taxPercent={business.tax_on.includes("tickets") ? business.tax_rate : 0} />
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
