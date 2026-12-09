"use client";

import { useEffect, useState, type FormEvent } from "react";
import type { Service } from "@/components/bookings/types";
import { Button, ErrorNote, inputClass } from "@/components/ui";
import { api } from "@/lib/api";
import { money } from "@/lib/money";
import type { Booking } from "@/lib/types";
import { useApi } from "@/lib/use-api";
import { calendarDay, timeIn } from "@/lib/when";

interface FreeTime { start: string; staff_ids: string[]; seats_left: number | null }
interface Person { email: string; name: string; phone: string | null }
interface Member { user_id: string; name: string }

/** The team books for a customer (a phone call, a regular at the desk): once, or repeating. */
export function NewBooking({ businessId, timeZone, day, onBooked, onClose }: {
  businessId: string; timeZone: string; day: string; onBooked: (created: Booking[], skipped: { start: string; reason: string }[]) => void; onClose: () => void;
}) {
  const { data: services } = useApi<Service[]>(`/businesses/${businessId}/services`);
  const { data: team } = useApi<Member[]>(`/businesses/${businessId}/availability`);
  const bookable = (services ?? []).filter((s) => s.active);
  const [serviceId, setServiceId] = useState<string>();
  const service = bookable.find((s) => s.id === serviceId) ?? bookable[0];
  const [date, setDate] = useState(day);
  const [found, setFound] = useState<{ key: string; times: FreeTime[] }>();
  const [start, setStart] = useState<string>();
  const [staff, setStaff] = useState("");
  const [party, setParty] = useState(1);
  const [who, setWho] = useState({ name: "", email: "", phone: "" });
  const [matches, setMatches] = useState<Person[]>([]);
  const [notes, setNotes] = useState("");
  const [notify, setNotify] = useState(true);
  const [repeat, setRepeat] = useState({ on: false, every: 1, times: 4 });
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);
  const key = `${service?.id}|${date}`;

  useEffect(() => {
    if (!service) return;
    let stale = false;
    api<FreeTime[]>(`/businesses/${businessId}/services/${service.id}/times?date=${date}`).then(
      (times) => { if (!stale) setFound({ key: `${service.id}|${date}`, times }); },
      (e: Error) => { if (!stale) setError(e.message); },
    );
    return () => { stale = true; };
  }, [businessId, service, date]);

  // Suggest people from the Customer book as the name or email is typed.
  useEffect(() => {
    const q = (who.email || who.name).trim();
    if (q.length < 2) return;
    let stale = false;
    const t = setTimeout(() => {
      api<{ people: Person[] }>(`/businesses/${businessId}/people?q=${encodeURIComponent(q)}&limit=5`).then((r) => { if (!stale) setMatches(r.people); }, () => {});
    }, 250);
    return () => { stale = true; clearTimeout(t); };
  }, [businessId, who.name, who.email]);

  const times = found?.key === key ? found.times : undefined;
  const chosen = times?.find((t) => t.start === start);
  const group = (service?.capacity ?? 1) > 1;
  const names = new Map((team ?? []).map((m) => [m.user_id, m.name]));

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!service || !start) return;
    setBusy(true);
    setError(undefined);
    try {
      const r = await api<{ created: Booking[]; skipped: { start: string; reason: string }[] }>(`/businesses/${businessId}/bookings`, {
        method: "POST",
        body: JSON.stringify({
          service_id: service.id, start, staff_id: !group && staff ? staff : null, party_size: group ? party : 1,
          name: who.name, email: who.email || null, phone: who.phone || null, notes: notes || null, notify,
          repeat: repeat.on ? { every_weeks: repeat.every, times: repeat.times } : null,
        }),
      });
      onBooked(r.created, r.skipped);
    } catch (err) {
      setError((err as Error).message);
      setBusy(false);
    }
  }

  if (services && bookable.length === 0) return <p className="p-5 text-sm text-slate-500">Add a service first (Services tab).</p>;
  const label = "block text-sm font-medium text-slate-700";
  return (
    <form onSubmit={submit} className="space-y-4 border-b border-slate-100 bg-slate-50/70 p-5">
      <div className="flex items-center justify-between">
        <p className="font-semibold text-slate-900">New booking</p>
        <button type="button" onClick={onClose} className="text-sm text-slate-500 hover:text-slate-800">Close</button>
      </div>
      <div className="grid gap-4 sm:grid-cols-3">
        <label className={label}>Service
          <select value={service?.id ?? ""} onChange={(e) => { setServiceId(e.target.value); setStart(undefined); }} className={`mt-1 ${inputClass}`}>
            {bookable.map((s) => <option key={s.id} value={s.id}>{s.name}{s.price_cents ? ` · ${money(s.price_cents)}` : ""}</option>)}
          </select>
        </label>
        <label className={label}>Day
          <input type="date" required value={date} onChange={(e) => { if (e.target.value) { setDate(e.target.value); setStart(undefined); } }} className={`mt-1 ${inputClass}`} />
        </label>
        {group ? (
          <label className={label}>People
            <input type="number" min={1} max={chosen?.seats_left ?? service?.capacity ?? 1} value={party} onChange={(e) => setParty(Number(e.target.value) || 1)} className={`mt-1 ${inputClass}`} />
          </label>
        ) : (
          <label className={label}>With
            <select value={staff} onChange={(e) => { setStaff(e.target.value); setStart(undefined); }} className={`mt-1 ${inputClass}`}>
              <option value="">Anyone free</option>
              {(team ?? []).map((m) => <option key={m.user_id} value={m.user_id}>{m.name}</option>)}
            </select>
          </label>
        )}
      </div>

      <div>
        <p className={label}>Time on {calendarDay(date, "long")}</p>
        {!times ? <p className="mt-1 text-sm text-slate-500">Finding free times…</p> : (() => {
          const shown = times.filter((t) => group || !staff || t.staff_ids.includes(staff));
          return shown.length === 0 ? <p className="mt-1 text-sm text-slate-500">Nothing free that day{staff ? ` with ${names.get(staff)}` : ""}.</p> : (
            <div className="mt-1 flex flex-wrap gap-2">
              {shown.map((t) => (
                <button key={t.start} type="button" onClick={() => setStart(t.start)}
                  className={`rounded-lg px-3 py-1.5 text-sm font-medium ring-1 ${start === t.start ? "bg-indigo-600 text-white ring-indigo-600" : "bg-white text-slate-700 ring-slate-300 hover:ring-slate-500"}`}>
                  {timeIn(t.start, timeZone)}{group && t.seats_left !== null ? <span className="ml-1 text-xs opacity-70">({t.seats_left})</span> : null}
                </button>
              ))}
            </div>
          );
        })()}
      </div>

      <div className="relative grid gap-4 sm:grid-cols-3">
        <label className={label}>Customer name
          <input required maxLength={120} value={who.name} onChange={(e) => setWho({ ...who, name: e.target.value })} autoComplete="off" className={`mt-1 ${inputClass}`} />
        </label>
        <label className={label}>Email (optional)
          <input type="email" maxLength={320} value={who.email} onChange={(e) => setWho({ ...who, email: e.target.value })} autoComplete="off" className={`mt-1 ${inputClass}`} />
        </label>
        <label className={label}>Phone (optional)
          <input type="tel" maxLength={40} value={who.phone} onChange={(e) => setWho({ ...who, phone: e.target.value })} className={`mt-1 ${inputClass}`} />
        </label>
        {matches.length > 0 && (who.name || who.email) && !matches.some((m) => m.email === who.email) && (
          <div className="sm:col-span-3">
            <p className="text-xs text-slate-500">From your Customer book:</p>
            <div className="mt-1 flex flex-wrap gap-2">
              {matches.map((m) => (
                <button key={m.email} type="button" onClick={() => { setWho({ name: m.name, email: m.email, phone: m.phone ?? "" }); setMatches([]); }}
                  className="rounded-full bg-white px-3 py-1 text-xs font-medium text-slate-700 ring-1 ring-slate-300 hover:ring-indigo-400">
                  {m.name} · {m.email}
                </button>
              ))}
            </div>
          </div>
        )}
      </div>
      <input maxLength={1000} value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Notes (optional)" className={inputClass} />

      <div className="flex flex-wrap items-center gap-x-6 gap-y-2 text-sm text-slate-700">
        <label className="flex items-center gap-2"><input type="checkbox" checked={repeat.on} onChange={(e) => setRepeat({ ...repeat, on: e.target.checked })} /> Repeat</label>
        {repeat.on && (
          <span className="flex items-center gap-2">
            every
            <select value={repeat.every} onChange={(e) => setRepeat({ ...repeat, every: Number(e.target.value) })} className="rounded-lg border-0 px-2 py-1 ring-1 ring-slate-300">
              <option value={1}>week</option><option value={2}>2 weeks</option><option value={3}>3 weeks</option><option value={4}>4 weeks</option>
            </select>
            ,
            <input type="number" min={2} max={26} value={repeat.times} onChange={(e) => setRepeat({ ...repeat, times: Math.min(26, Math.max(2, Number(e.target.value) || 2)) })}
              className="w-16 rounded-lg border-0 px-2 py-1 ring-1 ring-slate-300" /> times in all
          </span>
        )}
        {who.email && <label className="flex items-center gap-2"><input type="checkbox" checked={notify} onChange={(e) => setNotify(e.target.checked)} /> Email them a confirmation</label>}
      </div>

      <ErrorNote>{error}</ErrorNote>
      <Button type="submit" disabled={busy || !start || !who.name.trim()}>
        {busy ? "Booking…" : !start ? "Pick a time" : `Book ${timeIn(start, timeZone)}${repeat.on ? ` (${repeat.times} times)` : ""}`}
      </Button>
      {service && service.pay_mode !== "visit" && <p className="text-xs text-slate-500">Bookings made here are paid at the visit.</p>}
    </form>
  );
}
