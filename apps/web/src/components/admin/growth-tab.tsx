"use client";

import { useState } from "react";
import { Stat } from "@/components/admin/businesses-tab";
import { ErrorNote, Loading } from "@/components/ui";
import { money } from "@/lib/money";
import { useApi } from "@/lib/use-api";

interface Week { start: string; signups: number; businesses: number | null; paying: number | null; trialing: number | null; mrr_cents: number | null }
interface Growth { weeks: Week[]; tracking_since: string | null }

const short = (d: string) => new Date(`${d}T12:00:00`).toLocaleDateString(undefined, { month: "short", day: "numeric" });
const dollars = (c: number) => money(c).replace(".00", "");

/** How KIKI is growing, week by week. */
export function GrowthTab() {
  const [weeks, setWeeks] = useState(26);
  const { data, error } = useApi<Growth>(`/admin/growth?weeks=${weeks}`);
  if (error) return <ErrorNote>{error}</ErrorNote>;
  if (!data) return <Loading />;

  const w = data.weeks;
  const now = w[w.length - 1];
  const ago = w[w.length - 5]; // four weeks back
  const delta = (a: number | null | undefined, b: number | null | undefined, fmt: (n: number) => string) =>
    a == null || b == null ? "No history yet" : a === b ? "Same as 4 weeks ago" : `${a > b ? "+" : "−"}${fmt(Math.abs(a - b))} vs 4 weeks ago`;
  const signups4 = w.slice(-4).reduce((n, x) => n + x.signups, 0);
  const signupsPrev4 = w.slice(-8, -4).reduce((n, x) => n + x.signups, 0);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm text-slate-500">
          {data.tracking_since
            ? `Paying businesses and plan revenue are tracked from ${short(data.tracking_since)} (saved once a day). Sign-ups go back to the start.`
            : "Paying businesses and plan revenue start tracking today (saved once a day by the scheduled jobs). Sign-ups go back to the start."}
        </p>
        <select value={weeks} onChange={(e) => setWeeks(Number(e.target.value))} aria-label="Period" className="rounded-lg border-0 px-2 py-1.5 text-sm ring-1 ring-slate-300">
          <option value={12}>Last 12 weeks</option><option value={26}>Last 6 months</option><option value={52}>Last year</option><option value={104}>Last 2 years</option>
        </select>
      </div>

      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Stat label="Monthly plan revenue" value={dollars(now.mrr_cents ?? 0)} note={delta(now.mrr_cents, ago?.mrr_cents, dollars)} />
        <Stat label="Paying businesses" value={String(now.paying ?? 0)} note={delta(now.paying, ago?.paying, String)} />
        <Stat label="On trial" value={String(now.trialing ?? 0)} note={delta(now.trialing, ago?.trialing, String)} />
        <Stat label="Sign-ups (4 weeks)" value={String(signups4)} note={signupsPrev4 === signups4 ? "Same as the 4 weeks before" : `${signups4 > signupsPrev4 ? "+" : "−"}${Math.abs(signups4 - signupsPrev4)} vs the 4 weeks before`} />
      </div>

      <ChartCard title="Monthly plan revenue" weeks={w} value={(x) => x.mrr_cents} format={dollars}
        detail={(x) => (x.paying == null ? "" : `${x.paying} paying`)} />
      <ChartCard title="Paying businesses" weeks={w} value={(x) => x.paying} format={String}
        detail={(x) => (x.trialing == null ? "" : `${x.trialing} on trial · ${x.businesses} in total`)} />
      <ChartCard title="New businesses per week" weeks={w} value={(x) => x.signups} format={String} detail={() => ""} />

      <details className="text-sm">
        <summary className="cursor-pointer text-slate-500">Show as a table</summary>
        <div className="mt-2 overflow-x-auto rounded-xl bg-white ring-1 ring-slate-200">
          <table className="w-full text-left tabular-nums">
            <thead className="text-xs text-slate-500"><tr>{["Week of", "Sign-ups", "Businesses", "Paying", "On trial", "Plan revenue / mo"].map((h) => <th key={h} className="px-3 py-2 font-medium">{h}</th>)}</tr></thead>
            <tbody className="divide-y divide-slate-100">
              {[...w].reverse().map((x) => (
                <tr key={x.start}>
                  <td className="px-3 py-1.5">{short(x.start)}</td><td className="px-3 py-1.5">{x.signups}</td>
                  <td className="px-3 py-1.5">{x.businesses ?? "–"}</td><td className="px-3 py-1.5">{x.paying ?? "–"}</td>
                  <td className="px-3 py-1.5">{x.trialing ?? "–"}</td><td className="px-3 py-1.5">{x.mrr_cents == null ? "–" : dollars(x.mrr_cents)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </div>
  );
}

function niceTop(max: number) {
  if (max <= 4) return 4;
  const raw = max / 4;
  const mag = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => s >= raw) ?? 10 * mag;
  return Math.ceil(max / step) * step;
}

/** One measure, one column per week (no column for weeks before tracking began). Hover or focus a week for details. */
function ChartCard({ title, weeks, value, format, detail }: {
  title: string; weeks: Week[]; value: (w: Week) => number | null; format: (n: number) => string; detail: (w: Week) => string;
}) {
  const [hover, setHover] = useState<number>();
  const values = weeks.map(value);
  const top = niceTop(Math.max(0, ...values.map((v) => v ?? 0)));
  const ticks = [0, top / 4, top / 2, (top * 3) / 4, top];
  const every = Math.ceil(weeks.length / 8);
  const h = hover === undefined ? undefined : weeks[hover];
  const hv = hover === undefined ? undefined : values[hover];

  return (
    <section className="rounded-xl bg-white p-4 ring-1 ring-slate-200">
      <h2 className="text-sm font-semibold text-slate-900">{title}</h2>
      <div className="relative mt-3 flex h-44 gap-3">
        <div className="relative w-12 shrink-0 text-right text-[11px] text-slate-400 tabular-nums">
          {ticks.map((t) => <span key={t} className="absolute right-0" style={{ bottom: `${(t / top) * 100}%`, transform: "translateY(50%)" }}>{format(t)}</span>)}
        </div>
        <div className="relative flex-1" onMouseLeave={() => setHover(undefined)}>
          {ticks.map((t) => <div key={t} className="absolute inset-x-0 border-t border-slate-100" style={{ bottom: `${(t / top) * 100}%` }} />)}
          <div className="absolute inset-0 flex items-end gap-[2px]">
            {weeks.map((wk, i) => {
              const v = values[i];
              return (
                <div key={wk.start} className="flex h-full flex-1 items-end" onMouseEnter={() => setHover(i)} onFocus={() => setHover(i)} tabIndex={0}
                  aria-label={`Week of ${short(wk.start)}: ${v == null ? "not tracked yet" : format(v)}`}>
                  {v != null && (
                    <div className={`w-full rounded-t-[4px] transition-colors ${hover === i ? "bg-indigo-700" : "bg-indigo-500"}`}
                      style={{ height: v ? `max(${(v / top) * 100}%, 2px)` : "0" }} />
                  )}
                </div>
              );
            })}
          </div>
          {h && hover !== undefined && (
            <div className="pointer-events-none absolute -top-2 z-10 -translate-x-1/2 -translate-y-full rounded-lg bg-slate-900 px-3 py-2 text-xs whitespace-nowrap text-white shadow-lg"
              style={{ left: `${((hover + 0.5) / weeks.length) * 100}%` }}>
              <p className="font-semibold">Week of {short(h.start)}</p>
              <p className="tabular-nums">{hv == null ? "Not tracked yet" : format(hv)}{hv != null && detail(h) ? ` · ${detail(h)}` : ""}</p>
            </div>
          )}
        </div>
      </div>
      <div className="mt-2 ml-[3.75rem] flex gap-[2px] text-[11px] text-slate-400">
        {weeks.map((wk, i) => <span key={wk.start} className="flex-1 text-center">{i % every === 0 ? short(wk.start) : ""}</span>)}
      </div>
    </section>
  );
}
