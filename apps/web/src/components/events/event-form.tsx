"use client";

import { useRef, useState, type FormEvent } from "react";
import { ProductImage } from "@/components/shop/price";
import { Button, Card, ErrorNote, inputClass } from "@/components/ui";
import { api, uploadPhoto } from "@/lib/api";
import { toCents, toDollars } from "@/lib/money";
import type { EventCategory, EventItem } from "@/lib/types";
import { confirmAction } from "@/lib/dialog";

export const CATEGORIES: [EventCategory, string][] = [
  ["music", "Music & concerts"], ["class", "Class"], ["workshop", "Workshop"], ["food", "Food & drink"], ["sports", "Sports & fitness"],
  ["festival", "Festival & fair"], ["nightlife", "Nightlife"], ["community", "Community"], ["other", "Other"],
];

export function EventForm({ businessId, event, onDone }: { businessId: string; event?: EventItem; onDone: () => void }) {
  const e0 = event;
  const [v, setV] = useState({
    name: e0?.name ?? "",
    summary: e0?.summary ?? "",
    description: e0?.description ?? "",
    category: e0?.category ?? "music",
    hours: e0 ? String(e0.duration_minutes / 60) : "2",
    where: e0?.online_url && !e0.venue_name && !e0.venue_address ? "online" : "venue",
    venue_name: e0?.venue_name ?? "",
    venue_address: e0?.venue_address ?? "",
    online_url: e0?.online_url ?? "",
    lineup: e0?.lineup.join("\n") ?? "",
    min_age: e0?.min_age?.toString() ?? "",
    max_per_order: String(e0?.max_per_order ?? 10),
    refunds: e0 ? e0.cancel_hours >= 0 : true,
    cancel_hours: String(e0 && e0.cancel_hours >= 0 ? e0.cancel_hours : 48),
    active: e0?.active ?? true,
    course: e0?.course ?? false,
  });
  const [types, setTypes] = useState(
    (e0?.ticket_types ?? [{ name: "General admission", price_cents: 0, capacity: null }]).map((x) => ({
      name: x.name, price: x.price_cents ? toDollars(x.price_cents) : "", capacity: x.capacity?.toString() ?? "",
      table: !!x.guests, guests: x.guests?.toString() ?? "6", minSpend: x.min_spend_cents ? toDollars(x.min_spend_cents) : "", description: x.description ?? "",
    })),
  );
  const [images, setImages] = useState<string[]>(e0?.images ?? []);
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
      const minSpend = x.table && x.minSpend.trim() ? toCents(x.minSpend) : null;
      if (x.table && x.minSpend.trim() && minSpend === null) return setError(`Check the minimum spend for ${x.name}`);
      ticket_types.push({
        name: x.name.trim(), price_cents: cents, capacity: x.capacity.trim() ? Number(x.capacity) : null,
        guests: x.table ? Math.max(2, Number(x.guests) || 2) : null, min_spend_cents: x.table ? minSpend : null,
        description: x.table ? x.description.trim() || null : null,
      });
    }
    setBusy(true);
    setError(undefined);
    const online = v.where === "online";
    const body = {
      name: v.name, summary: v.summary, description: v.description, category: v.category,
      duration_minutes: Math.round(Number(v.hours) * 60),
      venue_name: online ? null : v.venue_name.trim() || null,
      venue_address: online ? null : v.venue_address.trim() || null,
      online_url: online ? v.online_url.trim() || null : null,
      lineup: v.lineup.split("\n").map((x) => x.trim()).filter(Boolean),
      min_age: v.min_age ? Number(v.min_age) : null,
      images, ticket_types, max_per_order: Number(v.max_per_order),
      cancel_hours: v.refunds ? Number(v.cancel_hours) : -1, active: v.active, course: v.course,
    };
    try {
      await api(`/businesses/${businessId}/events${e0 ? `/${e0.id}` : ""}`, { method: e0 ? "PUT" : "POST", body: JSON.stringify(body) });
      onDone();
    } catch (err) {
      setError((err as Error).message);
      setBusy(false);
    }
  }

  async function remove() {
    if (!e0 || !(await confirmAction(`Delete ${e0.name}?`))) return;
    try {
      await api(`/businesses/${businessId}/events/${e0.id}`, { method: "DELETE" });
      onDone();
    } catch (err) {
      setError((err as Error).message);
    }
  }

  const label = "block text-sm font-medium text-slate-700";
  const input = `mt-1 ${inputClass}`;
  return (
    <form onSubmit={save} className="space-y-6">
      <button type="button" onClick={onDone} className="text-sm text-slate-500 hover:text-slate-800">← All events</button>
      <div className="grid gap-6 lg:grid-cols-[1fr_320px]">
        <div className="space-y-6">
          <Card title={e0 ? "Edit event" : "New event"}>
            <div className="space-y-4">
              <label className={label}>Name<input required maxLength={160} value={v.name} onChange={set("name")} placeholder="Jazz on the patio" className={input} /></label>
              <label className={label}>One-line summary<input maxLength={300} value={v.summary} onChange={set("summary")} placeholder="A live trio under the string lights" className={input} /></label>
              <label className={label}>Description<textarea rows={5} maxLength={8000} value={v.description} onChange={set("description")} className={input} /></label>
              <div className="grid gap-4 sm:grid-cols-3">
                <label className={label}>Type
                  <select value={v.category} onChange={set("category")} className={input}>
                    {CATEGORIES.map(([value, name]) => <option key={value} value={value}>{name}</option>)}
                  </select>
                </label>
                <label className={label}>Length (hours)<input type="number" min={0.25} step={0.25} required value={v.hours} onChange={set("hours")} className={input} /></label>
                <label className={label}>Minimum age<input type="number" min={0} max={99} value={v.min_age} onChange={set("min_age")} placeholder="All ages" className={input} /></label>
              </div>
              <label className="flex items-start gap-2 text-sm text-slate-700">
                <input type="checkbox" checked={v.course} onChange={set("course")} className="mt-1" />
                <span>This is a course <span className="block text-xs text-slate-500">Students enrol once for a whole term (e.g. 10 Tuesdays) and pay one price. Dates you add together become one term, and each class gets its own class list.</span></span>
              </label>
              <label className={label}>Lineup, hosts or teachers (one per line, optional)<textarea rows={3} value={v.lineup} onChange={set("lineup")} className={input} /></label>
            </div>
          </Card>
          <Card title="Where">
            <div className="mb-4 flex gap-4 text-sm">
              <label className="flex items-center gap-2"><input type="radio" checked={v.where === "venue"} onChange={() => setV({ ...v, where: "venue" })} /> At a venue</label>
              <label className="flex items-center gap-2"><input type="radio" checked={v.where === "online"} onChange={() => setV({ ...v, where: "online" })} /> Online</label>
            </div>
            {v.where === "venue" ? (
              <div className="grid gap-4 sm:grid-cols-2">
                <label className={label}>Venue<input maxLength={160} value={v.venue_name} onChange={set("venue_name")} placeholder="The Garden Bar" className={input} /></label>
                <label className={label}>Address<input maxLength={300} value={v.venue_address} onChange={set("venue_address")} placeholder="100 Congress Ave, Austin" className={input} /></label>
              </div>
            ) : (
              <label className={label}>Link guests use to join<input type="url" required maxLength={500} value={v.online_url} onChange={set("online_url")} placeholder="https://zoom.us/j/…" className={input} />
                <span className="mt-1 block text-xs font-normal text-slate-500">Only shown on confirmed tickets, never on your public page.</span>
              </label>
            )}
          </Card>
          <Card title="Tickets" description="For example General, VIP, Student. A limit caps that type per date (e.g. 6 VIP tables). Tick “Table” for bottle service or group packages.">
            <div className="space-y-2">
              {types.map((x, i) => (
                <div key={i} className="flex flex-wrap items-center gap-2">
                  <input value={x.name} onChange={(e) => setTypes(types.map((y, j) => (j === i ? { ...y, name: e.target.value } : y)))} placeholder="Ticket name" aria-label="Ticket name" className="flex-1 rounded-md border-0 px-2 py-1.5 text-sm ring-1 ring-slate-300" />
                  <span className="text-sm text-slate-400">$</span>
                  <input inputMode="decimal" value={x.price} onChange={(e) => setTypes(types.map((y, j) => (j === i ? { ...y, price: e.target.value } : y)))} placeholder="0" aria-label="Price" className="w-24 rounded-md border-0 px-2 py-1.5 text-sm ring-1 ring-slate-300" />
                  <input type="number" min={1} value={x.capacity} onChange={(e) => setTypes(types.map((y, j) => (j === i ? { ...y, capacity: e.target.value } : y)))} placeholder="No limit" aria-label="Limit per date" className="w-28 rounded-md border-0 px-2 py-1.5 text-sm ring-1 ring-slate-300" />
                  <label className="flex items-center gap-1 text-xs text-slate-600"><input type="checkbox" checked={x.table} onChange={(e) => setTypes(types.map((y, j) => (j === i ? { ...y, table: e.target.checked } : y)))} /> Table</label>
                  {types.length > 1 && <button type="button" onClick={() => setTypes(types.filter((_, j) => j !== i))} className="text-slate-400 hover:text-red-600" aria-label="Remove ticket type">✕</button>}
                  {x.table && (
                    <div className="flex w-full flex-wrap items-center gap-2 rounded-md bg-slate-50 p-2 text-xs text-slate-600">
                      <span>Seats</span>
                      <input type="number" min={2} max={100} value={x.guests} onChange={(e) => setTypes(types.map((y, j) => (j === i ? { ...y, guests: e.target.value } : y)))} aria-label="Guests per table" className="w-16 rounded-md border-0 px-2 py-1 ring-1 ring-slate-300" />
                      <span>Minimum spend $</span>
                      <input inputMode="decimal" value={x.minSpend} onChange={(e) => setTypes(types.map((y, j) => (j === i ? { ...y, minSpend: e.target.value } : y)))} placeholder="none" aria-label="Minimum spend" className="w-24 rounded-md border-0 px-2 py-1 ring-1 ring-slate-300" />
                      <input value={x.description} maxLength={200} onChange={(e) => setTypes(types.map((y, j) => (j === i ? { ...y, description: e.target.value } : y)))} placeholder="e.g. Booth by the DJ, 1 bottle included" aria-label="Table description" className="min-w-40 flex-1 rounded-md border-0 px-2 py-1 ring-1 ring-slate-300" />
                      <span className="w-full text-slate-500">The price above is the deposit paid online; it counts toward the minimum spend. One code at the door admits the whole table, and it uses that many places of the night.</span>
                    </div>
                  )}
                </div>
              ))}
              <button type="button" onClick={() => setTypes([...types, { name: "", price: "", capacity: "", table: false, guests: "6", minSpend: "", description: "" }])} className="text-sm font-semibold text-indigo-600">+ Add ticket type</button>
            </div>
            <div className="mt-4 grid gap-4 sm:grid-cols-2">
              <label className={label}>Most tickets per order<input type="number" min={1} value={v.max_per_order} onChange={set("max_per_order")} className={input} /></label>
              <div className={label}>
                <label className="flex items-center gap-2"><input type="checkbox" checked={v.refunds} onChange={set("refunds")} /> Guests can cancel for a refund</label>
                {v.refunds ? (
                  <label className="mt-1 flex items-center gap-2 text-sm font-normal text-slate-600">up to <input type="number" min={0} value={v.cancel_hours} onChange={set("cancel_hours")} aria-label="Hours before" className="w-20 rounded-md border-0 px-2 py-1 ring-1 ring-slate-300" /> hours before</label>
                ) : (
                  <p className="mt-1 text-xs font-normal text-slate-500">All sales final. You can still cancel a date yourself, which refunds everyone.</p>
                )}
              </div>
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
            <label className="flex items-center gap-2 text-sm text-slate-700"><input type="checkbox" checked={v.active} onChange={set("active")} /> Show on the site and sell tickets</label>
          </Card>
        </div>
      </div>
      <ErrorNote>{error}</ErrorNote>
      <div className="flex gap-3">
        <Button type="submit" disabled={busy}>{busy ? "Saving…" : "Save event"}</Button>
        <Button type="button" variant="secondary" onClick={onDone}>Cancel</Button>
        {e0 && <button type="button" onClick={remove} className="ml-auto text-sm text-slate-400 hover:text-red-600">Delete event</button>}
      </div>
    </form>
  );
}
