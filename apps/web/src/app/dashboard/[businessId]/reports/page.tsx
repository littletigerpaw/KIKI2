"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useBusiness } from "@/components/business-context";
import { TeamReport } from "@/components/reports/team-report";
import { Button, Card, ErrorNote, inputClass } from "@/components/ui";
import { ApiError, api } from "@/lib/api";
import { money } from "@/lib/money";

interface Source { key: string; label: string; cents: number; count: number }
interface Day { date: string; cents: number; count: number }
interface TopItem { name: string; source: string; quantity: number; cents: number }
interface Report {
  start: string; end: string; timezone: string; total_cents: number; count: number; average_cents: number;
  previous_total_cents: number; previous_count: number; sources: Source[]; days: Day[]; top_items: TopItem[];
  customers: number; repeat_customers: number; new_accounts: number; active_members: number; members_monthly_cents: number;
}

const SOURCE_LABEL: Record<string, string> = {
  online: "Online store", pos: "In store", food: "Food orders", tickets: "Tickets", rentals: "Rentals",
  bookings: "Appointments & classes", packs: "Class packs", gift_cards: "Gift cards", invoices: "Invoices",
};

const ymd = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const shift = (day: string, n: number) => {
  const d = new Date(`${day}T12:00:00`);
  d.setDate(d.getDate() + n);
  return ymd(d);
};
const short = (day: string) => new Date(`${day}T12:00:00`).toLocaleDateString(undefined, { month: "short", day: "numeric" });

function presets(today: string): [string, string, string][] {
  const d = new Date(`${today}T12:00:00`);
  const monthStart = ymd(new Date(d.getFullYear(), d.getMonth(), 1));
  const lastMonthEnd = ymd(new Date(d.getFullYear(), d.getMonth(), 0));
  const lastMonthStart = ymd(new Date(d.getFullYear(), d.getMonth() - 1, 1));
  return [
    ["Last 7 days", shift(today, -6), today],
    ["Last 30 days", shift(today, -29), today],
    ["This month", monthStart, today],
    ["Last month", lastMonthStart, lastMonthEnd],
    ["Last 90 days", shift(today, -89), today],
    ["This year", `${d.getFullYear()}-01-01`, today],
  ];
}

function change(now: number, before: number) {
  if (!before) return now ? { text: "New", up: true } : null;
  const pct = Math.round(((now - before) / before) * 100);
  return { text: `${pct > 0 ? "+" : ""}${pct}%`, up: pct >= 0 };
}

export default function ReportsPage() {
  const { business } = useBusiness();
  const today = ymd(new Date());
  const [range, setRange] = useState<[string, string]>([shift(today, -29), today]);
  const [report, setReport] = useState<Report>();
  const [error, setError] = useState<{ status: number; message: string }>();

  useEffect(() => {
    let stale = false;
    api<Report>(`/businesses/${business.id}/reports?start=${range[0]}&end=${range[1]}`).then(
      (r) => { if (!stale) { setReport(r); setError(undefined); } },
      (e: Error) => { if (!stale) setError({ status: e instanceof ApiError ? e.status : 0, message: e.message }); },
    );
    return () => { stale = true; };
  }, [business.id, range]);

  if (error?.status === 402) {
    return (
      <Card title="Reports" description="See every sale across your business in one place.">
        <div className="rounded-xl bg-gradient-to-br from-indigo-50 to-violet-50 p-8 text-center ring-1 ring-indigo-100">
          <p className="text-3xl">📊</p>
          <p className="mt-2 font-semibold text-slate-900">Reports are on the Pro and Premium plans</p>
          <p className="mx-auto mt-1 max-w-md text-sm text-slate-600">Sales across your shop, bookings, tickets, rentals and more, compared with the period before, with your top sellers and customers, and a CSV download.</p>
          <Link href={`/dashboard/${business.id}/billing`} className="mt-5 inline-block rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-500">See plans</Link>
        </div>
      </Card>
    );
  }

  const presetList = presets(today);
  const active = presetList.find(([, s, e]) => s === range[0] && e === range[1])?.[0];
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900">Reports</h1>
          <p className="text-sm text-slate-500">{short(range[0])} – {short(range[1])}, compared with the {((new Date(`${range[1]}T12:00:00`).getTime() - new Date(`${range[0]}T12:00:00`).getTime()) / 86_400_000) + 1} days before</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <select aria-label="Period" value={active ?? "custom"} onChange={(e) => { const p = presetList.find(([l]) => l === e.target.value); if (p) setRange([p[1], p[2]]); }}
            className={`w-auto ${inputClass}`}>
            {presetList.map(([l]) => <option key={l}>{l}</option>)}
            {!active && <option value="custom">Custom</option>}
          </select>
          <input type="date" aria-label="From" value={range[0]} max={range[1]} onChange={(e) => e.target.value && setRange([e.target.value, range[1]])} className={`w-auto ${inputClass}`} />
          <span className="text-slate-400">–</span>
          <input type="date" aria-label="To" value={range[1]} min={range[0]} max={today} onChange={(e) => e.target.value && setRange([range[0], e.target.value])} className={`w-auto ${inputClass}`} />
          {report && <Button variant="secondary" onClick={() => download(report, business.name)}>Download CSV</Button>}
        </div>
      </div>

      <ErrorNote>{error?.message}</ErrorNote>
      {!report ? <div className="h-96 animate-pulse rounded-xl bg-slate-100" /> : <ReportView r={report} />}
      {report && <TeamReport businessId={business.id} start={range[0]} end={range[1]} />}
    </div>
  );
}

function ReportView({ r }: { r: Report }) {
  const salesChange = change(r.total_cents, r.previous_total_cents);
  const countChange = change(r.count, r.previous_count);
  const tiles: { label: string; value: string; delta?: { text: string; up: boolean } | null; note?: string }[] = [
    { label: "Sales", value: money(r.total_cents), delta: salesChange, note: `${money(r.previous_total_cents)} before` },
    { label: "Number of sales", value: String(r.count), delta: countChange, note: `${r.previous_count} before` },
    { label: "Average sale", value: money(r.average_cents) },
    { label: "Customers", value: String(r.customers), note: `${r.repeat_customers} bought more than once · ${r.new_accounts} new accounts` },
    ...(r.active_members ? [{ label: "Members", value: String(r.active_members), note: `${money(r.members_monthly_cents)} a month` }] : []),
  ];
  const max = Math.max(...r.sources.map((s) => s.cents), 1);

  return (
    <>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
        {tiles.map((t) => (
          <div key={t.label} className="rounded-xl bg-white p-4 shadow-sm ring-1 ring-slate-200">
            <p className="text-xs font-medium text-slate-500">{t.label}</p>
            <p className="mt-1 flex items-baseline gap-2">
              <span className="text-2xl font-semibold tracking-tight text-slate-900 tabular-nums">{t.value}</span>
              {t.delta && <span className={`text-xs font-semibold ${t.delta.up ? "text-emerald-700" : "text-rose-700"}`}>{t.delta.up ? "▲" : "▼"} {t.delta.text}</span>}
            </p>
            {t.note && <p className="mt-0.5 text-xs text-slate-500">{t.note}</p>}
          </div>
        ))}
      </div>

      <Card title="Sales by day">
        <DailyChart days={r.days} />
      </Card>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card title="Where sales came from">
          {r.sources.length === 0 ? <p className="py-8 text-center text-sm text-slate-500">No sales in this period.</p> : (
            <ul className="space-y-3">
              {r.sources.map((s) => (
                <li key={s.key}>
                  <div className="flex justify-between gap-3 text-sm">
                    <span className="font-medium text-slate-800">{s.label}</span>
                    <span className="text-slate-600 tabular-nums">{money(s.cents)} <span className="text-slate-400">· {s.count} · {Math.round((s.cents / Math.max(r.total_cents, 1)) * 100)}%</span></span>
                  </div>
                  <div className="mt-1 h-2 rounded-full bg-slate-100">
                    <div className="h-2 rounded-full bg-indigo-500" style={{ width: `${Math.max((s.cents / max) * 100, 1)}%` }} />
                  </div>
                </li>
              ))}
            </ul>
          )}
        </Card>
        <Card title="Top sellers">
          {r.top_items.length === 0 ? <p className="py-8 text-center text-sm text-slate-500">Nothing sold yet in this period.</p> : (
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left text-xs text-slate-500"><th className="pb-2 font-medium">Item</th><th className="pb-2 text-right font-medium">Sold</th><th className="pb-2 text-right font-medium">Sales</th></tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {r.top_items.map((t) => (
                  <tr key={`${t.source}${t.name}`}>
                    <td className="py-2"><span className="font-medium text-slate-800">{t.name}</span><span className="block text-xs text-slate-400">{SOURCE_LABEL[t.source] ?? t.source}</span></td>
                    <td className="py-2 text-right tabular-nums text-slate-600">{t.quantity}</td>
                    <td className="py-2 text-right font-medium tabular-nums text-slate-900">{money(t.cents)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </Card>
      </div>
      <p className="text-xs text-slate-500">
        Sales are money taken: orders, tickets, rentals, packs, gift cards sold, paid invoices, and appointments and classes (counted on the day of the visit).
        Parts paid with gift cards aren&apos;t counted twice. Cancelled sales are left out. Times are in {r.timezone.replaceAll("_", " ")}.
      </p>
    </>
  );
}

/** One series: thin rounded bars on a quiet grid, with a tooltip per day. */
function DailyChart({ days }: { days: Day[] }) {
  const [hover, setHover] = useState<number>();
  const max = Math.max(...days.map((d) => d.cents), 1);
  const step = niceStep(max);
  const top = Math.ceil(max / step) * step;
  const ticks = Array.from({ length: Math.round(top / step) + 1 }, (_, i) => i * step);
  const every = Math.ceil(days.length / 8);
  const h = hover === undefined ? undefined : days[hover];

  return (
    <div>
      <div className="relative flex h-56 gap-3">
        <div className="relative w-14 shrink-0 text-right text-[11px] text-slate-400 tabular-nums">
          {ticks.map((t) => <span key={t} className="absolute right-0 -translate-y-1/2" style={{ bottom: `${(t / top) * 100}%`, transform: "translateY(50%)" }}>{money(t).replace(".00", "")}</span>)}
        </div>
        <div className="relative flex-1" onMouseLeave={() => setHover(undefined)}>
          {ticks.map((t) => <div key={t} className="absolute inset-x-0 border-t border-slate-100" style={{ bottom: `${(t / top) * 100}%` }} />)}
          <div className="absolute inset-0 flex items-end gap-[2px]">
            {days.map((d, i) => (
              <div key={d.date} className="flex h-full flex-1 items-end" onMouseEnter={() => setHover(i)} onFocus={() => setHover(i)} tabIndex={0}
                aria-label={`${short(d.date)}: ${money(d.cents)}, ${d.count} sales`}>
                <div className={`w-full rounded-t-[4px] transition-colors ${hover === i ? "bg-indigo-700" : "bg-indigo-500"}`}
                  style={{ height: d.cents ? `max(${(d.cents / top) * 100}%, 2px)` : "0" }} />
              </div>
            ))}
          </div>
          {h && hover !== undefined && (
            <div className="pointer-events-none absolute -top-2 z-10 -translate-x-1/2 -translate-y-full rounded-lg bg-slate-900 px-3 py-2 text-xs text-white shadow-lg"
              style={{ left: `${((hover + 0.5) / days.length) * 100}%` }}>
              <p className="font-semibold">{new Date(`${h.date}T12:00:00`).toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric" })}</p>
              <p className="tabular-nums">{money(h.cents)} · {h.count} {h.count === 1 ? "sale" : "sales"}</p>
            </div>
          )}
        </div>
      </div>
      <div className="mt-2 ml-[4.25rem] flex gap-[2px] text-[11px] text-slate-400">
        {days.map((d, i) => <span key={d.date} className="flex-1 text-center">{i % every === 0 ? short(d.date) : ""}</span>)}
      </div>
    </div>
  );
}

function niceStep(max: number) {
  const raw = max / 4;
  const mag = 10 ** Math.floor(Math.log10(raw));
  const n = raw / mag;
  return (n <= 1 ? 1 : n <= 2 ? 2 : n <= 5 ? 5 : 10) * mag;
}

function download(r: Report, name: string) {
  const esc = (v: string | number) => `"${String(v).replaceAll('"', '""')}"`;
  const rows: (string | number)[][] = [
    [`${name} sales report`, `${r.start} to ${r.end}`], [],
    ["Total sales", (r.total_cents / 100).toFixed(2)], ["Number of sales", r.count], ["Average sale", (r.average_cents / 100).toFixed(2)],
    ["Previous period sales", (r.previous_total_cents / 100).toFixed(2)], ["Customers", r.customers], ["Repeat customers", r.repeat_customers], [],
    ["Date", "Sales", "Number of sales"], ...r.days.map((d) => [d.date, (d.cents / 100).toFixed(2), d.count]), [],
    ["Source", "Sales", "Number of sales"], ...r.sources.map((s) => [s.label, (s.cents / 100).toFixed(2), s.count]), [],
    ["Top seller", "Source", "Sold", "Sales"], ...r.top_items.map((t) => [t.name, SOURCE_LABEL[t.source] ?? t.source, t.quantity, (t.cents / 100).toFixed(2)]),
  ];
  const blob = new Blob([rows.map((row) => row.map(esc).join(",")).join("\n")], { type: "text/csv" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = `sales-${r.start}-to-${r.end}.csv`;
  a.click();
  URL.revokeObjectURL(a.href);
}
