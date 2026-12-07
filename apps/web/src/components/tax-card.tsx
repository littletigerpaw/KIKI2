"use client";

import { useState, type FormEvent } from "react";
import { Button, Card, ErrorNote, Loading, inputClass } from "@/components/ui";
import { api } from "@/lib/api";
import { money } from "@/lib/money";
import { useApi } from "@/lib/use-api";

interface Settings { rate: string; label: string; areas: string[] }
interface Report { start: string; end: string; label: string; rate: string; areas: { area: string; sales_cents: number; tax_cents: number }[]; total_tax_cents: number }

const AREAS: [string, string][] = [["products", "Products (online and in store)"], ["food", "Food orders"], ["rentals", "Rentals"], ["tickets", "Tours & event tickets"]];
const REPORT_AREAS: Record<string, string> = { online: "Online orders", in_store: "In-person sales", food: "Food orders", rentals: "Rentals", tickets: "Tours & events" };

/** The business's sales tax: one rate, what it applies to, and what's been collected. */
export function TaxCard({ businessId, canEdit }: { businessId: string; canEdit: boolean }) {
  const { data, error, reload } = useApi<Settings>(`/businesses/${businessId}/tax-settings`);
  if (error) return <Card title="Sales tax"><ErrorNote>{error}</ErrorNote></Card>;
  if (!data) return <Card title="Sales tax"><Loading /></Card>;
  return (
    <>
      <TaxForm key={JSON.stringify(data)} businessId={businessId} initial={data} canEdit={canEdit} onSaved={reload} />
      {canEdit && <TaxReport businessId={businessId} />}
    </>
  );
}

function TaxForm({ businessId, initial, canEdit, onSaved }: { businessId: string; initial: Settings; canEdit: boolean; onSaved: () => void }) {
  const [rate, setRate] = useState(String(Number(initial.rate)));
  const [label, setLabel] = useState(initial.label);
  const [areas, setAreas] = useState<string[]>(initial.areas);
  const [msg, setMsg] = useState<string>();
  const [error, setError] = useState<string>();

  async function save(e: FormEvent) {
    e.preventDefault();
    setError(undefined);
    try {
      await api(`/businesses/${businessId}/tax-settings`, { method: "PUT", body: JSON.stringify({ rate: rate || "0", label, areas }) });
      setMsg("Saved. New sales use it; past ones keep the tax they charged.");
      onSaved();
    } catch (err) {
      setError((err as Error).message);
    }
  }

  return (
    <Card title="Sales tax" description="Your combined rate (state + city/county), added at checkout and at the Register. Tips, delivery fees and gift cards aren't taxed.">
      <form onSubmit={save} className="space-y-4">
        <div className="flex flex-wrap gap-4">
          <label className="text-sm font-medium text-slate-700">Rate (%)
            <input disabled={!canEdit} inputMode="decimal" value={rate} onChange={(e) => setRate(e.target.value)} placeholder="8.25" className={`mt-1 block w-28 ${inputClass}`} />
          </label>
          <label className="text-sm font-medium text-slate-700">Name on receipts
            <input disabled={!canEdit} maxLength={40} value={label} onChange={(e) => setLabel(e.target.value)} className={`mt-1 block w-56 ${inputClass}`} />
          </label>
        </div>
        <div className="space-y-1.5 text-sm text-slate-700">
          <p className="font-medium">Charge it on</p>
          {AREAS.map(([k, name]) => (
            <label key={k} className="flex items-center gap-2"><input type="checkbox" disabled={!canEdit} checked={areas.includes(k)} onChange={(e) => setAreas(e.target.checked ? [...areas, k] : areas.filter((a) => a !== k))} /> {name}</label>
          ))}
          <p className="text-xs text-slate-500">Products can be marked not taxable one by one (for example, some groceries).</p>
        </div>
        {canEdit && <Button type="submit">Save</Button>}
        {msg && <p className="text-sm text-green-700">{msg}</p>}
        <ErrorNote>{error}</ErrorNote>
        <p className="text-xs text-slate-400">Not sure of your rate? Check your state&apos;s tax website. Rules for food, services and admissions vary by state.</p>
      </form>
    </Card>
  );
}

function TaxReport({ businessId }: { businessId: string }) {
  const today = new Date().toISOString().slice(0, 10);
  const [start, setStart] = useState(today.slice(0, 8) + "01");
  const [end, setEnd] = useState(today);
  const { data, error } = useApi<Report>(`/businesses/${businessId}/tax-report?start=${start}&end=${end}`);
  return (
    <Card title="Tax report" description="Sales tax you collected, for filing. Refunds are taken off.">
      <div className="mb-4 flex flex-wrap items-center gap-2 text-sm">
        <input type="date" value={start} onChange={(e) => e.target.value && setStart(e.target.value)} aria-label="From" className="rounded-lg px-3 py-1.5 ring-1 ring-slate-300" />
        <span>to</span>
        <input type="date" value={end} max={today} onChange={(e) => e.target.value && setEnd(e.target.value)} aria-label="To" className="rounded-lg px-3 py-1.5 ring-1 ring-slate-300" />
      </div>
      {error ? <ErrorNote>{error}</ErrorNote> : !data ? <Loading /> : data.areas.length === 0 ? <p className="text-sm text-slate-500">No sales in these dates.</p> : (
        <table className="w-full text-sm">
          <thead className="text-left text-xs text-slate-500"><tr><th className="py-1 font-medium">Where</th><th className="text-right font-medium">Sales (incl. tax)</th><th className="text-right font-medium">{data.label}</th></tr></thead>
          <tbody className="divide-y divide-slate-100">
            {data.areas.map((a) => <tr key={a.area}><td className="py-2">{REPORT_AREAS[a.area] ?? a.area}</td><td className="text-right">{money(a.sales_cents)}</td><td className="text-right">{money(a.tax_cents)}</td></tr>)}
            <tr className="font-semibold"><td className="py-2">Total collected</td><td /><td className="text-right">{money(data.total_tax_cents)}</td></tr>
          </tbody>
        </table>
      )}
    </Card>
  );
}
