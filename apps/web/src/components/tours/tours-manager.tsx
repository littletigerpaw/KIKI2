"use client";

import { useState } from "react";
import { ProductImage } from "@/components/shop/price";
import { Button, Card, ErrorNote, Loading } from "@/components/ui";
import { money } from "@/lib/money";
import type { Tour } from "@/lib/types";
import { useApi } from "@/lib/use-api";
import { tripLength } from "@/lib/when";
import { CheckInBox, Departures } from "./departures";
import { TourForm } from "./tour-form";

export function ToursManager({ businessId, manager }: { businessId: string; manager: boolean }) {
  const { data: tours, error, reload } = useApi<Tour[]>(`/businesses/${businessId}/tours`);
  const [editing, setEditing] = useState<Tour | "new" | null>(null);
  const [open, setOpen] = useState<Tour | null>(null);

  if (error) return <ErrorNote>{error}</ErrorNote>;
  if (!tours) return <Loading />;

  if (editing) {
    return <TourForm businessId={businessId} tour={editing === "new" ? undefined : editing} onDone={() => { setEditing(null); reload(); }} />;
  }
  if (open) {
    return (
      <div className="space-y-6">
        <button onClick={() => { setOpen(null); reload(); }} className="text-sm text-slate-500 hover:text-slate-800">← All tours</button>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-xl font-semibold text-slate-900">{open.name}</h2>
          {manager && <Button variant="secondary" onClick={() => { setEditing(open); setOpen(null); }}>Edit tour</Button>}
        </div>
        <Departures businessId={businessId} tour={open} manager={manager} />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <CheckInBox businessId={businessId} />
      <Card title="Tours & trips" description="Your own tours and partners' tours, all booked on your site. Open one to schedule departures and see who's coming." action={manager && <Button onClick={() => setEditing("new")}>Add tour</Button>}>
        {tours.length === 0 ? (
          <p className="rounded-lg bg-slate-50 px-4 py-10 text-center text-sm text-slate-500">No tours yet. Add your first one.</p>
        ) : (
          <ul className="divide-y divide-slate-100">
            {tours.map((t) => (
              <li key={t.id}>
                <button onClick={() => setOpen(t)} className="flex w-full items-center gap-4 py-3 text-left hover:bg-slate-50">
                  <ProductImage src={t.images[0] ?? null} name={t.name} className="h-14 w-20 shrink-0 rounded-lg text-base" />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-medium text-slate-900">{t.name}</span>
                    <span className="block text-sm text-slate-500">
                      {tripLength(t.duration_minutes)} · from {money(Math.min(...t.ticket_types.map((x) => x.price_cents)))} ·{" "}
                      {t.next_departure ? `next ${new Date(t.next_departure).toLocaleDateString(undefined, { month: "short", day: "numeric" })}` : "no dates scheduled"}
                    </span>
                  </span>
                  {t.operator_name && (
                    <span className="rounded-full bg-indigo-50 px-2.5 py-0.5 text-xs text-indigo-700">
                      {t.operator_name} · {{ request: "on request", instant: "instant", live: "live" }[t.booking_mode]}
                    </span>
                  )}
                  {!t.active && <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs text-slate-500">Hidden</span>}
                  <span className="text-sm font-medium text-indigo-600">Departures →</span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  );
}
