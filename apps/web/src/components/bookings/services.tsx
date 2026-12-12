"use client";

import { useState, type FormEvent } from "react";
import { useBusiness } from "@/components/business-context";
import { ServiceAreaCard } from "@/components/bookings/home-visit";
import { JobTrackingCard } from "@/components/jobs/jobs";
import { ProfileSettingsCard } from "@/components/profiles/team-profiles";
import { Button, Card, ErrorNote, Loading, inputClass } from "@/components/ui";
import { api } from "@/lib/api";
import { money, toCents, toDollars } from "@/lib/money";
import type { Member } from "@/lib/types";
import { useApi } from "@/lib/use-api";
import { duration } from "@/lib/when";
import type { ClassTime, Room, Service } from "./types";
import { ask, confirmAction } from "@/lib/dialog";

const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const hhmm = (t: string) => t.slice(0, 5);
function clock(t: string) {
  const [h, m] = t.split(":").map(Number);
  return `${h % 12 || 12}${m ? `:${String(m).padStart(2, "0")}` : ""}${h < 12 ? "am" : "pm"}`;
}

// The pet sizes customers choose from (the pet profile in the API).
const PET_SIZES = ["Small (under 20 lb)", "Medium (20–50 lb)", "Large (50–90 lb)", "Extra large (90+ lb)"];

export function Services({ businessId, manager }: { businessId: string; manager: boolean }) {
  const path = `/businesses/${businessId}/services`;
  const { data: services, error, reload } = useApi<Service[]>(path);
  const { data: team } = useApi<Member[]>(`/businesses/${businessId}/members`);
  const { data: rooms, reload: reloadRooms } = useApi<Room[]>(`/businesses/${businessId}/rooms`);
  const [editing, setEditing] = useState<Service | "new" | null>(null);

  if (error) return <ErrorNote>{error}</ErrorNote>;
  if (!services || !team || !rooms) return <Loading />;
  const names = new Map(team.map((m) => [m.user_id, m.display_name ?? m.email]));
  const roomNames = new Map(rooms.map((r) => [r.id, r.name]));

  async function remove(s: Service) {
    if (!(await confirmAction(`Delete ${s.name}? Existing bookings stay on the schedule.`))) return;
    await api(`${path}/${s.id}`, { method: "DELETE" });
    reload();
  }

  return (
    <div className="space-y-6">
    {manager && <ProfileSettingsCard businessId={businessId} />}
    {manager && <JobTrackingCard businessId={businessId} />}
    {manager && services.some((s) => s.at_customer) && <ServiceAreaCard businessId={businessId} />}
    {manager && <RoomsCard businessId={businessId} rooms={rooms} onChange={() => { reloadRooms(); reload(); }} />}
    <Card
      title="Services"
      description="What customers can book. Appointments are one person at a time; tours and classes have seats."
      action={manager && !editing && <Button onClick={() => setEditing("new")}>Add service</Button>}
    >
      {editing && (
        <ServiceForm
          key={editing === "new" ? "new" : editing.id}
          path={path}
          service={editing === "new" ? undefined : editing}
          team={team}
          rooms={rooms}
          onDone={() => {
            setEditing(null);
            reload();
          }}
        />
      )}
      {services.length === 0 && !editing ? (
        <p className="rounded-lg bg-slate-50 px-4 py-8 text-center text-sm text-slate-500">No services yet. Add your first one, like a haircut or a city tour.</p>
      ) : (
        <ul className="divide-y divide-slate-100">
          {services.map((s) => (
            <li key={s.id} className="flex flex-wrap items-center gap-4 py-3">
              <div className="min-w-0 flex-1">
                <p className="font-medium text-slate-900">
                  {s.name}
                  {!s.active && <span className="ml-2 rounded-full bg-slate-100 px-2 py-0.5 text-xs text-slate-500">Hidden</span>}
                </p>
                <p className="text-sm text-slate-500">
                  {duration(s.duration_minutes)}
                  {s.buffer_minutes > 0 && ` + ${s.buffer_minutes} min cleanup`} · {s.price_cents ? money(s.price_cents) : "Free"}
                  {s.pay_mode === "full" ? " · paid online" : s.pay_mode === "deposit" ? ` · ${money(s.deposit_cents)} deposit online` : ""}
                  {s.capacity > 1 ? ` · ${s.capacity} seats` : s.staff_ids ? ` · ${s.staff_ids.map((id) => names.get(id) ?? "former member").join(", ")}` : " · anyone"}
                  {s.capacity === 1 && s.room_ids?.length ? ` · ${s.room_ids.map((id) => roomNames.get(id) ?? "room").join(" or ")}` : ""}
                </p>
                {s.class_times.length > 0 && (
                  <p className="text-xs text-slate-500">
                    Weekly: {s.class_times.map((c) => `${WEEKDAYS[c.weekday]} ${clock(c.start)}${c.instructor_id && names.get(c.instructor_id) ? ` (${names.get(c.instructor_id)})` : ""}`).join(" · ")}
                  </p>
                )}
              </div>
              {manager && (
                <div className="flex gap-3 text-sm font-medium">
                  <button onClick={() => setEditing(s)} className="text-indigo-600 hover:text-indigo-500">
                    Edit
                  </button>
                  <button onClick={() => remove(s)} className="text-slate-400 hover:text-red-600">
                    Delete
                  </button>
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
    </Card>
    </div>
  );
}

function ServiceForm({ path, service, team, rooms, onDone }: { path: string; service?: Service; team: Member[]; rooms: Room[]; onDone: () => void }) {
  const [roomIds, setRoomIds] = useState<string[]>(service?.room_ids ?? []);
  const [together, setTogether] = useState(service?.staff_needed ?? 1);
  const [atCustomer, setAtCustomer] = useState(service?.at_customer ?? false);
  const [party, setParty] = useState({
    on: service?.included_guests != null, included: String(service?.included_guests ?? 10),
    extra: service?.extra_guest_cents ? toDollars(service.extra_guest_cents) : "", most: service?.max_guests ? String(service.max_guests) : "",
  });
  const { business } = useBusiness();
  const [sizes, setSizes] = useState<Record<string, { price: string; minutes: string }>>(
    Object.fromEntries((service?.size_options ?? []).map((o) => [o.size, { price: toDollars(o.price_cents), minutes: o.minutes ? String(o.minutes) : "" }])),
  );
  const bySize = Object.values(sizes).some((v) => v.price.trim());
  const showSizes = business.industry === "pets" || (service?.size_options?.length ?? 0) > 0;
  const [name, setName] = useState(service?.name ?? "");
  const [description, setDescription] = useState(service?.description ?? "");
  const [length, setLength] = useState(String(service?.duration_minutes ?? 60));
  const [buffer, setBuffer] = useState(String(service?.buffer_minutes ?? 0));
  const [price, setPrice] = useState(service ? toDollars(service.price_cents) : "");
  const [payMode, setPayMode] = useState<"visit" | "deposit" | "full">(service?.pay_mode ?? "visit");
  const [deposit, setDeposit] = useState(service?.deposit_cents ? toDollars(service.deposit_cents) : "");
  const [group, setGroup] = useState((service?.capacity ?? 1) > 1);
  const [seats, setSeats] = useState(String(Math.max(service?.capacity ?? 10, 2)));
  const [staff, setStaff] = useState<string[]>(service?.staff_ids ?? []);
  const [active, setActive] = useState(service?.active ?? true);
  const [timetable, setTimetable] = useState(service ? service.class_times.length > 0 : false);
  const [times, setTimes] = useState<ClassTime[]>(service?.class_times.map((c) => ({ ...c, start: hhmm(c.start) })) ?? []);
  const [addOns, setAddOns] = useState((service?.add_ons ?? []).map((a) => ({ name: a.name, price: a.price_cents ? toDollars(a.price_cents) : "", minutes: String(a.minutes || "") })));
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);

  async function save(e: FormEvent) {
    e.preventDefault();
    const cents = price.trim() ? toCents(price) : 0;
    if (cents === null) return setError("Enter a price like 45 or 39.99 (or leave it empty for free)");
    const depositCents = payMode === "deposit" ? toCents(deposit) : 0;
    if (payMode === "deposit" && (!depositCents || depositCents > cents)) return setError("Enter a deposit that's more than $0 and no more than the price");
    if (payMode !== "visit" && cents === 0) return setError("Free services are booked without paying. Choose “At the visit”.");
    const extras = [];
    for (const a of group ? [] : addOns.filter((x) => x.name.trim())) {
      const c = a.price.trim() ? toCents(a.price) : 0;
      if (c === null) return setError(`Check the price of the add-on ${a.name}`);
      extras.push({ name: a.name.trim(), price_cents: c, minutes: Number(a.minutes) || 0 });
    }
    const sizeOptions = [];
    for (const [size, v] of Object.entries(sizes)) {
      if (!v.price.trim()) continue;
      const c = toCents(v.price);
      if (c === null) return setError(`Check the price for ${size}`);
      sizeOptions.push({ size, price_cents: c, minutes: v.minutes ? Number(v.minutes) : null });
    }
    setBusy(true);
    setError(undefined);
    const body = {
      add_ons: extras,
      pay_mode: payMode,
      deposit_cents: depositCents ?? 0,
      name,
      description,
      duration_minutes: Number(length),
      buffer_minutes: Number(buffer) || 0,
      price_cents: cents,
      capacity: group ? Number(seats) : 1,
      staff_ids: group || staff.length === 0 ? null : staff,
      room_ids: group || roomIds.length === 0 ? null : roomIds,
      staff_needed: group ? 1 : together,
      at_customer: group ? false : atCustomer,
      included_guests: !group && party.on ? Number(party.included) || 1 : null,
      extra_guest_cents: !group && party.on && party.extra.trim() ? toCents(party.extra) ?? 0 : 0,
      max_guests: !group && party.on && party.most ? Number(party.most) : null,
      size_options: group ? [] : sizeOptions,
      active,
      class_times: group && timetable ? times : [],
    };
    if (group && timetable && times.length === 0) {
      setBusy(false);
      return setError("Add at least one weekly time, or choose “Any time we're open”");
    }
    try {
      await api(service ? `${path}/${service.id}` : path, { method: service ? "PUT" : "POST", body: JSON.stringify(body) });
      onDone();
    } catch (err) {
      setError((err as Error).message);
      setBusy(false);
    }
  }

  const label = "block text-sm font-medium text-slate-700";
  return (
    <form onSubmit={save} className="mb-5 space-y-4 rounded-lg bg-slate-50 p-4 ring-1 ring-slate-200">
      <p className="font-semibold text-slate-900">{service ? "Edit service" : "New service"}</p>
      <div className="grid gap-4 sm:grid-cols-2">
        <label className={label}>
          Name
          <input required maxLength={120} value={name} onChange={(e) => setName(e.target.value)} placeholder="Haircut & style" className={`mt-1 ${inputClass}`} />
        </label>
        <label className={label}>
          Price (USD)
          <div className="relative mt-1">
            <span className="pointer-events-none absolute inset-y-0 left-3 flex items-center text-sm text-slate-400">$</span>
            <input inputMode="decimal" value={price} onChange={(e) => setPrice(e.target.value)} placeholder="0.00" className={`pl-7 ${inputClass}`} />
          </div>
        </label>
        <label className={label}>
          Customers pay
          <select value={payMode} onChange={(e) => setPayMode(e.target.value as typeof payMode)} className={`mt-1 ${inputClass}`}>
            <option value="visit">At the visit</option>
            <option value="deposit">A deposit online to book</option>
            <option value="full">In full online to book</option>
          </select>
          <span className="mt-1 block text-xs font-normal text-slate-500">Online payments cut no-shows: cancelling in time refunds them; no-shows keep them.</span>
        </label>
        {payMode === "deposit" && (
          <label className={label}>
            Deposit per person (USD)
            <div className="relative mt-1">
              <span className="pointer-events-none absolute inset-y-0 left-3 flex items-center text-sm text-slate-400">$</span>
              <input inputMode="decimal" required value={deposit} onChange={(e) => setDeposit(e.target.value)} placeholder="25.00" className={`pl-7 ${inputClass}`} />
            </div>
          </label>
        )}
        <label className={label}>
          Length (minutes)
          <input type="number" required min={5} max={1440} step={5} value={length} onChange={(e) => setLength(e.target.value)} className={`mt-1 ${inputClass}`} />
        </label>
        <label className={label}>
          Cleanup or travel time after (minutes)
          <input type="number" min={0} max={240} step={5} value={buffer} onChange={(e) => setBuffer(e.target.value)} className={`mt-1 ${inputClass}`} />
        </label>
      </div>
      <label className={label}>
        Description
        <textarea rows={2} maxLength={2000} value={description} onChange={(e) => setDescription(e.target.value)} placeholder="What's included" className={`mt-1 ${inputClass}`} />
      </label>
      {!group && (
        <div className="space-y-2">
          <label className="flex items-center gap-2 text-sm text-slate-700">
            <input type="checkbox" checked={party.on} onChange={(e) => setParty({ ...party, on: e.target.checked })} /> A party package (priced by headcount)
          </label>
          {party.on && (
            <div className="flex flex-wrap items-center gap-2 text-sm text-slate-700">
              The price includes
              <input type="number" min={1} value={party.included} onChange={(e) => setParty({ ...party, included: e.target.value })} aria-label="Guests included" className="w-16 rounded-md border-0 px-2 py-1 ring-1 ring-slate-300" />
              guests; each extra $
              <input inputMode="decimal" value={party.extra} onChange={(e) => setParty({ ...party, extra: e.target.value })} placeholder="0" aria-label="Price per extra guest" className="w-20 rounded-md border-0 px-2 py-1 ring-1 ring-slate-300" />
              ; up to
              <input type="number" min={1} value={party.most} onChange={(e) => setParty({ ...party, most: e.target.value })} placeholder="any" aria-label="Most guests" className="w-16 rounded-md border-0 px-2 py-1 ring-1 ring-slate-300" />
              guests
            </div>
          )}
        </div>
      )}
      {!group && (
        <label className="flex items-center gap-2 text-sm text-slate-700">
          <input type="checkbox" checked={atCustomer} onChange={(e) => setAtCustomer(e.target.checked)} />
          We come to you (the customer gives their address; set your service area below the services)
        </label>
      )}
      {!group && (
        <label className="flex flex-wrap items-center gap-2 text-sm text-slate-700">
          Team members at once
          <select value={together} onChange={(e) => setTogether(Number(e.target.value))} className="w-auto rounded-md border-0 px-2 py-1 ring-1 ring-slate-300">
            <option value={1}>1 (a normal appointment)</option>
            <option value={2}>2 (side by side, e.g. a couples massage)</option>
            <option value={3}>3 (side by side)</option>
            <option value={4}>4 (side by side)</option>
          </select>
          {together > 1 && <span className="text-xs text-slate-500">Booked for {together} people together; the price above is per person. Give it a room that fits {together}.</span>}
        </label>
      )}
      {!group && showSizes && (
        <div className="space-y-1">
          <p className={label}>Price by pet size <span className="font-normal text-slate-500">(optional: leave empty to use the price above for every size)</span></p>
          {PET_SIZES.map((size) => (
            <div key={size} className="flex flex-wrap items-center gap-2 text-sm">
              <span className="w-44 text-slate-700">{size}</span>
              <span className="text-slate-400">$</span>
              <input inputMode="decimal" value={sizes[size]?.price ?? ""} onChange={(e) => setSizes({ ...sizes, [size]: { minutes: sizes[size]?.minutes ?? "", price: e.target.value } })}
                placeholder={price || "0"} aria-label={`Price for ${size}`} className="w-24 rounded-md border-0 px-2 py-1 ring-1 ring-slate-300" />
              <input type="number" min={5} step={5} value={sizes[size]?.minutes ?? ""} onChange={(e) => setSizes({ ...sizes, [size]: { price: sizes[size]?.price ?? "", minutes: e.target.value } })}
                placeholder={length} aria-label={`Minutes for ${size}`} className="w-20 rounded-md border-0 px-2 py-1 ring-1 ring-slate-300" />
              <span className="text-slate-400">min</span>
            </div>
          ))}
          {bySize && <p className="text-xs text-slate-500">Customers pick their pet first, then see times long enough for its size.</p>}
        </div>
      )}
      {!group && rooms.length > 0 && (
        <div className="space-y-1">
          <p className={label}>Needs a room <span className="font-normal text-slate-500">(any one of the ticked rooms must be free; leave all unticked if it doesn&apos;t need one)</span></p>
          <div className="flex flex-wrap gap-3 text-sm">
            {rooms.map((r) => (
              <label key={r.id} className={`flex items-center gap-1.5 ${r.active ? "" : "text-slate-400"}`}>
                <input type="checkbox" checked={roomIds.includes(r.id)} onChange={(e) => setRoomIds(e.target.checked ? [...roomIds, r.id] : roomIds.filter((x) => x !== r.id))} />
                {r.name}{r.active ? "" : " (closed)"}
              </label>
            ))}
          </div>
        </div>
      )}
      {!group && (
        <div className="space-y-2">
          <p className={label}>Add-ons <span className="font-normal text-slate-500">(optional extras customers can pick, e.g. Hot stones +$20, +15 min)</span></p>
          {addOns.map((a, i) => (
            <div key={i} className="flex flex-wrap items-center gap-2 text-sm">
              <input value={a.name} onChange={(e) => setAddOns(addOns.map((x, j) => (j === i ? { ...x, name: e.target.value } : x)))} placeholder="Add-on name" aria-label="Add-on name" className={`flex-1 ${inputClass}`} />
              <span className="text-slate-400">+$</span>
              <input inputMode="decimal" value={a.price} onChange={(e) => setAddOns(addOns.map((x, j) => (j === i ? { ...x, price: e.target.value } : x)))} placeholder="0" aria-label="Add-on price" className={`w-20 ${inputClass}`} />
              <span className="text-slate-400">+</span>
              <input type="number" min={0} max={480} step={5} value={a.minutes} onChange={(e) => setAddOns(addOns.map((x, j) => (j === i ? { ...x, minutes: e.target.value } : x)))} placeholder="0" aria-label="Extra minutes" className={`w-20 ${inputClass}`} />
              <span className="text-slate-400">min</span>
              <button type="button" onClick={() => setAddOns(addOns.filter((_, j) => j !== i))} className="text-slate-400 hover:text-rose-600" aria-label="Remove add-on">✕</button>
            </div>
          ))}
          <button type="button" onClick={() => setAddOns([...addOns, { name: "", price: "", minutes: "" }])} className="text-sm font-semibold text-indigo-600">+ Add-on</button>
        </div>
      )}
      <div className="space-y-2">
        <p className={label}>Type</p>
        <label className="flex items-center gap-2 text-sm">
          <input type="radio" checked={!group} onChange={() => setGroup(false)} /> Appointment: one customer at a time
        </label>
        <label className="flex items-center gap-2 text-sm">
          <input type="radio" checked={group} onChange={() => setGroup(true)} /> Tour or class: several people at once
        </label>
        {group && (
          <label className="ml-6 block text-sm text-slate-700">
            Seats per time
            <input type="number" min={2} max={500} value={seats} onChange={(e) => setSeats(e.target.value)} className="ml-2 w-24 rounded-md border-0 px-2 py-1 ring-1 ring-slate-300" />
          </label>
        )}
      </div>
      {group && (
        <div className="space-y-2">
          <p className={label}>When it runs</p>
          <label className="flex items-center gap-2 text-sm">
            <input type="radio" checked={timetable} onChange={() => setTimetable(true)} /> At set weekly times (a class timetable)
          </label>
          <label className="flex items-center gap-2 text-sm">
            <input type="radio" checked={!timetable} onChange={() => setTimetable(false)} /> Any time we&apos;re open
          </label>
          {timetable && (
            <div className="ml-6 space-y-2">
              {times.map((t, i) => (
                <div key={i} className="flex flex-wrap items-center gap-2 text-sm">
                  <select aria-label="Day" value={t.weekday} onChange={(e) => setTimes(times.map((x, j) => (j === i ? { ...x, weekday: Number(e.target.value) } : x)))} className="rounded-md border-0 py-1 pl-2 pr-7 ring-1 ring-slate-300">
                    {WEEKDAYS.map((d, n) => <option key={d} value={n}>{d}</option>)}
                  </select>
                  <input type="time" aria-label="Start" required value={t.start} onChange={(e) => setTimes(times.map((x, j) => (j === i ? { ...x, start: e.target.value } : x)))} className="rounded-md border-0 px-2 py-1 ring-1 ring-slate-300" />
                  <select aria-label="Instructor" value={t.instructor_id ?? ""} onChange={(e) => setTimes(times.map((x, j) => (j === i ? { ...x, instructor_id: e.target.value || null } : x)))} className="rounded-md border-0 py-1 pl-2 pr-7 ring-1 ring-slate-300">
                    <option value="">No instructor shown</option>
                    {team.map((m) => <option key={m.user_id} value={m.user_id}>{m.display_name ?? m.email}</option>)}
                  </select>
                  <button type="button" onClick={() => setTimes(times.filter((_, j) => j !== i))} className="text-slate-400 hover:text-red-600" aria-label="Remove time">✕</button>
                </div>
              ))}
              <button type="button" onClick={() => setTimes([...times, times.length ? { ...times[times.length - 1] } : { weekday: 0, start: "18:00", instructor_id: null }])} className="text-sm font-medium text-indigo-600">
                + Add a time
              </button>
            </div>
          )}
        </div>
      )}
      {!group && (
        <div>
          <p className={label}>Who does it</p>
          <p className="text-xs text-slate-500">Customers can pick one of them, or anyone. Leave all unticked to take one booking at a time for the whole business.</p>
          <div className="mt-2 flex flex-wrap gap-x-5 gap-y-2">
            {team.map((m) => (
              <label key={m.user_id} className="flex items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  checked={staff.includes(m.user_id)}
                  onChange={(e) => setStaff(e.target.checked ? [...staff, m.user_id] : staff.filter((id) => id !== m.user_id))}
                />
                {m.display_name ?? m.email}
              </label>
            ))}
          </div>
        </div>
      )}
      <label className="flex items-center gap-2 text-sm text-slate-700">
        <input type="checkbox" checked={active} onChange={(e) => setActive(e.target.checked)} /> Customers can book this
      </label>
      <ErrorNote>{error}</ErrorNote>
      <div className="flex gap-3">
        <Button type="submit" disabled={busy}>
          {busy ? "Saving…" : "Save service"}
        </Button>
        <Button type="button" variant="secondary" onClick={onDone}>
          Cancel
        </Button>
      </div>
    </form>
  );
}

/** The business's rooms (treatment rooms, studios, bays) that appointment services can need. */
function RoomsCard({ businessId, rooms, onChange }: { businessId: string; rooms: Room[]; onChange: () => void }) {
  const path = `/businesses/${businessId}/rooms`;
  const [name, setName] = useState("");
  const [error, setError] = useState<string>();

  async function call(url: string, init: RequestInit) {
    setError(undefined);
    try {
      await api(url, init);
      onChange();
      return true;
    } catch (e) {
      setError((e as Error).message);
      return false;
    }
  }
  async function add(e: FormEvent) {
    e.preventDefault();
    if (await call(path, { method: "POST", body: JSON.stringify({ name: name.trim() }) })) setName("");
  }
  async function rename(r: Room) {
    const next = await ask("Room name", { value: r.name });
    if (next && next.trim() !== r.name) await call(`${path}/${r.id}`, { method: "PUT", body: JSON.stringify({ name: next.trim(), active: r.active }) });
  }
  async function remove(r: Room) {
    if (await confirmAction(`Delete ${r.name}? Services stop using it; past bookings keep their times.`, { danger: true, okLabel: "Delete" })) {
      await call(`${path}/${r.id}`, { method: "DELETE" });
    }
  }

  return (
    <Card title="Rooms" description="Treatment rooms, studios or bays. A service that needs a room can only be booked when one of its rooms is free, even if a team member is.">
      {rooms.length > 0 && (
        <ul className="mb-3 divide-y divide-slate-100 text-sm">
          {rooms.map((r) => (
            <li key={r.id} className="flex flex-wrap items-center gap-3 py-2">
              <span className={`flex-1 font-medium ${r.active ? "text-slate-900" : "text-slate-400 line-through"}`}>{r.name}</span>
              <span className="text-xs text-slate-500">{r.services} {r.services === 1 ? "service" : "services"}</span>
              <button onClick={() => call(`${path}/${r.id}`, { method: "PUT", body: JSON.stringify({ name: r.name, active: !r.active }) })} className="text-xs font-medium text-slate-500 hover:text-slate-800">
                {r.active ? "Close" : "Reopen"}
              </button>
              <button onClick={() => rename(r)} className="text-xs font-medium text-indigo-600">Rename</button>
              <button onClick={() => remove(r)} className="text-xs text-slate-400 hover:text-rose-600">Delete</button>
            </li>
          ))}
        </ul>
      )}
      <form onSubmit={add} className="flex gap-2">
        <input value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Massage room 1" aria-label="Room name" maxLength={60} className={inputClass} />
        <Button type="submit" variant="secondary" disabled={!name.trim()}>Add room</Button>
      </form>
      <ErrorNote>{error}</ErrorNote>
    </Card>
  );
}
