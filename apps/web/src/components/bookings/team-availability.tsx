"use client";

import { useState, type FormEvent } from "react";
import { WeekHours } from "@/components/hours/hours-rules";
import { useMe } from "@/components/me-context";
import { Button, Card, ErrorNote, Loading, inputClass } from "@/components/ui";
import { api } from "@/lib/api";
import type { Booking } from "@/lib/types";
import { useApi } from "@/lib/use-api";
import { timeIn, zonedTime } from "@/lib/when";

interface Hours { weekday: number; opens: string; closes: string }
interface TimeOff { id: string; starts_at: string; ends_at: string; reason: string | null }
interface Member { user_id: string; name: string; role: string; hours: Hours[] | null; time_off: TimeOff[] }

const hhmm = (h: Hours[]) => h.map((x) => ({ ...x, opens: x.opens.slice(0, 5), closes: x.closes.slice(0, 5) }));

/** Bookings › Team: each person's working hours and time off (customers only book them when they're in). */
export function TeamAvailability({ businessId, timeZone, manager }: { businessId: string; timeZone: string; manager: boolean }) {
  const { data, error, reload } = useApi<Member[]>(`/businesses/${businessId}/availability`);
  const { me } = useMe();
  if (error) return <ErrorNote>{error}</ErrorNote>;
  if (!data) return <Card title="Availability"><Loading /></Card>;
  return (
    <Card title="Availability" description="When each person can be booked. Without their own hours, they work your business hours. Time off blocks bookings with them.">
      <div className="space-y-4">
        {data.map((m) => (
          <MemberRow key={m.user_id} businessId={businessId} timeZone={timeZone} m={m} canEdit={manager || me?.id === m.user_id} onChange={reload} />
        ))}
      </div>
    </Card>
  );
}

function fmt(iso: string, timeZone: string) {
  return `${new Date(iso).toLocaleDateString(undefined, { timeZone, weekday: "short", month: "short", day: "numeric" })} ${timeIn(iso, timeZone)}`;
}

function MemberRow({ businessId, timeZone, m, canEdit, onChange }: { businessId: string; timeZone: string; m: Member; canEdit: boolean; onChange: () => void }) {
  const base = `/businesses/${businessId}/availability/${m.user_id}`;
  const [editing, setEditing] = useState(false);
  const [own, setOwn] = useState(!!m.hours);
  const [hours, setHours] = useState<Hours[]>(m.hours ? hhmm(m.hours) : [0, 1, 2, 3, 4].map((weekday) => ({ weekday, opens: "09:00", closes: "17:00" })));
  const [adding, setAdding] = useState(false);
  const today = new Date().toLocaleDateString("en-CA", { timeZone });
  const [off, setOff] = useState({ from: today, fromTime: "09:00", to: today, toTime: "17:00", reason: "", allDay: true });
  const [conflicts, setConflicts] = useState<Booking[]>();
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);

  async function run(fn: () => Promise<void>) {
    setBusy(true);
    setError(undefined);
    try {
      await fn();
    } catch (e) {
      setError((e as Error).message);
    }
    setBusy(false);
  }

  const saveHours = () => run(async () => {
    await api(`${base}/hours`, { method: "PUT", body: JSON.stringify({ hours: own ? hours : null }) });
    setEditing(false);
    onChange();
  });

  const addOff = (e: FormEvent) => {
    e.preventDefault();
    run(async () => {
      const starts = zonedTime(off.from, off.allDay ? "00:00" : off.fromTime, timeZone);
      const ends = off.allDay ? zonedTime(new Date(new Date(`${off.to}T12:00:00Z`).getTime() + 86_400_000).toISOString().slice(0, 10), "00:00", timeZone)
        : zonedTime(off.to, off.toTime, timeZone);
      const r = await api<{ conflicts: Booking[] }>(`${base}/time-off`, { method: "POST", body: JSON.stringify({ starts_at: starts, ends_at: ends, reason: off.reason || null }) });
      setConflicts(r.conflicts);
      setAdding(false);
      onChange();
    });
  };

  return (
    <div className="rounded-xl p-4 ring-1 ring-slate-200">
      <div className="flex flex-wrap items-center gap-3">
        <p className="flex-1 font-semibold text-slate-900">{m.name} <span className="text-xs font-normal text-slate-500 capitalize">· {m.role}</span></p>
        {canEdit && !editing && <Button variant="secondary" className="!px-3 !py-1.5 !text-xs" onClick={() => setEditing(true)}>Working hours</Button>}
        {canEdit && !adding && <Button variant="secondary" className="!px-3 !py-1.5 !text-xs" onClick={() => setAdding(true)}>+ Time off</Button>}
      </div>
      <p className="mt-1 text-sm text-slate-600">
        {m.hours ? `Own hours: ${summary(m.hours)}` : "Works your business hours"}
      </p>

      {m.time_off.length > 0 && (
        <ul className="mt-2 space-y-1 text-sm">
          {m.time_off.map((t) => (
            <li key={t.id} className="flex items-center gap-2 rounded-lg bg-amber-50 px-3 py-1.5 text-amber-900">
              <span className="flex-1">🌴 {fmt(t.starts_at, timeZone)} – {fmt(t.ends_at, timeZone)}{t.reason ? ` · ${t.reason}` : ""}</span>
              {canEdit && <button disabled={busy} onClick={() => run(async () => { await api(`${base}/time-off/${t.id}`, { method: "DELETE" }); onChange(); })}
                className="text-xs font-semibold text-amber-700 hover:text-rose-700">Remove</button>}
            </li>
          ))}
        </ul>
      )}

      {conflicts && conflicts.length > 0 && (
        <div className="mt-3 rounded-lg bg-rose-50 p-3 text-sm text-rose-900 ring-1 ring-rose-200">
          <p className="font-semibold">{m.name} has {conflicts.length} {conflicts.length === 1 ? "booking" : "bookings"} during this time off. Move or cancel {conflicts.length === 1 ? "it" : "them"} on the Schedule:</p>
          <ul className="mt-1 list-disc pl-5">{conflicts.map((b) => <li key={b.id}>{fmt(b.starts_at, timeZone)} · {b.service_name} · {b.name}</li>)}</ul>
        </div>
      )}

      {editing && (
        <div className="mt-3 space-y-3 rounded-lg bg-slate-50 p-3">
          <div className="flex flex-col gap-2 text-sm sm:flex-row sm:gap-6">
            <label className="flex items-center gap-2"><input type="radio" checked={!own} onChange={() => setOwn(false)} /> Business hours</label>
            <label className="flex items-center gap-2"><input type="radio" checked={own} onChange={() => setOwn(true)} /> Their own hours</label>
          </div>
          {own && <div className="rounded-lg bg-white px-3 ring-1 ring-slate-200"><WeekHours hours={hours} setHours={setHours} /></div>}
          <div className="flex gap-2">
            <Button disabled={busy} onClick={saveHours} className="!px-3 !py-1.5 !text-xs">{busy ? "Saving…" : "Save hours"}</Button>
            <Button variant="secondary" onClick={() => setEditing(false)} className="!px-3 !py-1.5 !text-xs">Cancel</Button>
          </div>
        </div>
      )}

      {adding && (
        <form onSubmit={addOff} className="mt-3 space-y-3 rounded-lg bg-slate-50 p-3 text-sm">
          <label className="flex items-center gap-2"><input type="checkbox" checked={off.allDay} onChange={(e) => setOff({ ...off, allDay: e.target.checked })} /> Whole days</label>
          <div className="flex flex-wrap items-center gap-2">
            <span>From</span>
            <input type="date" required value={off.from} min={today} onChange={(e) => setOff({ ...off, from: e.target.value, to: off.to < e.target.value ? e.target.value : off.to })} className="rounded-lg border-0 px-2 py-1 ring-1 ring-slate-300" />
            {!off.allDay && <input type="time" required value={off.fromTime} onChange={(e) => setOff({ ...off, fromTime: e.target.value })} className="rounded-lg border-0 px-2 py-1 ring-1 ring-slate-300" />}
            <span>to</span>
            <input type="date" required value={off.to} min={off.from} onChange={(e) => setOff({ ...off, to: e.target.value })} className="rounded-lg border-0 px-2 py-1 ring-1 ring-slate-300" />
            {!off.allDay && <input type="time" required value={off.toTime} onChange={(e) => setOff({ ...off, toTime: e.target.value })} className="rounded-lg border-0 px-2 py-1 ring-1 ring-slate-300" />}
          </div>
          <input maxLength={120} value={off.reason} onChange={(e) => setOff({ ...off, reason: e.target.value })} placeholder="Reason (optional, only the team sees it)" className={`max-w-sm ${inputClass}`} />
          <div className="flex gap-2">
            <Button type="submit" disabled={busy} className="!px-3 !py-1.5 !text-xs">{busy ? "Adding…" : "Add time off"}</Button>
            <Button type="button" variant="secondary" onClick={() => setAdding(false)} className="!px-3 !py-1.5 !text-xs">Cancel</Button>
          </div>
        </form>
      )}
      <div className="mt-2"><ErrorNote>{error}</ErrorNote></div>
    </div>
  );
}

const DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
function summary(hours: Hours[]) {
  return DAYS.map((d, i) => {
    const day = hours.filter((h) => h.weekday === i);
    return day.length ? `${d} ${day.map((h) => `${h.opens.slice(0, 5)}–${h.closes.slice(0, 5)}`).join(", ")}` : null;
  }).filter(Boolean).join(" · ");
}
