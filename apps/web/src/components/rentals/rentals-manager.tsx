"use client";

import { useRef, useState, type FormEvent } from "react";
import { ProductImage } from "@/components/shop/price";
import { Button, Card, ErrorNote, Loading, inputClass } from "@/components/ui";
import { api, uploadPhoto } from "@/lib/api";
import { money, toCents, toDollars } from "@/lib/money";
import type { Rental, RentalItem } from "@/lib/types";
import { useApi } from "@/lib/use-api";
import { plural, rate } from "./rate";
import { ask, confirmAction } from "@/lib/dialog";

const STATUS: Record<Rental["status"], [string, string]> = {
  confirmed: ["Booked", "bg-indigo-50 text-indigo-700"], out: ["Out", "bg-amber-50 text-amber-800"],
  returned: ["Returned", "bg-green-50 text-green-700"], cancelled: ["Cancelled", "bg-slate-100 text-slate-500"],
};

export function RentalsManager({ businessId, timeZone, manager }: { businessId: string; timeZone: string; manager: boolean }) {
  const [view, setView] = useState<"today" | "upcoming" | "past" | "items">("today");
  return (
    <div className="space-y-6">
      <div className="flex w-fit gap-1 rounded-lg bg-slate-200/70 p-1 text-sm font-semibold">
        {([["today", "Today"], ["upcoming", "Upcoming"], ["past", "Past"], ["items", "Items"]] as const).map(([v, label]) => (
          <button key={v} onClick={() => setView(v)} className={`rounded-md px-4 py-1.5 ${view === v ? "bg-white text-slate-900 shadow-sm" : "text-slate-600"}`}>{label}</button>
        ))}
      </div>
      {view === "items" ? <Items businessId={businessId} manager={manager} /> : <Bookings key={view} businessId={businessId} view={view} timeZone={timeZone} manager={manager} />}
    </div>
  );
}

function Bookings({ businessId, view, timeZone, manager }: { businessId: string; view: "today" | "upcoming" | "past"; timeZone: string; manager: boolean }) {
  const { data, error, reload } = useApi<Rental[]>(`/businesses/${businessId}/rentals?view=${view}`);
  const [actionError, setActionError] = useState<string>();
  const at = (iso: string) => new Date(iso).toLocaleString(undefined, { timeZone, weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });

  async function act(r: Rental, path: string, body: object) {
    setActionError(undefined);
    try {
      await api(`/businesses/${businessId}/rentals/${r.id}/${path}`, { method: "POST", body: JSON.stringify(body) });
      reload();
    } catch (e) {
      setActionError((e as Error).message);
    }
  }

  async function damage(r: Rental) {
    const left = r.deposit_cents - r.damage_cents;
    const raw = (await ask(`Charge for damage (up to ${money(left)} left of the deposit). Amount in $:`));
    const cents = raw ? toCents(raw) : null;
    if (!cents) return;
    const note = (await ask("What was damaged? (shown on the customer's receipt)"));
    if (note && note.trim().length >= 3) act(r, "damage", { amount_cents: cents, note });
  }

  if (error) return <ErrorNote>{error}</ErrorNote>;
  if (!data) return <Loading />;
  const title = { today: "Today's pickups & returns", upcoming: "Upcoming rentals", past: "Past rentals" }[view];
  return (
    <Card title={title}>
      <ErrorNote>{actionError}</ErrorNote>
      {data.length === 0 ? <p className="rounded-lg bg-slate-50 px-4 py-10 text-center text-sm text-slate-500">{view === "today" ? "Nothing going out or coming back today." : "No rentals here."}</p> : (
        <ul className="divide-y divide-slate-100">
          {data.map((r) => {
            const [label, look] = STATUS[r.status];
            return (
              <li key={r.id} className="flex flex-wrap items-center gap-3 py-3 text-sm">
                <span className="min-w-0 flex-1">
                  <span className="block font-medium text-slate-900">#{r.number} {r.name} · {r.quantity > 1 ? `${r.quantity} × ` : ""}{r.item_name}</span>
                  <span className="block text-slate-500">{at(r.starts_at)} → {at(r.ends_at)} · {plural(r.rate_unit, r.length)} · {money(r.total_cents)}{r.phone ? ` · ${r.phone}` : ""}</span>
                  {r.profile_summary && <span className="block text-xs font-medium text-slate-700">🏷️ {r.profile_summary}</span>}
                  {r.damage_cents > 0 && <span className="block text-red-600">Damage charged: {money(r.damage_cents)} ({r.damage_note})</span>}
                </span>
                <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${look}`}>{label}</span>
                <span className="flex gap-3 font-medium">
                  {r.status === "confirmed" && <button onClick={() => act(r, "status", { status: "out" })} className="text-indigo-600">{r.profile_summary ? "Dropped off" : "Picked up"}</button>}
                  {r.status === "out" && <button onClick={() => act(r, "status", { status: "returned" })} className="text-indigo-600">{r.profile_summary ? "Picked up" : "Returned"}</button>}
                  {manager && ["out", "returned"].includes(r.status) && r.deposit_cents > r.damage_cents && r.card_on_file && <button onClick={() => damage(r)} className="text-slate-500 hover:text-red-600">Charge damage</button>}
                  {manager && r.status === "confirmed" && <button onClick={async () => (await confirmAction(`Cancel #${r.number}? ${r.name} is refunded.`)) && act(r, "status", { status: "cancelled" })} className="text-slate-400 hover:text-red-600">Cancel</button>}
                </span>
              </li>
            );
          })}
        </ul>
      )}
    </Card>
  );
}

function Items({ businessId, manager }: { businessId: string; manager: boolean }) {
  const { data, error, reload } = useApi<RentalItem[]>(`/businesses/${businessId}/rental-items`);
  const [editing, setEditing] = useState<RentalItem | "new" | null>(null);
  if (editing) return <ItemForm businessId={businessId} item={editing === "new" ? undefined : editing} onDone={() => { setEditing(null); reload(); }} />;
  if (error) return <ErrorNote>{error}</ErrorNote>;
  if (!data) return <Loading />;
  return (
    <Card title="Rental items" description="Gear, vehicles or places you rent by the hour, day or night." action={manager && <Button onClick={() => setEditing("new")}>Add item</Button>}>
      {data.length === 0 ? <p className="rounded-lg bg-slate-50 px-4 py-10 text-center text-sm text-slate-500">Nothing to rent yet. Add your first item.</p> : (
        <ul className="divide-y divide-slate-100">
          {data.map((i) => (
            <li key={i.id} className="flex items-center gap-4 py-3">
              <ProductImage src={i.images[0] ?? null} name={i.name} className="h-12 w-16 shrink-0 rounded-lg text-sm" />
              <span className="min-w-0 flex-1"><span className="block font-medium text-slate-900">{i.name} {!i.active && <span className="ml-1 rounded bg-slate-100 px-1.5 text-xs text-slate-500">Hidden</span>}</span>
                <span className="block text-sm text-slate-500">{rate(i.price_cents, i.rate_unit)} · {i.units} {i.units === 1 ? "unit" : "units"}{i.deposit_cents ? ` · ${money(i.deposit_cents)} deposit` : ""}</span></span>
              {manager && <button onClick={() => setEditing(i)} className="text-sm font-medium text-indigo-600">Edit</button>}
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

function ItemForm({ businessId, item, onDone }: { businessId: string; item?: RentalItem; onDone: () => void }) {
  const [v, setV] = useState({
    name: item?.name ?? "", category: item?.category ?? "", description: item?.description ?? "", rate_unit: item?.rate_unit ?? "hour", kind: item?.kind ?? "equipment",
    price: item ? toDollars(item.price_cents) : "", units: String(item?.units ?? 1), min_length: String(item?.min_length ?? 1), max_length: String(item?.max_length ?? 8),
    deposit: item?.deposit_cents ? toDollars(item.deposit_cents) : "", pickup_time: item?.pickup_time.slice(0, 5) ?? "09:00", return_time: item?.return_time.slice(0, 5) ?? "17:00",
    buffer: String(item?.buffer_minutes ?? 0), location: item?.location ?? "", cancel_hours: String(item?.cancel_hours ?? 48), active: item?.active ?? true,
  });
  const [images, setImages] = useState<string[]>(item?.images ?? []);
  const [stay, setStay] = useState({
    weekend: item?.weekend_price_cents != null ? toDollars(item.weekend_price_cents) : "", cleaning: item?.cleaning_fee_cents ? toDollars(item.cleaning_fee_cents) : "",
    tax: item?.tax_percent != null ? String(Number(item.tax_percent)) : "", guests: item?.max_guests ? String(item.max_guests) : "",
  });
  const [seasons, setSeasons] = useState((item?.seasons ?? []).map((x) => ({ name: x.name, start: x.start, end: x.end, price: toDollars(x.price_cents) })));
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);
  const file = useRef<HTMLInputElement>(null);
  const set = (k: keyof typeof v) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) =>
    setV({ ...v, [k]: e.target.type === "checkbox" ? (e.target as HTMLInputElement).checked : e.target.value });
  const night = v.rate_unit === "night";

  async function save(e: FormEvent) {
    e.preventDefault();
    const price = toCents(v.price);
    if (price === null) return setError("Enter a price");
    const weekend = stay.weekend.trim() ? toCents(stay.weekend) : null;
    const cleaning = stay.cleaning.trim() ? toCents(stay.cleaning) : 0;
    if ((stay.weekend.trim() && weekend === null) || cleaning === null) return setError("Check the weekend price and cleaning fee");
    const seasonList = [];
    for (const x of seasons.filter((x) => x.start && x.end && x.price.trim())) {
      const c = toCents(x.price);
      if (c === null || !/^\d\d-\d\d$/.test(x.start) || !/^\d\d-\d\d$/.test(x.end)) return setError(`Check the season ${x.name || ""} (dates as MM-DD, e.g. 06-01)`);
      seasonList.push({ name: x.name.trim(), start: x.start, end: x.end, price_cents: c });
    }
    setBusy(true);
    setError(undefined);
    const body = {
      weekend_price_cents: night ? weekend : null, cleaning_fee_cents: cleaning, seasons: v.rate_unit === "hour" ? [] : seasonList,
      tax_percent: stay.tax.trim() ? stay.tax.trim() : null, max_guests: stay.guests ? Number(stay.guests) : null,
      name: v.name, category: v.category || null, description: v.description, images, rate_unit: v.rate_unit, kind: v.kind, price_cents: price, units: Number(v.units),
      min_length: Number(v.min_length), max_length: Number(v.max_length), deposit_cents: toCents(v.deposit) ?? 0, pickup_time: v.pickup_time, return_time: v.return_time,
      buffer_minutes: Number(v.buffer), location: v.location || null, cancel_hours: Number(v.cancel_hours), active: v.active,
    };
    try {
      await api(`/businesses/${businessId}/rental-items${item ? `/${item.id}` : ""}`, { method: item ? "PUT" : "POST", body: JSON.stringify(body) });
      onDone();
    } catch (err) {
      setError((err as Error).message);
      setBusy(false);
    }
  }

  const label = "block text-sm font-medium text-slate-700";
  const input = `mt-1 ${inputClass}`;
  const unit = v.rate_unit === "hour" ? "hours" : night ? "nights" : "days";
  return (
    <form onSubmit={save} className="space-y-6">
      <button type="button" onClick={onDone} className="text-sm text-slate-500 hover:text-slate-800">← Items</button>
      <Card title={item ? "Edit item" : "New rental item"}>
        <div className="grid gap-4 sm:grid-cols-2">
          <label className={label}>Name<input required maxLength={160} value={v.name} onChange={set("name")} placeholder="Single kayak" className={input} /></label>
          <label className={label}>Category (optional)<input maxLength={60} value={v.category} onChange={set("category")} placeholder="Watercraft" className={input} /></label>
          <label className={`${label} sm:col-span-2`}>Description<textarea rows={4} maxLength={8000} value={v.description} onChange={set("description")} className={input} /></label>
          <label className={label}>Rented by the
            <select value={v.rate_unit} onChange={set("rate_unit")} className={input}><option value="hour">Hour</option><option value="day">Day</option><option value="night">Night (cabins, campsites)</option></select>
          </label>
          <label className={label}>Price per {v.rate_unit} ($)<input required inputMode="decimal" value={v.price} onChange={set("price")} className={input} /></label>
          <label className={label}>How many you have<input type="number" min={1} required value={v.units} onChange={set("units")} className={input} /></label>
          <label className={label}>Damage deposit ($, charged only if needed)<input inputMode="decimal" value={v.deposit} onChange={set("deposit")} placeholder="0" className={input} /></label>
          <label className={label}>Shortest rental ({unit})<input type="number" min={1} value={v.min_length} onChange={set("min_length")} className={input} /></label>
          <label className={label}>Longest rental ({unit})<input type="number" min={1} value={v.max_length} onChange={set("max_length")} className={input} /></label>
          {v.rate_unit !== "hour" && (
            <div className="space-y-3 rounded-lg bg-slate-50 p-3 sm:col-span-2">
              <p className="text-sm font-semibold text-slate-800">Prices and fees for stays (optional)</p>
              <div className="grid gap-3 sm:grid-cols-4">
                {night && <label className={label}>Fri & Sat night ($)<input inputMode="decimal" value={stay.weekend} onChange={(e) => setStay({ ...stay, weekend: e.target.value })} placeholder="same" className={input} /></label>}
                <label className={label}>Cleaning fee ($)<input inputMode="decimal" value={stay.cleaning} onChange={(e) => setStay({ ...stay, cleaning: e.target.value })} placeholder="0" className={input} /></label>
                <label className={label}>Own tax rate (%)<input inputMode="decimal" value={stay.tax} onChange={(e) => setStay({ ...stay, tax: e.target.value })} placeholder="usual" className={input} /></label>
                <label className={label}>Most guests<input type="number" min={1} value={stay.guests} onChange={(e) => setStay({ ...stay, guests: e.target.value })} placeholder="any" className={input} /></label>
              </div>
              <p className="text-xs text-slate-500">Own tax rate: for lodging or occupancy tax when it differs from your sales tax (Settings → Taxes).</p>
              <div className="space-y-2">
                <p className="text-sm text-slate-700">Seasons <span className="text-slate-500">(their price wins over weekends; dates as MM-DD, can cross New Year)</span></p>
                {seasons.map((x, i) => (
                  <div key={i} className="flex flex-wrap items-center gap-2 text-sm">
                    <input value={x.name} onChange={(e) => setSeasons(seasons.map((y, j) => (j === i ? { ...y, name: e.target.value } : y)))} placeholder="Summer" aria-label="Season name" className="w-28 rounded-md border-0 px-2 py-1 ring-1 ring-slate-300" />
                    <input value={x.start} onChange={(e) => setSeasons(seasons.map((y, j) => (j === i ? { ...y, start: e.target.value } : y)))} placeholder="06-01" aria-label="From" className="w-20 rounded-md border-0 px-2 py-1 ring-1 ring-slate-300" />
                    <span>to</span>
                    <input value={x.end} onChange={(e) => setSeasons(seasons.map((y, j) => (j === i ? { ...y, end: e.target.value } : y)))} placeholder="08-31" aria-label="To" className="w-20 rounded-md border-0 px-2 py-1 ring-1 ring-slate-300" />
                    <span>$</span>
                    <input inputMode="decimal" value={x.price} onChange={(e) => setSeasons(seasons.map((y, j) => (j === i ? { ...y, price: e.target.value } : y)))} placeholder="189" aria-label="Price" className="w-24 rounded-md border-0 px-2 py-1 ring-1 ring-slate-300" />
                    <button type="button" onClick={() => setSeasons(seasons.filter((_, j) => j !== i))} className="text-slate-400 hover:text-rose-600" aria-label="Remove season">✕</button>
                  </div>
                ))}
                <button type="button" onClick={() => setSeasons([...seasons, { name: "", start: "", end: "", price: "" }])} className="text-sm font-semibold text-indigo-600">+ Season</button>
              </div>
            </div>
          )}
          <label className={label}>Kind
            <select value={v.kind} onChange={set("kind")} className={input}>
              <option value="equipment">Equipment (pick up / return)</option><option value="boarding">Pet boarding (drop off / pick up, which pet)</option>
              <option value="lodging">Room or stay (check in / check out)</option>
            </select>
          </label>
          <div />
          <label className={label}>{v.kind === "boarding" ? "Drop-off time" : night ? "Check-in time" : v.rate_unit === "hour" ? "Earliest start" : "Pickup time"}<input type="time" value={v.pickup_time} onChange={set("pickup_time")} className={input} /></label>
          <label className={label}>{v.kind === "boarding" ? "Pick-up time" : night ? "Check-out time" : v.rate_unit === "hour" ? "Must be back by" : "Return time"}<input type="time" value={v.return_time} onChange={set("return_time")} className={input} /></label>
          <label className={label}>Turnover between rentals (minutes)<input type="number" min={0} value={v.buffer} onChange={set("buffer")} className={input} /></label>
          <label className={label}>Free cancellation up to (hours before)<input type="number" min={0} value={v.cancel_hours} onChange={set("cancel_hours")} className={input} /></label>
          <label className={`${label} sm:col-span-2`}>Pickup location<input maxLength={300} value={v.location} onChange={set("location")} placeholder="Dock 3, Lady Bird Lake" className={input} /></label>
          <label className="flex items-center gap-2 text-sm text-slate-700"><input type="checkbox" checked={v.active} onChange={set("active")} /> Show on the site</label>
        </div>
      </Card>
      <Card title="Photos">
        <div className="flex flex-wrap gap-2">
          {images.map((src, i) => (
            <span key={src + i} className="group relative"><ProductImage src={src} name={v.name || "?"} className="size-20 rounded-lg" />
              <button type="button" onClick={() => setImages(images.filter((_, j) => j !== i))} className="absolute right-1 bottom-1 hidden rounded bg-white/90 px-1 text-xs text-red-600 group-hover:block">Remove</button></span>
          ))}
          <button type="button" onClick={() => file.current?.click()} className="size-20 rounded-lg border-2 border-dashed border-slate-300 text-xs font-semibold text-indigo-600">Add photos</button>
          <input ref={file} type="file" multiple accept="image/jpeg,image/png,image/webp" hidden onChange={async (e) => {
            const files = [...(e.target.files ?? [])];
            e.target.value = "";
            for (const f of files) {
              try { const url = await uploadPhoto(businessId, f); setImages((cur) => [...cur, url]); } catch (err) { setError((err as Error).message); }
            }
          }} />
        </div>
      </Card>
      <ErrorNote>{error}</ErrorNote>
      <div className="flex gap-3"><Button type="submit" disabled={busy}>{busy ? "Saving…" : "Save item"}</Button><Button type="button" variant="secondary" onClick={onDone}>Cancel</Button></div>
    </form>
  );
}
