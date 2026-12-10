"use client";

import { useState } from "react";
import { Card, ErrorNote, Loading } from "@/components/ui";
import { api } from "@/lib/api";
import { useApi } from "@/lib/use-api";
import { dayIn, timeIn } from "@/lib/when";
import { confirmAction } from "@/lib/dialog";

interface Entry {
  id: string; kind: "class" | "tickets"; label: string; starts_at: string; service_id: string | null; session_id: string | null;
  name: string; email: string; phone: string | null; party_size: number;
  status: "waiting" | "offered" | "booked" | "expired" | "left" | "removed"; offer_expires_at: string | null; created_at: string;
}

const STATUS: Record<Entry["status"], [string, string]> = {
  waiting: ["Waiting", "bg-slate-100 text-slate-700"],
  offered: ["Spot offered", "bg-green-100 text-green-800"],
  booked: ["Booked", "bg-indigo-100 text-indigo-800"],
  expired: ["Didn't claim", "bg-amber-100 text-amber-800"],
  left: ["Left", "bg-slate-100 text-slate-500"],
  removed: ["Removed", "bg-slate-100 text-slate-500"],
};

/** Everyone waiting for full classes and sold-out dates, grouped by class time or date. */
export function WaitlistManager({ businessId, timeZone }: { businessId: string; timeZone: string }) {
  const { data, error, reload } = useApi<Entry[]>(`/businesses/${businessId}/waitlist`);
  const [actionError, setActionError] = useState<string>();

  async function remove(e: Entry) {
    if (!(await confirmAction(`Take ${e.name} off the waitlist?${e.status === "offered" ? " The spot they're holding goes to the next person." : ""}`))) return;
    setActionError(undefined);
    await api(`/businesses/${businessId}/waitlist/${e.id}`, { method: "DELETE" }).then(reload, (err: Error) => setActionError(err.message));
  }

  const groups = new Map<string, Entry[]>();
  for (const e of data ?? []) {
    const key = `${e.service_id ?? e.session_id}|${e.starts_at}`;
    groups.set(key, [...(groups.get(key) ?? []), e]);
  }

  return (
    <Card title="Waitlists" description="When a class or date is full, customers can join its waitlist. When a spot opens, the next person in line is emailed and the spot is held for them for up to 4 hours; if they don't claim it, it goes to the next person.">
      <ErrorNote>{error ?? actionError}</ErrorNote>
      {!data ? <Loading /> : groups.size === 0 ? (
        <p className="rounded-lg bg-slate-50 px-4 py-10 text-center text-sm text-slate-500">Nobody is waiting for anything right now.</p>
      ) : (
        <div className="space-y-6">
          {[...groups.values()].map((list) => {
            const first = list[0];
            const waiting = list.filter((e) => e.status === "waiting").reduce((n, e) => n + e.party_size, 0);
            return (
              <section key={`${first.service_id ?? first.session_id}|${first.starts_at}`}>
                <h3 className="font-semibold text-slate-900">
                  {first.label} <span className="font-normal text-slate-500">· {dayIn(first.starts_at, timeZone)} at {timeIn(first.starts_at, timeZone)}</span>
                </h3>
                <p className="text-xs text-slate-500">{waiting} {waiting === 1 ? "person" : "people"} waiting</p>
                <ol className="mt-2 divide-y divide-slate-100 rounded-lg ring-1 ring-slate-200">
                  {list.map((e, i) => (
                    <li key={e.id} className="flex items-center justify-between gap-3 px-4 py-2.5 text-sm">
                      <span>
                        <span className="mr-2 text-slate-400">{i + 1}.</span>
                        {e.name}{e.party_size > 1 && <span className="text-slate-500"> + {e.party_size - 1}</span>}
                        <span className="block pl-5 text-xs text-slate-500">{e.email}{e.phone ? ` · ${e.phone}` : ""}</span>
                      </span>
                      <span className="flex items-center gap-3">
                        <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${STATUS[e.status][1]}`}>
                          {STATUS[e.status][0]}
                          {e.status === "offered" && e.offer_expires_at && ` until ${timeIn(e.offer_expires_at, timeZone)}`}
                        </span>
                        {(e.status === "waiting" || e.status === "offered") && (
                          <button onClick={() => remove(e)} className="text-xs font-medium text-red-600">Remove</button>
                        )}
                      </span>
                    </li>
                  ))}
                </ol>
              </section>
            );
          })}
        </div>
      )}
    </Card>
  );
}
