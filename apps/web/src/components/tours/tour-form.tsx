"use client";

import { useRef, useState, type FormEvent } from "react";
import { ProductImage } from "@/components/shop/price";
import { Button, Card, ErrorNote, inputClass } from "@/components/ui";
import { api, uploadPhoto } from "@/lib/api";
import { toCents, toDollars } from "@/lib/money";
import type { Tour } from "@/lib/types";
import { useApi } from "@/lib/use-api";
import { confirmAction } from "@/lib/dialog";

const lines = (s: string) => s.split("\n").map((x) => x.trim()).filter(Boolean);

export function TourForm({ businessId, tour, onDone }: { businessId: string; tour?: Tour; onDone: () => void }) {
  const t = tour;
  const days = t && t.duration_minutes % 1440 === 0 && t.duration_minutes >= 1440;
  const [v, setV] = useState({
    name: t?.name ?? "",
    summary: t?.summary ?? "",
    description: t?.description ?? "",
    length: t ? String(days ? t.duration_minutes / 1440 : t.duration_minutes / 60) : "2",
    unit: days ? "days" : "hours",
    meeting_point: t?.meeting_point ?? "",
    includes: t?.includes.join("\n") ?? "",
    excludes: t?.excludes.join("\n") ?? "",
    bring: t?.bring.join("\n") ?? "",
    languages: t?.languages.join(", ") ?? "English",
    difficulty: t?.difficulty ?? "",
    min_age: t?.min_age?.toString() ?? "",
    max_per_order: String(t?.max_per_order ?? 10),
    cancel_hours: String(t?.cancel_hours ?? 24),
    active: t?.active ?? true,
    partner: !!t?.operator_name,
    operator_name: t?.operator_name ?? "",
    supplier: t?.supplier ?? "direct",
    supplier_ref: t?.supplier_ref ?? "",
    commission: t?.commission_percent != null ? String(Number(t.commission_percent)) : "",
    booking_mode: t?.booking_mode ?? "live",
    fallback_to_request: t?.fallback_to_request ?? false,
    confirm_hours: String(t?.confirm_hours ?? 24),
  });
  const [stops, setStops] = useState(t?.itinerary ?? []);
  const [types, setTypes] = useState(
    (t?.ticket_types ?? [{ name: "Adult", price_cents: 0, capacity: null }]).map((x) => ({ name: x.name, price: x.price_cents ? toDollars(x.price_cents) : "", capacity: x.capacity?.toString() ?? "" })),
  );
  const [images, setImages] = useState<string[]>(t?.images ?? []);
  const { data: connections } = useApi<{ id: string; name: string; connected: boolean; note: string }[]>(`/businesses/${businessId}/supplier-connections`);
  const connected = connections?.find((c) => c.id === v.supplier)?.connected ?? false;
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);
  const file = useRef<HTMLInputElement>(null);
  const set = (key: keyof typeof v) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) =>
    setV({ ...v, [key]: e.target.type === "checkbox" ? (e.target as HTMLInputElement).checked : e.target.value });

  async function save(e: FormEvent) {
    e.preventDefault();
    const ticket_types = [];
    for (const x of types.filter((x) => x.name.trim())) {
      const cents = x.price.trim() ? toCents(x.price) : 0;
      if (cents === null) return setError(`Check the price for ${x.name}`);
      ticket_types.push({ name: x.name.trim(), price_cents: cents, capacity: x.capacity.trim() ? Number(x.capacity) : null });
    }
    setBusy(true);
    setError(undefined);
    const minutes = Math.round(Number(v.length) * (v.unit === "days" ? 1440 : 60));
    const body = {
      name: v.name, summary: v.summary, description: v.description, duration_minutes: minutes,
      itinerary: stops.filter((s) => s.title.trim()),
      meeting_point: v.meeting_point.trim() || null,
      includes: lines(v.includes), excludes: lines(v.excludes), bring: lines(v.bring),
      languages: v.languages.split(",").map((x) => x.trim()).filter(Boolean),
      difficulty: v.difficulty || null, min_age: v.min_age ? Number(v.min_age) : null,
      images, ticket_types, max_per_order: Number(v.max_per_order), cancel_hours: Number(v.cancel_hours), active: v.active,
      operator_name: v.partner ? v.operator_name : null,
      supplier: v.partner ? v.supplier : null,
      supplier_ref: v.partner ? v.supplier_ref.trim() || null : null,
      commission_percent: v.partner && v.commission ? Number(v.commission) : null,
      booking_mode: v.partner ? (v.booking_mode === "live" && !connected ? "instant" : v.booking_mode) : "instant",
      fallback_to_request: v.partner && v.booking_mode === "live" ? v.fallback_to_request : false,
      confirm_hours: Number(v.confirm_hours) || 24,
    };
    try {
      await api(`/businesses/${businessId}/tours${t ? `/${t.id}` : ""}`, { method: t ? "PUT" : "POST", body: JSON.stringify(body) });
      onDone();
    } catch (err) {
      setError((err as Error).message);
      setBusy(false);
    }
  }

  async function remove() {
    if (!t || !(await confirmAction(`Delete ${t.name}?`))) return;
    try {
      await api(`/businesses/${businessId}/tours/${t.id}`, { method: "DELETE" });
      onDone();
    } catch (err) {
      setError((err as Error).message);
    }
  }

  const label = "block text-sm font-medium text-slate-700";
  const input = `mt-1 ${inputClass}`;
  return (
    <form onSubmit={save} className="space-y-6">
      <button type="button" onClick={onDone} className="text-sm text-slate-500 hover:text-slate-800">← All tours</button>
      <div className="grid gap-6 lg:grid-cols-[1fr_320px]">
        <div className="space-y-6">
          <Card title={t ? "Edit tour" : "New tour"}>
            <div className="space-y-4">
              <label className={label}>Name<input required maxLength={160} value={v.name} onChange={set("name")} placeholder="Sunset kayak tour" className={input} /></label>
              <label className={label}>One-line summary<input maxLength={300} value={v.summary} onChange={set("summary")} placeholder="Paddle the lake at golden hour and watch the bats fly" className={input} /></label>
              <label className={label}>Description<textarea rows={4} maxLength={8000} value={v.description} onChange={set("description")} className={input} /></label>
              <div className="grid gap-4 sm:grid-cols-4">
                <label className={label}>Length<input type="number" required min={0.25} step={0.25} value={v.length} onChange={set("length")} className={input} /></label>
                <label className={label}>&nbsp;<select value={v.unit} onChange={set("unit")} className={input}><option value="hours">hours</option><option value="days">days</option></select></label>
                <label className={label}>Difficulty<select value={v.difficulty} onChange={set("difficulty")} className={input}><option value="">Not shown</option><option value="easy">Easy</option><option value="moderate">Moderate</option><option value="challenging">Challenging</option></select></label>
                <label className={label}>Minimum age<input type="number" min={0} max={99} value={v.min_age} onChange={set("min_age")} className={input} /></label>
              </div>
              <div className="grid gap-4 sm:grid-cols-2">
                <label className={label}>Meeting point<input maxLength={300} value={v.meeting_point} onChange={set("meeting_point")} placeholder="Rowing dock, 2418 Stratford Dr, Austin" className={input} /></label>
                <label className={label}>Languages (comma separated)<input value={v.languages} onChange={set("languages")} className={input} /></label>
              </div>
            </div>
          </Card>
          <Card title="Who runs this tour?" description="Partner tours are sold and booked on your site, under your name. You book the seats with the operator.">
            <div className="flex flex-wrap gap-4 text-sm">
              <label className="flex items-center gap-2"><input type="radio" checked={!v.partner} onChange={() => setV({ ...v, partner: false })} /> We run it</label>
              <label className="flex items-center gap-2"><input type="radio" checked={v.partner} onChange={() => setV({ ...v, partner: true })} /> A partner operator runs it</label>
            </div>
            {v.partner && (
              <div className="mt-4 space-y-4">
                <div className="grid gap-4 sm:grid-cols-3">
                  <label className={label}>Operator<input required maxLength={120} value={v.operator_name} onChange={set("operator_name")} placeholder="Go Tours Hawaii" className={input} /></label>
                  <label className={label}>You book it through
                    <select value={v.supplier} onChange={set("supplier")} className={input}>
                      <option value="direct">The operator directly</option>
                      <option value="fareharbor">FareHarbor</option>
                      <option value="viator">Viator</option>
                      <option value="bokun">Bókun</option>
                      <option value="rezdy">Rezdy</option>
                      <option value="peek">Peek</option>
                      {connections?.some((c) => c.id === "test") && <option value="test">Test operator (try live booking)</option>}
                    </select>
                  </label>
                  <label className={label}>Your commission %<input type="number" min={0} max={100} step={0.5} value={v.commission} onChange={set("commission")} className={input} /></label>
                </div>
                <label className={label}>
                  {v.booking_mode === "live" ? "The tour's product ID in their system" : "How your team books it (private)"}
                  <input required={v.booking_mode === "live"} maxLength={500} value={v.supplier_ref} onChange={set("supplier_ref")} placeholder={v.booking_mode === "live" ? "e.g. 123456" : "Their product link, item ID, or 'Call Leilani 808-555-0199, agent code …'"} className={input} />
                </label>
                <div className="space-y-2">
                  <p className={label}>How customers book it</p>
                  <label className={`flex items-start gap-2 text-sm ${connected ? "" : "opacity-50"}`}>
                    <input type="radio" className="mt-1" disabled={!connected} checked={v.booking_mode === "live" && connected} onChange={() => setV({ ...v, booking_mode: "live" })} />
                    <span>
                      <strong>Live (recommended).</strong> Real times and seats from the operator&apos;s system; booked there instantly, confirmed on the spot.
                      {!connected && <span className="block text-xs text-slate-500">Needs a connected platform (Tours → Connections).</span>}
                    </span>
                  </label>
                  {v.booking_mode === "live" && connected && (
                    <label className="ml-6 flex items-start gap-2 text-xs text-slate-600">
                      <input type="checkbox" className="mt-0.5" checked={v.fallback_to_request} onChange={set("fallback_to_request")} />
                      If the operator&apos;s system is down, take requests your team confirms (otherwise customers are asked to try again in a few minutes)
                    </label>
                  )}
                  <label className="flex items-start gap-2 text-sm"><input type="radio" className="mt-1" checked={v.booking_mode === "instant" || (v.booking_mode === "live" && !connected)} onChange={() => setV({ ...v, booking_mode: "instant" })} /><span><strong>Instant, from seats set aside for you.</strong> The operator gave you a block of seats; add them as departures. Confirmed on the spot.</span></label>
                  <label className="flex items-start gap-2 text-sm text-slate-600"><input type="radio" className="mt-1" checked={v.booking_mode === "request"} onChange={() => setV({ ...v, booking_mode: "request" })} /><span><strong>Manual request.</strong> Only for operators with no booking system: customers request, and your team confirms within the hours below. Customers wait for an email.</span></label>
                  {v.booking_mode === "request" && (
                    <label className="ml-6 flex items-center gap-2 text-sm text-slate-700">Confirm within<input type="number" min={1} max={336} value={v.confirm_hours} onChange={set("confirm_hours")} className="w-20 rounded-md border-0 px-2 py-1 ring-1 ring-slate-300" />hours</label>
                  )}
                  {v.booking_mode !== "live" && <p className="text-xs text-slate-400">Live works with platforms connected under Tours → Connections.</p>}
                </div>
              </div>
            )}
          </Card>
          <Card title="Tickets" description="Each type has its own price. Add an optional limit, e.g. only 4 child seats.">
            <div className="space-y-2">
              {types.map((x, i) => (
                <div key={i} className="flex flex-wrap items-center gap-2">
                  <input required value={x.name} onChange={(e) => setTypes(types.map((y, j) => (j === i ? { ...y, name: e.target.value } : y)))} placeholder="Adult" aria-label="Ticket name" className="w-36 rounded-md border-0 px-2 py-1.5 text-sm ring-1 ring-slate-300" />
                  <span className="text-sm text-slate-400">$</span>
                  <input inputMode="decimal" value={x.price} onChange={(e) => setTypes(types.map((y, j) => (j === i ? { ...y, price: e.target.value } : y)))} placeholder="0" aria-label="Price" className="w-24 rounded-md border-0 px-2 py-1.5 text-sm ring-1 ring-slate-300" />
                  <input type="number" min={1} value={x.capacity} onChange={(e) => setTypes(types.map((y, j) => (j === i ? { ...y, capacity: e.target.value } : y)))} placeholder="No limit" aria-label="Limit per departure" className="w-28 rounded-md border-0 px-2 py-1.5 text-sm ring-1 ring-slate-300" />
                  {types.length > 1 && <button type="button" onClick={() => setTypes(types.filter((_, j) => j !== i))} className="text-slate-400 hover:text-red-600" aria-label="Remove ticket type">✕</button>}
                </div>
              ))}
              <button type="button" onClick={() => setTypes([...types, { name: "", price: "", capacity: "" }])} className="text-sm font-semibold text-indigo-600">+ Add ticket type</button>
            </div>
            <div className="mt-4 grid gap-4 sm:grid-cols-2">
              <label className={label}>Most tickets per booking<input type="number" min={1} value={v.max_per_order} onChange={set("max_per_order")} className={input} /></label>
              <label className={label}>Customers can cancel up to (hours before)<input type="number" min={0} value={v.cancel_hours} onChange={set("cancel_hours")} className={input} /></label>
            </div>
          </Card>
          <Card title="Itinerary" description="The stops or days, in order.">
            <div className="space-y-3">
              {stops.map((s, i) => (
                <div key={i} className="space-y-1 rounded-lg bg-slate-50 p-3">
                  <div className="flex gap-2">
                    <span className="pt-1.5 text-sm font-semibold text-slate-400">{i + 1}</span>
                    <input value={s.title} onChange={(e) => setStops(stops.map((x, j) => (j === i ? { ...x, title: e.target.value } : x)))} placeholder={v.unit === "days" ? `Day ${i + 1}: …` : "Stop"} aria-label="Stop title" className="flex-1 rounded-md border-0 px-2 py-1.5 text-sm ring-1 ring-slate-300" />
                    <button type="button" onClick={() => setStops(stops.filter((_, j) => j !== i))} className="text-slate-400 hover:text-red-600" aria-label="Remove stop">✕</button>
                  </div>
                  <textarea rows={2} value={s.details} onChange={(e) => setStops(stops.map((x, j) => (j === i ? { ...x, details: e.target.value } : x)))} placeholder="Details (optional)" aria-label="Stop details" className="w-full rounded-md border-0 px-2 py-1.5 text-sm ring-1 ring-slate-300" />
                </div>
              ))}
              <button type="button" onClick={() => setStops([...stops, { title: "", details: "" }])} className="text-sm font-semibold text-indigo-600">+ Add {v.unit === "days" ? "day" : "stop"}</button>
            </div>
          </Card>
          <Card title="What to know">
            <div className="grid gap-4 sm:grid-cols-3">
              <label className={label}>Included (one per line)<textarea rows={4} value={v.includes} onChange={set("includes")} className={input} /></label>
              <label className={label}>Not included<textarea rows={4} value={v.excludes} onChange={set("excludes")} className={input} /></label>
              <label className={label}>What to bring<textarea rows={4} value={v.bring} onChange={set("bring")} className={input} /></label>
            </div>
          </Card>
        </div>
        <div className="space-y-6">
          <Card title="Photos" description="The first is the cover.">
            {images.length > 0 && (
              <ul className="mb-3 grid grid-cols-3 gap-2">
                {images.map((src, i) => (
                  <li key={src + i} className={`group relative ${i === 0 ? "col-span-3" : ""}`}>
                    <ProductImage src={src} name={v.name || "?"} className="aspect-[4/3] w-full rounded-lg" />
                    <button type="button" onClick={() => setImages(images.filter((_, j) => j !== i))} className="absolute right-1 bottom-1 hidden rounded bg-white/90 px-1.5 text-xs text-red-600 shadow group-hover:block">Remove</button>
                  </li>
                ))}
              </ul>
            )}
            <button type="button" onClick={() => file.current?.click()} className="w-full rounded-lg border-2 border-dashed border-slate-300 py-4 text-sm font-semibold text-indigo-600">Upload photos</button>
            <input ref={file} type="file" multiple accept="image/jpeg,image/png,image/webp" hidden onChange={async (e) => {
              const files = [...(e.target.files ?? [])];
              e.target.value = "";
              for (const f of files) {
                try {
                  const url = await uploadPhoto(businessId, f);
                  setImages((cur) => [...cur, url]);
                } catch (err) {
                  setError((err as Error).message);
                }
              }
            }} />
          </Card>
          <Card title="Visibility">
            <label className="flex items-center gap-2 text-sm text-slate-700"><input type="checkbox" checked={v.active} onChange={set("active")} /> Show on the site and take bookings</label>
          </Card>
        </div>
      </div>
      <ErrorNote>{error}</ErrorNote>
      <div className="flex gap-3">
        <Button type="submit" disabled={busy}>{busy ? "Saving…" : "Save tour"}</Button>
        <Button type="button" variant="secondary" onClick={onDone}>Cancel</Button>
        {t && <button type="button" onClick={remove} className="ml-auto text-sm text-slate-400 hover:text-red-600">Delete tour</button>}
      </div>
    </form>
  );
}
