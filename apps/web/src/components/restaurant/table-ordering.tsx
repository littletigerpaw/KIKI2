"use client";

import Link from "next/link";
import { useState, type FormEvent } from "react";
import { Button, Card, ErrorNote, Loading, inputClass } from "@/components/ui";
import { api } from "@/lib/api";
import { useApi } from "@/lib/use-api";

interface Tables { on: boolean; tables: string[] }

/** Menu › Order at the table: guests scan their table's QR code to order and pay from their phone. */
export function TableOrderingCard({ businessId, manager }: { businessId: string; manager: boolean }) {
  const { data, error } = useApi<Tables>(`/businesses/${businessId}/table-ordering`);
  if (error) return <ErrorNote>{error}</ErrorNote>;
  if (!data) return <Card title="Order at the table"><Loading /></Card>;
  return <Form businessId={businessId} initial={data} manager={manager} />;
}

function Form({ businessId, initial, manager }: { businessId: string; initial: Tables; manager: boolean }) {
  const [on, setOn] = useState(initial.on);
  const [text, setText] = useState(initial.tables.join("\n"));
  const [count, setCount] = useState("10");
  const [saved, setSaved] = useState(initial);
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);
  const tables = text.split("\n").map((t) => t.trim()).filter(Boolean);

  async function save(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(undefined);
    try {
      const out = await api<Tables>(`/businesses/${businessId}/table-ordering`, { method: "PUT", body: JSON.stringify({ on, tables }) });
      setSaved(out);
      setText(out.tables.join("\n"));
    } catch (err) {
      setError((err as Error).message);
    }
    setBusy(false);
  }

  return (
    <Card title="Order at the table" description="Put a QR code on each table: guests scan it to order and pay from their phone, and the kitchen sees which table it's for."
      action={saved.on && saved.tables.length > 0 && <Link href={`/dashboard/${businessId}/menu/qr`} className="text-sm font-semibold text-indigo-600 hover:underline">Print QR codes →</Link>}>
      <form onSubmit={save}>
        <fieldset disabled={!manager} className="space-y-4 text-sm text-slate-700">
          <label className="flex items-center gap-2 font-medium"><input type="checkbox" checked={on} onChange={(e) => setOn(e.target.checked)} /> Let guests order from their table</label>
          <div className="grid gap-4 sm:grid-cols-[1fr_auto]">
            <label className="block font-medium">
              Your tables (one per line)
              <textarea rows={6} value={text} onChange={(e) => setText(e.target.value)} placeholder={"1\n2\n3\nPatio 1\nBar"} className={`mt-1 font-mono ${inputClass}`} />
            </label>
            <div className="space-y-2">
              <p className="font-medium">Quick add</p>
              <div className="flex items-center gap-2">
                Tables 1 to
                <input type="number" min={1} max={200} value={count} onChange={(e) => setCount(e.target.value)} className={`w-20 ${inputClass}`} />
              </div>
              <Button type="button" variant="secondary" onClick={() => setText(Array.from({ length: Math.min(Number(count) || 0, 200) }, (_, i) => String(i + 1)).join("\n"))}>
                Fill in
              </Button>
            </div>
          </div>
          <ErrorNote>{error}</ErrorNote>
          {manager && <Button type="submit" disabled={busy}>{busy ? "Saving…" : `Save${tables.length ? ` (${tables.length} tables)` : ""}`}</Button>}
        </fieldset>
      </form>
    </Card>
  );
}
