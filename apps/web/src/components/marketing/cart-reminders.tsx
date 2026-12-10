"use client";

import { Card, ErrorNote } from "@/components/ui";
import { api } from "@/lib/api";
import { money } from "@/lib/money";
import { useApi } from "@/lib/use-api";

interface Overview {
  on: boolean; hours: number; carts: number; reminded: number; recovered: number; recovered_cents: number;
  recent: { email: string; total_cents: number; updated_at: string; status: "open" | "reminded" | "recovered" | "ordered" }[];
}

const LABEL = { open: ["Saved", "bg-slate-100 text-slate-600"], reminded: ["Reminded", "bg-amber-50 text-amber-700"],
  recovered: ["Recovered", "bg-emerald-50 text-emerald-700"], ordered: ["Ordered", "bg-indigo-50 text-indigo-700"] } as const;

/** Marketing › Cart reminders: one email to shoppers who left at checkout, and what it brought back. */
export function CartReminders({ businessId }: { businessId: string }) {
  const path = `/businesses/${businessId}/cart-reminders`;
  const { data, error, setData } = useApi<Overview>(path);
  if (error) return <ErrorNote>{error}</ErrorNote>;
  if (!data) return null;
  const save = (on: boolean, hours: number) => api<Overview>(path, { method: "PUT", body: JSON.stringify({ on, hours }) }).then(setData);

  return (
    <Card title="Cart reminders" description="When a shopper enters their email at checkout and leaves, they get one email with a link that puts their cart back. Every reminder has a 'stop' link."
      action={
        <label className="flex items-center gap-2 text-sm font-medium text-slate-700">
          <input type="checkbox" checked={data.on} onChange={(e) => save(e.target.checked, data.hours)} /> On
        </label>
      }>
      {data.on && (
        <p className="mb-4 flex flex-wrap items-center gap-2 text-sm text-slate-600">
          Send it
          <select value={data.hours} onChange={(e) => save(true, Number(e.target.value))} className="rounded-lg border-0 px-2 py-1 ring-1 ring-slate-300">
            {[1, 2, 4, 12, 24].map((h) => <option key={h} value={h}>{h} {h === 1 ? "hour" : "hours"}</option>)}
          </select>
          after they leave.
        </p>
      )}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {[["Carts saved", String(data.carts)], ["Reminded", String(data.reminded)], ["Came back and ordered", String(data.recovered)], ["Recovered sales", money(data.recovered_cents)]].map(([l, v]) => (
          <div key={l} className="rounded-lg bg-slate-50 px-4 py-3">
            <p className="text-xs font-medium text-slate-500">{l}</p>
            <p className="text-xl font-semibold text-slate-900 tabular-nums">{v}</p>
          </div>
        ))}
      </div>
      {data.recent.length > 0 && (
        <ul className="mt-4 divide-y divide-slate-100 text-sm">
          {data.recent.map((c, i) => (
            <li key={`${c.email}${i}`} className="flex items-center gap-3 py-2">
              <span className="min-w-0 flex-1 truncate text-slate-700">{c.email}</span>
              <span className="tabular-nums text-slate-600">{money(c.total_cents)}</span>
              <span className={`w-24 rounded-full px-2 py-0.5 text-center text-xs font-semibold ${LABEL[c.status][1]}`}>{LABEL[c.status][0]}</span>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}
