"use client";

import { useState, type FormEvent } from "react";
import { ProductImage } from "@/components/shop/price";
import { Button, Card, ErrorNote, Loading, inputClass } from "@/components/ui";
import { api } from "@/lib/api";
import { money, toCents, toDollars } from "@/lib/money";
import type { PartnerProvider, PartnerTour } from "@/lib/types";
import { useApi } from "@/lib/use-api";
import { confirmAction } from "@/lib/dialog";

const PROVIDERS: { id: PartnerProvider; name: string; hint: string; placeholder: string }[] = [
  { id: "fareharbor", name: "FareHarbor", hint: "Paste the operator's FareHarbor booking link. Your affiliate name (Agency profile) is added so the booking is credited to you.", placeholder: "https://fareharbor.com/embeds/book/operator/items/12345/" },
  { id: "viator", name: "Viator", hint: "Paste the tour's viator.com link. Your Viator partner ID (Agency profile) is added so you earn commission.", placeholder: "https://www.viator.com/tours/…" },
  { id: "other", name: "Other operator or platform", hint: "Any booking link the operator or platform gave you (Peek, Rezdy, Bókun, GetYourGuide, their own site). It's used exactly as given.", placeholder: "https://…" },
];

export function PartnerTours({ businessId, manager }: { businessId: string; manager: boolean }) {
  const path = `/businesses/${businessId}/partner-tours`;
  const { data: list, error, reload } = useApi<PartnerTour[]>(path);
  const [editing, setEditing] = useState<PartnerTour | "new" | null>(null);

  if (error) return <ErrorNote>{error}</ErrorNote>;
  if (!list) return <Loading />;
  return (
    <Card
      title="Affiliate links"
      description="Optional: send customers to a partner's own booking page with your affiliate ID. To keep the booking on your site instead, add the tour under Tours and choose 'A partner operator runs it'."
      action={manager && !editing && <Button onClick={() => setEditing("new")}>Add affiliate link</Button>}
    >
      {editing && <PartnerForm path={path} tour={editing === "new" ? undefined : editing} onDone={() => { setEditing(null); reload(); }} />}
      {list.length === 0 && !editing ? (
        <p className="rounded-lg bg-slate-50 px-4 py-10 text-center text-sm text-slate-500">No affiliate links. Most agencies sell partner tours on their own site instead (Tours → Add tour).</p>
      ) : (
        <ul className="divide-y divide-slate-100">
          {list.map((t) => (
            <li key={t.id} className="flex flex-wrap items-center gap-4 py-3">
              <ProductImage src={t.image_url} name={t.name} className="h-14 w-20 shrink-0 rounded-lg text-base" />
              <div className="min-w-0 flex-1">
                <p className="font-medium text-slate-900">
                  {t.name}
                  {!t.active && <span className="ml-2 rounded-full bg-slate-100 px-2 py-0.5 text-xs text-slate-500">Hidden</span>}
                </p>
                <p className="text-sm text-slate-500">
                  {t.operator_name} · {PROVIDERS.find((p) => p.id === t.provider)?.name}
                  {t.commission_percent != null && ` · ${Number(t.commission_percent)}% commission`}
                </p>
                <p className="text-xs text-slate-400">
                  {t.clicks} {t.clicks === 1 ? "click" : "clicks"} · {t.bookings} logged {t.bookings === 1 ? "booking" : "bookings"} · {money(t.commission_cents)} earned
                </p>
              </div>
              <a href={t.tracked_url} target="_blank" rel="noreferrer" className="text-sm text-slate-500 hover:text-slate-800">Test link ↗</a>
              {manager && <button onClick={() => setEditing(t)} className="text-sm font-medium text-indigo-600">Edit</button>}
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

function PartnerForm({ path, tour, onDone }: { path: string; tour?: PartnerTour; onDone: () => void }) {
  const [v, setV] = useState({
    provider: tour?.provider ?? ("fareharbor" as PartnerProvider),
    operator_name: tour?.operator_name ?? "",
    name: tour?.name ?? "",
    summary: tour?.summary ?? "",
    location: tour?.location ?? "",
    image_url: tour?.image_url ?? "",
    price: tour?.price_from_cents != null ? toDollars(tour.price_from_cents) : "",
    hours: tour?.duration_minutes ? String(tour.duration_minutes / 60) : "",
    booking_url: tour?.booking_url ?? "",
    commission: tour?.commission_percent != null ? String(Number(tour.commission_percent)) : "",
    active: tour?.active ?? true,
  });
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);
  const set = (key: keyof typeof v) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) =>
    setV({ ...v, [key]: e.target.type === "checkbox" ? (e.target as HTMLInputElement).checked : e.target.value });
  const provider = PROVIDERS.find((p) => p.id === v.provider)!;

  async function save(e: FormEvent) {
    e.preventDefault();
    const cents = v.price.trim() ? toCents(v.price) : null;
    if (v.price.trim() && cents === null) return setError("Enter a price like 129");
    setBusy(true);
    setError(undefined);
    const body = {
      provider: v.provider, operator_name: v.operator_name, name: v.name, summary: v.summary,
      location: v.location || null, image_url: v.image_url.trim() || null, price_from_cents: cents,
      duration_minutes: v.hours ? Math.round(Number(v.hours) * 60) : null, booking_url: v.booking_url.trim(),
      commission_percent: v.commission ? Number(v.commission) : null, active: v.active, position: tour?.position ?? 0,
    };
    try {
      await api(tour ? `${path}/${tour.id}` : path, { method: tour ? "PUT" : "POST", body: JSON.stringify(body) });
      onDone();
    } catch (err) {
      setError((err as Error).message);
      setBusy(false);
    }
  }

  async function remove() {
    if (!tour || !(await confirmAction(`Remove ${tour.name}? Logged commissions are kept.`))) return;
    await api(`${path}/${tour.id}`, { method: "DELETE" });
    onDone();
  }

  const label = "block text-sm font-medium text-slate-700";
  const input = `mt-1 ${inputClass}`;
  return (
    <form onSubmit={save} className="mb-5 space-y-4 rounded-lg bg-slate-50 p-4 ring-1 ring-slate-200">
      <div className="flex flex-wrap gap-2">
        {PROVIDERS.map((p) => (
          <label key={p.id} className={`cursor-pointer rounded-lg px-3 py-1.5 text-sm ring-1 ${v.provider === p.id ? "bg-slate-900 text-white ring-slate-900" : "bg-white ring-slate-300"}`}>
            <input type="radio" className="sr-only" checked={v.provider === p.id} onChange={() => setV({ ...v, provider: p.id })} />
            {p.name}
          </label>
        ))}
      </div>
      <p className="text-xs text-slate-500">{provider.hint}</p>
      <label className={label}>Booking link<input required type="url" value={v.booking_url} onChange={set("booking_url")} placeholder={provider.placeholder} className={input} /></label>
      <div className="grid gap-4 sm:grid-cols-2">
        <label className={label}>Tour name<input required maxLength={160} value={v.name} onChange={set("name")} className={input} /></label>
        <label className={label}>Operator<input required maxLength={120} value={v.operator_name} onChange={set("operator_name")} placeholder="Hawaii Snorkel Co" className={input} /></label>
      </div>
      <label className={label}>Summary<input maxLength={300} value={v.summary} onChange={set("summary")} className={input} /></label>
      <div className="grid gap-4 sm:grid-cols-4">
        <label className={label}>Location<input maxLength={120} value={v.location} onChange={set("location")} placeholder="Maui" className={input} /></label>
        <label className={label}>From price ($)<input inputMode="decimal" value={v.price} onChange={set("price")} className={input} /></label>
        <label className={label}>Length (hours)<input type="number" min={0.25} step={0.25} value={v.hours} onChange={set("hours")} className={input} /></label>
        <label className={label}>Your commission %<input type="number" min={0} max={100} step={0.5} value={v.commission} onChange={set("commission")} className={input} /></label>
      </div>
      <label className={label}>Photo link<input type="url" value={v.image_url} onChange={set("image_url")} placeholder="https://… (use a photo the operator lets you share)" className={input} /></label>
      <label className="flex items-center gap-2 text-sm text-slate-700"><input type="checkbox" checked={v.active} onChange={set("active")} /> Show on the site</label>
      <ErrorNote>{error}</ErrorNote>
      <div className="flex gap-3">
        <Button type="submit" disabled={busy}>{busy ? "Saving…" : "Save"}</Button>
        <Button type="button" variant="secondary" onClick={onDone}>Cancel</Button>
        {tour && <button type="button" onClick={remove} className="ml-auto text-sm text-slate-400 hover:text-red-600">Remove</button>}
      </div>
    </form>
  );
}
