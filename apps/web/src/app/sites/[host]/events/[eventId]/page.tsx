import { Suspense } from "react";
import Link from "next/link";
import { ReviewsSection } from "@/components/reviews/reviews-section";
import { Gallery } from "@/components/shop/gallery";
import { JsonLd } from "@/components/json-ld";
import { StoreShell } from "@/components/store-shell";
import { eventLd, storeMetadata } from "@/lib/seo";
import { TicketPicker } from "@/components/tours/ticket-picker";
import { loadBusiness, loadEvent, toHost } from "@/lib/store";
import { tripLength } from "@/lib/when";

type Props = PageProps<"/sites/[host]/events/[eventId]">;

const CATEGORY: Record<string, string> = {
  music: "Music", class: "Class", workshop: "Workshop", food: "Food & drink", sports: "Sports & fitness",
  festival: "Festival", nightlife: "Nightlife", community: "Community", other: "Event",
};

export async function generateMetadata({ params }: Props) {
  const { host, eventId } = await params;
  const [business, event] = await Promise.all([loadBusiness(toHost(host)), loadEvent(toHost(host), eventId)]);
  if (!business || !event) return { title: { absolute: "Not found" }, robots: { index: false } };
  return storeMetadata(business, { page: event.name, path: `/events/${eventId}`, description: event.summary || event.description, image: event.images[0], type: "article" });
}

async function Content({ params }: Props) {
  const { host: hostParam, eventId } = await params;
  return (
    <StoreShell hostParam={hostParam}>
      {async ({ business, host, base }) => {
        const e = await loadEvent(host, eventId);
        if (!e) {
          return (
            <div className="py-24 text-center">
              <p className="text-slate-500">This event isn&apos;t available.</p>
              <Link href={`${base}/events`} className="mt-4 inline-block font-semibold text-[var(--store)]">See all events</Link>
            </div>
          );
        }
        const where = [e.venue_name, e.venue_address].filter(Boolean).join(", ");
        const facts = [
          ["Type", CATEGORY[e.category]],
          ["Length", tripLength(e.duration_minutes)],
          ["Ages", e.min_age != null ? `${e.min_age}+` : "All ages"],
          ["Where", e.online ? "Online" : e.venue_name ?? e.venue_address],
        ].filter(([, v]) => v) as [string, string][];
        return (
          <div className="mx-auto max-w-6xl px-6 py-10">
            <JsonLd data={eventLd(business, e, `/events/${eventId}`)} />
            <Link href={`${base}/events`} className="text-sm text-slate-500 hover:text-slate-800">← All events</Link>
            <div className="mt-4 grid gap-10 lg:grid-cols-[1fr_380px]">
              <div className="space-y-8">
                <div>
                  <h1 className="text-3xl font-bold text-slate-900">{e.name}</h1>
                  {e.summary && <p className="mt-2 text-lg text-slate-600">{e.summary}</p>}
                </div>
                {e.images.length > 0 && <Gallery images={e.images} name={e.name} />}
                <dl className="grid grid-cols-2 gap-4 rounded-2xl bg-slate-50 p-5 sm:grid-cols-4">
                  {facts.map(([k, v]) => (
                    <div key={k}><dt className="text-xs text-slate-500">{k}</dt><dd className="font-semibold text-slate-900">{v}</dd></div>
                  ))}
                </dl>
                {e.description && <p className="leading-relaxed whitespace-pre-line text-slate-700">{e.description}</p>}
                {e.lineup.length > 0 && (
                  <section>
                    <h2 className="text-xl font-bold text-slate-900">Lineup</h2>
                    <ul className="mt-3 flex flex-wrap gap-2">
                      {e.lineup.map((name) => <li key={name} className="rounded-full bg-slate-100 px-3 py-1 text-sm font-medium text-slate-700">{name}</li>)}
                    </ul>
                  </section>
                )}
                {e.online ? (
                  <section className="rounded-2xl p-5 ring-1 ring-slate-200">
                    <h2 className="font-semibold text-slate-900">Online event</h2>
                    <p className="mt-1 text-slate-700">You&apos;ll get the link to join on your ticket.</p>
                  </section>
                ) : where && (
                  <section className="rounded-2xl p-5 ring-1 ring-slate-200">
                    <h2 className="font-semibold text-slate-900">Venue</h2>
                    <p className="mt-1 text-slate-700">{where}</p>
                    <a href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(where)}`} target="_blank" rel="noreferrer" className="mt-2 inline-block text-sm font-semibold text-[var(--store)]">
                      Open in maps ↗
                    </a>
                  </section>
                )}
                {business.has_reviews && <ReviewsSection host={host} kind="event" id={e.id} storeName={business.name} />}
              </div>
              <aside className="lg:sticky lg:top-6 lg:h-fit">
                <TicketPicker event={e} host={host} base={base} timeZone={business.timezone} giftCards={business.has_gift_cards} packs={business.has_packs} waitlist={business.has_waitlist} taxPercent={business.tax_on.includes("tickets") ? business.tax_rate : 0} />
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
