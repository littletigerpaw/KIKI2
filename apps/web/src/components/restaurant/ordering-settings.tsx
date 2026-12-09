"use client";

import { useState, type FormEvent } from "react";
import { Button, Card, ErrorNote, Loading, inputClass } from "@/components/ui";
import { api } from "@/lib/api";
import { toCents, toDollars } from "@/lib/money";
import { useApi } from "@/lib/use-api";

export interface Ordering {
  ordering_paused: boolean;
  pickup_enabled: boolean;
  delivery_enabled: boolean;
  delivery_fee_cents: number;
  delivery_min_cents: number;
  delivery_area: string | null;
  prep_minutes: number;
  delivery_by: "own" | "courier";
  courier_provider: "test" | "doordash" | "uber" | null;
  courier_auto: boolean;
}

interface CourierOption {
  id: "test" | "doordash" | "uber";
  name: string;
  available: boolean;
  note: string;
}

export function OrderingSettingsCard({ businessId, manager }: { businessId: string; manager: boolean }) {
  const { data } = useApi<Ordering>(`/businesses/${businessId}/ordering-settings`);
  const { data: options } = useApi<CourierOption[]>(`/businesses/${businessId}/couriers`);
  if (!data || !options) return <Loading />;
  return <Form key={JSON.stringify(data)} businessId={businessId} manager={manager} initial={data} options={options} />;
}

function Form({ businessId, manager, initial, options }: { businessId: string; manager: boolean; initial: Ordering; options: CourierOption[] }) {
  const [deliveryBy, setDeliveryBy] = useState(initial.delivery_by);
  const [provider, setProvider] = useState(initial.courier_provider ?? options.find((o) => o.available)?.id ?? null);
  const [auto, setAuto] = useState(initial.courier_auto);
  const [pickup, setPickup] = useState(initial.pickup_enabled);
  const [delivery, setDelivery] = useState(initial.delivery_enabled);
  const [fee, setFee] = useState(toDollars(initial.delivery_fee_cents));
  const [min, setMin] = useState(toDollars(initial.delivery_min_cents));
  const [area, setArea] = useState(initial.delivery_area ?? "");
  const [prep, setPrep] = useState(String(initial.prep_minutes));
  const [error, setError] = useState<string>();
  const [saved, setSaved] = useState(false);

  async function save(e: FormEvent) {
    e.preventDefault();
    const feeCents = toCents(fee || "0");
    const minCents = toCents(min || "0");
    if (feeCents === null || minCents === null) return setError("Enter amounts like 4.99");
    setError(undefined);
    setSaved(false);
    try {
      await api(`/businesses/${businessId}/ordering-settings`, {
        method: "PUT",
        body: JSON.stringify({
          ordering_paused: initial.ordering_paused,
          pickup_enabled: pickup,
          delivery_enabled: delivery,
          delivery_fee_cents: feeCents,
          delivery_min_cents: minCents,
          delivery_area: area.trim() || null,
          prep_minutes: Number(prep),
          delivery_by: deliveryBy,
          courier_provider: deliveryBy === "courier" ? provider : initial.courier_provider,
          courier_auto: auto,
        }),
      });
      setSaved(true);
    } catch (err) {
      setError((err as Error).message);
    }
  }

  const label = "block text-sm font-medium text-slate-700";
  return (
    <Card title="Online ordering" description="Orders are taken during your opening hours (see the Hours & rules tab: last orders, ordering ahead, or kitchen hours of its own).">
      <form onSubmit={save}>
        <fieldset disabled={!manager} className="space-y-4">
          <div className="flex flex-wrap gap-6">
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={pickup} onChange={(e) => setPickup(e.target.checked)} /> Pickup</label>
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={delivery} onChange={(e) => setDelivery(e.target.checked)} /> Delivery</label>
          </div>
          <div className="grid gap-4 sm:grid-cols-4">
            <label className={label}>Prep time (min)<input type="number" min={0} max={480} value={prep} onChange={(e) => setPrep(e.target.value)} className={`mt-1 ${inputClass}`} /></label>
            {delivery && (
              <>
                <label className={label}>Delivery fee ($)<input inputMode="decimal" value={fee} onChange={(e) => setFee(e.target.value)} className={`mt-1 ${inputClass}`} /></label>
                <label className={label}>Minimum order ($)<input inputMode="decimal" value={min} onChange={(e) => setMin(e.target.value)} className={`mt-1 ${inputClass}`} /></label>
                <label className={label}>Delivery area<input maxLength={200} value={area} onChange={(e) => setArea(e.target.value)} placeholder="Within 3 miles" className={`mt-1 ${inputClass}`} /></label>
              </>
            )}
          </div>
          {delivery && (
            <div className="space-y-3 rounded-lg bg-slate-50 p-4 ring-1 ring-slate-200">
              <p className="text-sm font-medium text-slate-700">Who delivers?</p>
              <label className="flex items-center gap-2 text-sm"><input type="radio" checked={deliveryBy === "own"} onChange={() => setDeliveryBy("own")} /> Our own drivers</label>
              <label className="flex items-center gap-2 text-sm">
                <input type="radio" checked={deliveryBy === "courier"} onChange={() => setDeliveryBy("courier")} /> A courier service (DoorDash or Uber drivers)
              </label>
              {deliveryBy === "courier" && (
                <div className="ml-6 space-y-2">
                  {options.map((o) => (
                    <label key={o.id} className={`flex items-start gap-2 text-sm ${o.available ? "" : "opacity-60"}`}>
                      <input type="radio" disabled={!o.available} checked={provider === o.id} onChange={() => setProvider(o.id)} className="mt-1" />
                      <span>
                        <span className="font-medium text-slate-800">{o.name}</span>
                        <span className="block text-xs text-slate-500">{o.note}</span>
                      </span>
                    </label>
                  ))}
                  <label className="flex items-center gap-2 pt-1 text-sm">
                    <input type="checkbox" checked={auto} onChange={(e) => setAuto(e.target.checked)} /> Book a courier automatically when the kitchen starts an order
                  </label>
                  <p className="text-xs text-slate-500">
                    The courier service charges you a fee per delivery (shown on each order). Customers still pay your delivery fee above.
                  </p>
                </div>
              )}
            </div>
          )}
          <ErrorNote>{error}</ErrorNote>
          {saved && <p className="text-sm text-green-700">Saved.</p>}
          {manager && <Button type="submit">Save ordering settings</Button>}
        </fieldset>
      </form>
    </Card>
  );
}
