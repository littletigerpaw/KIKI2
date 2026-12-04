"use client";

import { useState, type FormEvent } from "react";
import { Button, Card, ErrorNote, Loading, inputClass } from "@/components/ui";
import { api } from "@/lib/api";
import type { TravelProfile } from "@/lib/types";
import { useApi } from "@/lib/use-api";

export function AgencyProfile({ businessId, manager }: { businessId: string; manager: boolean }) {
  const { data } = useApi<TravelProfile>(`/businesses/${businessId}/travel-profile`);
  if (!data) return <Loading />;
  return <Form key={JSON.stringify(data)} businessId={businessId} manager={manager} initial={data} />;
}

function Form({ businessId, manager, initial }: { businessId: string; manager: boolean; initial: TravelProfile }) {
  const [v, setV] = useState({ ...initial, seller_of_travel: initial.seller_of_travel.length ? initial.seller_of_travel : [] });
  const [error, setError] = useState<string>();
  const [saved, setSaved] = useState(false);
  const text = (key: keyof TravelProfile) => ({
    value: (v[key] as string | null) ?? "",
    onChange: (e: React.ChangeEvent<HTMLInputElement>) => setV({ ...v, [key]: e.target.value || null }),
  });

  async function save(e: FormEvent) {
    e.preventDefault();
    setError(undefined);
    setSaved(false);
    try {
      setV(await api<TravelProfile>(`/businesses/${businessId}/travel-profile`, { method: "PUT", body: JSON.stringify({ ...v, seller_of_travel: v.seller_of_travel.filter((s) => s.state && s.number) }) }));
      setSaved(true);
    } catch (err) {
      setError((err as Error).message);
    }
  }

  const label = "block text-sm font-medium text-slate-700";
  const input = `mt-1 ${inputClass}`;
  return (
    <form onSubmit={save}>
      <fieldset disabled={!manager} className="space-y-6">
        <Card title="Accreditation" description="Shown in your site's footer, so customers and suppliers can see you're a registered travel agency.">
          <div className="grid gap-4 sm:grid-cols-3">
            <label className={label}>IATA number<input {...text("iata_number")} placeholder="12345678" className={input} /></label>
            <label className={label}>IATAN number<input {...text("iatan_number")} className={input} /></label>
            <label className={label}>CLIA number<input {...text("clia_number")} className={input} /></label>
          </div>
          <div className="mt-5">
            <p className={label}>Seller of Travel registrations</p>
            <p className="text-xs text-slate-500">Some states (e.g. California, Florida, Hawaii, Washington) require agencies to register and show the number.</p>
            {v.seller_of_travel.map((s, i) => (
              <div key={i} className="mt-2 flex items-center gap-2">
                <input value={s.state} maxLength={2} onChange={(e) => setV({ ...v, seller_of_travel: v.seller_of_travel.map((x, j) => (j === i ? { ...x, state: e.target.value.toUpperCase() } : x)) })} placeholder="CA" aria-label="State" className="w-16 rounded-md border-0 px-2 py-1.5 text-sm uppercase ring-1 ring-slate-300" />
                <input value={s.number} onChange={(e) => setV({ ...v, seller_of_travel: v.seller_of_travel.map((x, j) => (j === i ? { ...x, number: e.target.value } : x)) })} placeholder="Registration number" aria-label="Registration number" className="w-60 rounded-md border-0 px-2 py-1.5 text-sm ring-1 ring-slate-300" />
                <button type="button" onClick={() => setV({ ...v, seller_of_travel: v.seller_of_travel.filter((_, j) => j !== i) })} className="text-slate-400 hover:text-red-600" aria-label="Remove">✕</button>
              </div>
            ))}
            <button type="button" onClick={() => setV({ ...v, seller_of_travel: [...v.seller_of_travel, { state: "", number: "" }] })} className="mt-2 text-sm font-semibold text-indigo-600">+ Add state</button>
          </div>
          <label className="mt-5 flex items-center gap-2 text-sm text-slate-700"><input type="checkbox" checked={v.show_on_site} onChange={(e) => setV({ ...v, show_on_site: e.target.checked })} /> Show these numbers on my site</label>
        </Card>
        <Card title="Affiliate accounts" description="Added to your partner tours' booking links so bookings are credited to you.">
          <div className="grid gap-4 sm:grid-cols-3">
            <label className={label}>FareHarbor affiliate name<input {...text("fareharbor_asn")} placeholder="youragency" className={input} /><span className="mt-1 block text-xs font-normal text-slate-500">Your affiliate short name, from your FareHarbor affiliate dashboard.</span></label>
            <label className={label}>Viator partner ID<input {...text("viator_pid")} placeholder="P00012345" className={input} /><span className="mt-1 block text-xs font-normal text-slate-500">From the Viator Partner Program.</span></label>
            <label className={label}>Viator campaign ID (optional)<input {...text("viator_mcid")} className={input} /></label>
          </div>
          <p className="mt-4 rounded-lg bg-slate-50 px-3 py-2 text-xs text-slate-600">
            Booking inside KIKI with live availability (FareHarbor and Viator APIs) comes once their programs approve KIKI. Until then customers book on the partner&apos;s site with your tracked link.
          </p>
        </Card>
        <ErrorNote>{error}</ErrorNote>
        {saved && <p className="text-sm text-green-700">Saved.</p>}
        {manager && <Button type="submit">Save agency profile</Button>}
      </fieldset>
    </form>
  );
}
