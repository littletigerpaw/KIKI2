"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { useBusiness } from "@/components/business-context";
import { Button, Card, ErrorNote, Loading } from "@/components/ui";
import { api } from "@/lib/api";
import { fileSize } from "@/lib/books";
import { confirmAction } from "@/lib/dialog";

interface Category { key: string; label: string; description: string; days: number | null; count: number; bytes: number }
interface Overview {
  files: { count: number; bytes: number };
  data_bytes: number;
  records_bytes: number;
  categories: Category[];
  kept: { label: string; count: number }[];
}

const AGES = [30, 60, 90, 180, 365, 730];
const age = (d: number) => (d >= 365 ? `${d / 365} year${d === 365 ? "" : "s"}` : `${d} days`);

/** Storage & cleanup: what the business stores, and clearing out what it doesn't need. Money records are never touched. */
export default function StoragePage() {
  const { business } = useBusiness();
  const base = `/businesses/${business.id}/storage`;
  const [data, setData] = useState<Overview | null>(null);
  const [days, setDays] = useState<Record<string, number>>({});
  const [busy, setBusy] = useState<string>();
  const [note, setNote] = useState<string>();
  const [error, setError] = useState<string>();
  const load = useCallback(() => api<Overview>(base).then(setData, (e) => setError(e.message)), [base]);
  useEffect(() => { void load(); }, [load]);

  if (business.role !== "owner" && business.role !== "admin") return <p className="text-slate-600">Only owners and admins can manage storage.</p>;
  if (!data) return error ? <ErrorNote>{error}</ErrorNote> : <Loading label="Measuring your storage…" />;

  const clean = async (c: Category) => {
    const d = c.days === null ? undefined : (days[c.key] ?? c.days);
    const what = c.days === null ? c.label.toLowerCase() : `${c.label.toLowerCase()} older than ${age(d!)}`;
    if (!(await confirmAction(`Delete ${what}? This can't be undone.`, { okLabel: "Delete", danger: true }))) return;
    setBusy(c.key);
    setError(undefined);
    try {
      const r = await api<{ removed: number }>(`${base}/clean`, { method: "POST", body: JSON.stringify({ category: c.key, older_than_days: d }) });
      setNote(`Removed ${r.removed} ${r.removed === 1 ? "item" : "items"} from “${c.label}”.`);
      await load();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(undefined);
    }
  };
  const clearCache = async () => {
    setBusy("cache");
    try {
      await api(`${base}/clear-cache`, { method: "POST" });
      setNote("Cleared. Your site and store use your latest settings right away.");
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(undefined);
    }
  };
  const total = data.files.bytes + data.data_bytes;
  const freeable = data.categories.reduce((s, c) => s + c.bytes, 0);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold text-slate-900">Storage & cleanup</h1>
        <p className="mt-1 text-slate-600">See what your business stores and clear out what you don&apos;t need. Sales and billing records are always kept.</p>
      </div>
      {note && <p role="status" className="rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-800 ring-1 ring-emerald-200">{note}</p>}
      <ErrorNote>{error}</ErrorNote>

      <div className="grid gap-4 sm:grid-cols-3">
        <Stat label="Photos and files" value={fileSize(data.files.bytes)} sub={`${data.files.count} files`} />
        <Stat label="Data (customers, bookings, settings…)" value={fileSize(data.data_bytes)} sub={`${fileSize(total)} in total`} />
        <Stat label="Records archive" value={fileSize(data.records_bytes)} sub="Free: doesn't count toward your storage" />
      </div>

      <Card title="Clean up" description={freeable ? `Up to ${fileSize(freeable)} can be cleared with the settings below.` : "Nothing to clear right now."}>
        <ul className="divide-y divide-slate-100">
          {data.categories.map((c) => (
            <li key={c.key} className="flex flex-wrap items-center gap-3 py-3">
              <div className="min-w-0 flex-1">
                <p className="font-medium text-slate-900">{c.label}</p>
                <p className="text-sm text-slate-500">{c.description}</p>
              </div>
              {c.days !== null && (
                <select aria-label={`${c.label}: older than`} className="rounded-lg border-0 bg-slate-100 py-1.5 pl-2 pr-7 text-sm"
                  value={days[c.key] ?? c.days} onChange={(e) => setDays({ ...days, [c.key]: Number(e.target.value) })}>
                  {[...new Set([...AGES, c.days])].sort((a, b) => a - b).map((d) => <option key={d} value={d}>Older than {age(d)}</option>)}
                </select>
              )}
              <span className="w-32 text-right text-sm tabular-nums text-slate-600">{c.count} · {fileSize(c.bytes)}</span>
              <Button variant="secondary" disabled={!!busy || (c.count === 0 && (days[c.key] ?? c.days) === c.days)} onClick={() => clean(c)}>
                {busy === c.key ? "Deleting…" : "Delete"}
              </Button>
            </li>
          ))}
        </ul>
        <p className="mt-3 text-xs text-slate-500">Counts use the default ages; a different age is applied when you delete. Tip: clear old site versions first; photos used only by those versions then show as unused.</p>
      </Card>

      <Card title="Always kept" description="Tax rules usually ask businesses to keep these for 5 to 7 years, so they're never cleaned. Each finished month is also saved as a records file for your bookkeeper.">
        <ul className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
          {data.kept.map((k) => <li key={k.label} className="flex justify-between rounded-lg bg-slate-50 px-3 py-2 text-sm"><span>🔒 {k.label}</span><span className="tabular-nums text-slate-500">{k.count}</span></li>)}
        </ul>
        <p className="mt-3 text-sm"><Link href={`/dashboard/books/${business.id}`} className="font-medium text-indigo-600 hover:underline">Open Books & tax →</Link></p>
      </Card>

      <Card title="Refresh cached settings" description="KIKI keeps some of your settings in memory for speed (like your store's security rules). If a change doesn't seem to show, refresh them.">
        <Button variant="secondary" disabled={!!busy} onClick={clearCache}>{busy === "cache" ? "Refreshing…" : "Refresh now"}</Button>
      </Card>
    </div>
  );
}

function Stat({ label, value, sub }: { label: string; value: string; sub: string }) {
  return (
    <div className="rounded-xl bg-white p-4 shadow-sm ring-1 ring-slate-200">
      <p className="text-sm text-slate-500">{label}</p>
      <p className="mt-1 text-2xl font-semibold tabular-nums text-slate-900">{value}</p>
      <p className="text-xs text-slate-500">{sub}</p>
    </div>
  );
}
