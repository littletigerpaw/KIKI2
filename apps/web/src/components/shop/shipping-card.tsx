"use client";

import { useState, type FormEvent } from "react";
import { Button, Card, ErrorNote, Loading, inputClass } from "@/components/ui";
import { api } from "@/lib/api";
import { toCents, toDollars } from "@/lib/money";
import { useApi } from "@/lib/use-api";

interface Shipping { ship: boolean; flat_cents: number; free_over_cents: number | null; pickup: boolean; pickup_note: string }

/** How online orders reach customers: a flat shipping rate (free over an amount) and/or free pickup. */
export function ShippingCard({ businessId, manager }: { businessId: string; manager: boolean }) {
  const { data, error } = useApi<Shipping>(`/businesses/${businessId}/shipping`);
  if (error) return <ErrorNote>{error}</ErrorNote>;
  if (!data) return <Card title="Shipping & pickup"><Loading /></Card>;
  return <Form businessId={businessId} initial={data} manager={manager} />;
}

function Form({ businessId, initial, manager }: { businessId: string; initial: Shipping; manager: boolean }) {
  const [ship, setShip] = useState(initial.ship);
  const [flat, setFlat] = useState(initial.flat_cents ? toDollars(initial.flat_cents) : "");
  const [freeOver, setFreeOver] = useState(initial.free_over_cents != null ? toDollars(initial.free_over_cents) : "");
  const [pickup, setPickup] = useState(initial.pickup);
  const [note, setNote] = useState(initial.pickup_note);
  const [error, setError] = useState<string>();
  const [done, setDone] = useState(false);
  const [busy, setBusy] = useState(false);

  async function save(e: FormEvent) {
    e.preventDefault();
    const flatCents = flat.trim() ? toCents(flat) : 0;
    const overCents = freeOver.trim() ? toCents(freeOver) : null;
    if (flatCents === null || (freeOver.trim() && overCents === null)) return setError("Enter amounts like 6.95 or 75");
    setBusy(true);
    setError(undefined);
    setDone(false);
    try {
      await api(`/businesses/${businessId}/shipping`, { method: "PUT", body: JSON.stringify({ ship, flat_cents: flatCents, free_over_cents: overCents, pickup, pickup_note: note }) });
      setDone(true);
    } catch (err) {
      setError((err as Error).message);
    }
    setBusy(false);
  }

  const money$ = (value: string, set: (v: string) => void, label: string, placeholder: string) => (
    <span className="relative w-28">
      <span className="pointer-events-none absolute inset-y-0 left-3 flex items-center text-sm text-slate-400">$</span>
      <input inputMode="decimal" aria-label={label} value={value} onChange={(e) => set(e.target.value)} placeholder={placeholder} className={`pl-6 ${inputClass}`} />
    </span>
  );

  return (
    <Card title="Shipping & pickup" description="How online orders reach your customers. They choose at checkout.">
      <form onSubmit={save}>
        <fieldset disabled={!manager} className="space-y-4 text-sm text-slate-700">
          <label className="flex items-center gap-2 font-medium"><input type="checkbox" checked={ship} onChange={(e) => setShip(e.target.checked)} /> Ship orders</label>
          {ship && (
            <div className="ml-6 flex flex-wrap items-center gap-2">
              Shipping costs {money$(flat, setFlat, "Shipping cost", "0.00")} per order, free over {money$(freeOver, setFreeOver, "Free shipping over", "no limit")}
              <span className="w-full text-xs text-slate-500">Leave the cost empty for free shipping on everything; leave “free over” empty to always charge it.</span>
            </div>
          )}
          <label className="flex items-center gap-2 font-medium"><input type="checkbox" checked={pickup} onChange={(e) => setPickup(e.target.checked)} /> Free pickup in store</label>
          {pickup && (
            <input maxLength={200} value={note} onChange={(e) => setNote(e.target.value)} placeholder="What to know, e.g. Ready in 2 hours. Bring your order number."
              className={`ml-6 max-w-lg ${inputClass}`} />
          )}
          <ErrorNote>{error}</ErrorNote>
          {manager && (
            <div className="flex items-center gap-3">
              <Button type="submit" disabled={busy}>{busy ? "Saving…" : "Save"}</Button>
              {done && <span className="text-green-700">Saved. Checkout shows it right away.</span>}
            </div>
          )}
        </fieldset>
      </form>
    </Card>
  );
}
