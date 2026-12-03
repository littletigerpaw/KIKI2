"use client";

import { useState, type FormEvent } from "react";
import { Button, Card, ErrorNote, Loading, inputClass } from "@/components/ui";
import { api } from "@/lib/api";
import { useApi } from "@/lib/use-api";

interface Tables {
  enabled: boolean;
  duration_minutes: number;
  guests_per_slot: number;
  max_party: number;
}

export function TablesCard({ businessId, manager }: { businessId: string; manager: boolean }) {
  const path = `/businesses/${businessId}/reservation-settings`;
  const { data } = useApi<Tables>(path);
  if (!data) return <Loading />;
  return <Form key={JSON.stringify(data)} path={path} manager={manager} initial={data} />;
}

function Form({ path, manager, initial }: { path: string; manager: boolean; initial: Tables }) {
  const [values, setValues] = useState(initial);
  const [error, setError] = useState<string>();
  const [saved, setSaved] = useState(false);

  async function save(e: FormEvent) {
    e.preventDefault();
    setError(undefined);
    setSaved(false);
    try {
      setValues(await api<Tables>(path, { method: "PUT", body: JSON.stringify(values) }));
      setSaved(true);
    } catch (err) {
      setError((err as Error).message);
    }
  }

  const label = "block text-sm font-medium text-slate-700";
  const num = (key: keyof Tables) => (e: React.ChangeEvent<HTMLInputElement>) => setValues({ ...values, [key]: Number(e.target.value) });
  return (
    <Card title="Table reservations" description="Guests reserve on your store's Reserve page, during your opening hours (Hours & rules).">
      <form onSubmit={save}>
        <fieldset disabled={!manager} className="space-y-4">
          <label className="flex items-center gap-2 text-sm text-slate-700">
            <input type="checkbox" checked={values.enabled} onChange={(e) => setValues({ ...values, enabled: e.target.checked })} /> Take reservations online
          </label>
          <div className="grid gap-4 sm:grid-cols-3">
            <label className={label}>How long a table is held (min)<input type="number" min={15} max={480} step={15} value={values.duration_minutes} onChange={num("duration_minutes")} className={`mt-1 ${inputClass}`} /></label>
            <label className={label}>
              Guests arriving per time
              <input type="number" min={2} max={500} value={values.guests_per_slot} onChange={num("guests_per_slot")} className={`mt-1 ${inputClass}`} />
              <span className="mt-1 block text-xs font-normal text-slate-500">Keeps the kitchen from getting everyone at once.</span>
            </label>
            <label className={label}>Biggest party online<input type="number" min={1} max={50} value={values.max_party} onChange={num("max_party")} className={`mt-1 ${inputClass}`} /></label>
          </div>
          <ErrorNote>{error}</ErrorNote>
          {saved && <p className="text-sm text-green-700">Saved.</p>}
          {manager && <Button type="submit">Save</Button>}
        </fieldset>
      </form>
    </Card>
  );
}
