import { Suspense } from "react";
import { EventCard } from "@/components/events/event-card";
import { VenueHireBanner } from "@/components/events/venue-hire";
import { StoreShell, storeTitle } from "@/components/store-shell";
import { loadEvents } from "@/lib/store";

type Props = PageProps<"/sites/[host]/events">;

export async function generateMetadata({ params }: Props) {
  return storeTitle((await params).host, "Events", { path: "/events", description: "Upcoming events: get your tickets online." });
}

async function Content({ params }: Props) {
  const { host: hostParam } = await params;
  return (
    <StoreShell hostParam={hostParam}>
      {async ({ business, host, base }) => {
        if (!business.has_events) return <p className="py-24 text-center text-slate-500">No events here yet.</p>;
        const events = (await loadEvents(host)) ?? [];
        return (
          <div className="mx-auto max-w-6xl px-6 py-12">
            <h1 className="mb-6 text-3xl font-bold text-slate-900">Upcoming events</h1>
            <VenueHireBanner host={host} base={base} />
            {events.length === 0 ? (
              <p className="py-16 text-center text-slate-500">New events are coming soon.</p>
            ) : (
              <ul className="mt-2 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
                {events.map((e) => <li key={e.id}><EventCard e={e} base={base} timeZone={business.timezone} /></li>)}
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
