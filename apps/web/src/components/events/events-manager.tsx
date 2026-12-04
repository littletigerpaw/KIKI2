"use client";

import { useState } from "react";
import { ProductImage } from "@/components/shop/price";
import { CheckInBox, Departures } from "@/components/tours/departures";
import { Button, Card, ErrorNote, Loading } from "@/components/ui";
import { money } from "@/lib/money";
import type { EventItem } from "@/lib/types";
import { useApi } from "@/lib/use-api";
import { CATEGORIES, EventForm } from "./event-form";

export function EventsManager({ businessId, manager }: { businessId: string; manager: boolean }) {
  const { data: events, error, reload } = useApi<EventItem[]>(`/businesses/${businessId}/events`);
  const [editing, setEditing] = useState<EventItem | "new" | null>(null);
  const [open, setOpen] = useState<EventItem | null>(null);

  if (error) return <ErrorNote>{error}</ErrorNote>;
  if (!events) return <Loading />;

  if (editing) {
    return <EventForm businessId={businessId} event={editing === "new" ? undefined : editing} onDone={() => { setEditing(null); reload(); }} />;
  }
  if (open) {
    return (
      <div className="space-y-6">
        <button onClick={() => { setOpen(null); reload(); }} className="text-sm text-slate-500 hover:text-slate-800">← All events</button>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-xl font-semibold text-slate-900">{open.name}</h2>
          {manager && <Button variant="secondary" onClick={() => { setEditing(open); setOpen(null); }}>Edit event</Button>}
        </div>
        <Departures businessId={businessId} event={open} manager={manager} />
      </div>
    );
  }

  const category = Object.fromEntries(CATEGORIES);
  return (
    <div className="space-y-6">
      <CheckInBox businessId={businessId} />
      <Card title="Events" description="Concerts, classes, workshops and more. Open one to add dates and see the guest list." action={manager && <Button onClick={() => setEditing("new")}>Add event</Button>}>
        {events.length === 0 ? (
          <p className="rounded-lg bg-slate-50 px-4 py-10 text-center text-sm text-slate-500">No events yet. Add your first one.</p>
        ) : (
          <ul className="divide-y divide-slate-100">
            {events.map((e) => (
              <li key={e.id}>
                <button onClick={() => setOpen(e)} className="flex w-full items-center gap-4 py-3 text-left hover:bg-slate-50">
                  <ProductImage src={e.images[0] ?? null} name={e.name} className="h-14 w-20 shrink-0 rounded-lg text-base" />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-medium text-slate-900">{e.name}</span>
                    <span className="block text-sm text-slate-500">
                      {category[e.category]} · from {money(Math.min(...e.ticket_types.map((x) => x.price_cents)))} ·{" "}
                      {e.next_date ? `next ${new Date(e.next_date).toLocaleDateString(undefined, { month: "short", day: "numeric" })}` : "no dates scheduled"}
                    </span>
                  </span>
                  {e.dates_ahead > 0 && <span className="text-sm text-slate-500">{e.sold_ahead} sold · {e.dates_ahead} {e.dates_ahead === 1 ? "date" : "dates"}</span>}
                  {!e.active && <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs text-slate-500">Hidden</span>}
                  <span className="text-sm font-medium text-indigo-600">Dates →</span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  );
}
