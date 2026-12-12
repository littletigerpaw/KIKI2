"use client";

import { ProgressNotes } from "@/components/progress/progress-notes";
import { useState, type FormEvent } from "react";
import { useBusiness } from "@/components/business-context";
import { GuestLists } from "@/components/events/guest-lists";
import { Button, Card, ErrorNote, Loading, inputClass } from "@/components/ui";
import { api } from "@/lib/api";
import { money } from "@/lib/money";
import type { Departure, EventItem, TicketOrder, Tour } from "@/lib/types";
import { useApi } from "@/lib/use-api";
import { ask, confirmAction } from "@/lib/dialog";

const when = (iso: string) => new Date(iso).toLocaleString(undefined, { weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
const DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

/** A tour's departures or an event's dates: schedule them, change seats, cancel, and work the guest list. */
export function Departures({ businessId, tour, event, manager }: { businessId: string; tour?: Tour; event?: EventItem; manager: boolean }) {
  const [past, setPast] = useState(false);
  const parent = (tour ?? event)!;
  const w = event ? EVENT_WORDS : TOUR_WORDS;
  const path = event ? `/businesses/${businessId}/events/${event.id}/dates` : `/businesses/${businessId}/tours/${parent.id}/departures`;
  const { data: list, error, reload } = useApi<Departure[]>(`${path}?past=${past}`);
  const [adding, setAdding] = useState(false);
  const [openId, setOpenId] = useState<string>();
  const [guestsId, setGuestsId] = useState<string>();
  const { business } = useBusiness();
  const address = business.domains.find((d) => d.is_primary)?.hostname ?? business.domains[0]?.hostname ?? "";
  const [actionError, setActionError] = useState<string>();
  const isLive = tour?.booking_mode === "live";

  async function edit(d: Departure) {
    const seats = (await ask(`${w.Seats} for this ${w.one}`, { value: String(d.capacity) }));
    if (seats === null) return;
    const note = (await ask("Note for the team (e.g. Guide: Sam)", { value: d.note ?? "" }));
    try {
      await api(`/businesses/${businessId}/${event ? "event-dates" : "departures"}/${d.id}`, { method: "PATCH", body: JSON.stringify({ capacity: Number(seats), note: note || null }) });
      reload();
    } catch (e) {
      setActionError((e as Error).message);
    }
  }

  async function cancel(d: Departure) {
    if (!(await confirmAction(`Cancel the ${when(d.starts_at)} ${w.one}? ${d.sold} booked ${d.sold === 1 ? "person is" : "people are"} cancelled and emailed.`))) return;
    try {
      await api(`/businesses/${businessId}/sessions/${d.id}/cancel`, { method: "POST" });
      reload();
    } catch (e) {
      setActionError((e as Error).message);
    }
  }

  return (
    <Card
      title={w.Many}
      action={
        <div className="flex items-center gap-3">
          <label className="flex items-center gap-1.5 text-sm text-slate-600"><input type="checkbox" checked={past} onChange={(e) => setPast(e.target.checked)} /> Show past</label>
          {manager && !adding && !isLive && <Button onClick={() => setAdding(true)}>Add {w.many}</Button>}
        </div>
      }
    >
      {isLive && (
        <p className="mb-4 rounded-lg bg-green-50 px-3 py-2 text-sm text-green-800 ring-1 ring-green-200">
          Live: these times and seats come straight from {tour?.operator_name}&apos;s system, and bookings are made there automatically.
        </p>
      )}
      {adding && <AddDepartures path={path} words={w} onDone={() => { setAdding(false); reload(); }} />}
      <ErrorNote>{actionError}</ErrorNote>
      {error ? (
        <ErrorNote>{error}</ErrorNote>
      ) : !list ? (
        <Loading />
      ) : list.length === 0 ? (
        <p className="rounded-lg bg-slate-50 px-4 py-8 text-center text-sm text-slate-500">No {w.many} scheduled. Add one, or a repeating schedule.</p>
      ) : (
        <ul className="divide-y divide-slate-100">
          {list.map((d) => (
            <li key={d.id} className="py-3">
              <div className="flex flex-wrap items-center gap-4">
                <span className={`w-44 font-medium ${d.status === "cancelled" ? "text-slate-400 line-through" : "text-slate-900"}`}>{when(d.starts_at)}</span>
                <span className="flex-1 text-sm text-slate-600">
                  {isLive ? `${d.left} left at the operator · ${d.sold} booked by you` : `${d.sold}/${d.capacity} booked`}
                  <span className="mx-2 inline-block h-1.5 w-24 overflow-hidden rounded-full bg-slate-100 align-middle">
                    <span className="block h-full bg-indigo-500" style={{ width: `${Math.min(100, (d.sold / d.capacity) * 100)}%` }} />
                  </span>
                  {d.note && <span className="text-slate-400">{d.note}</span>}
                </span>
                {d.status === "cancelled" ? (
                  <span className="text-xs text-slate-400">Cancelled</span>
                ) : (
                  <span className="flex gap-3 text-sm font-medium">
                    <button onClick={() => setOpenId(openId === d.id ? undefined : d.id)} className="text-indigo-600">{openId === d.id ? "Hide list" : w.list}</button>
                    {event && <button onClick={() => setGuestsId(guestsId === d.id ? undefined : d.id)} className="text-indigo-600">{guestsId === d.id ? "Hide guest lists" : "Guest lists"}</button>}
                    {manager && !isLive && <button onClick={() => edit(d)} className="text-slate-500 hover:text-slate-800">{w.Seats}</button>}
                    {manager && !isLive && <button onClick={() => cancel(d)} className="text-slate-400 hover:text-red-600">Cancel</button>}
                  </span>
                )}
              </div>
              {openId === d.id && <Manifest businessId={businessId} sessionId={d.id} lessons={!!event && (event.course || event.category === "class" || event.category === "workshop")} />}
              {guestsId === d.id && <GuestLists businessId={businessId} sessionId={d.id} storeAddress={address} manager={manager} />}
            </li>
          ))}
        </ul>
      )}
      <p className="mt-3 text-xs text-slate-400">Tickets: {parent.ticket_types.map((t) => `${t.name} ${money(t.price_cents)}${t.capacity ? ` (max ${t.capacity})` : ""}`).join(" · ")}</p>
    </Card>
  );
}

const TOUR_WORDS = { one: "departure", many: "departures", Many: "Departures", Seats: "Seats", list: "Passenger list", note: "Guide: Sam" };
const EVENT_WORDS = { one: "date", many: "dates", Many: "Dates", Seats: "Tickets", list: "Ticket list", note: "Doors: Alex" };

function AddDepartures({ path, words: w, onDone }: { path: string; words: typeof TOUR_WORDS; onDone: () => void }) {
  const [mode, setMode] = useState<"one" | "repeat">("repeat");
  const [startsAt, setStartsAt] = useState("");
  const [first, setFirst] = useState("");
  const [last, setLast] = useState("");
  const [days, setDays] = useState<number[]>([5, 6]);
  const [times, setTimes] = useState("09:00");
  const [capacity, setCapacity] = useState("12");
  const [note, setNote] = useState("");
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);

  async function save(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(undefined);
    const body =
      mode === "one"
        ? { starts_at: new Date(startsAt).toISOString(), capacity: Number(capacity), note: note || null }
        : { first_day: first, last_day: last, weekdays: days, times: times.split(",").map((t) => t.trim()).filter(Boolean), capacity: Number(capacity), note: note || null };
    try {
      const created = await api<Departure[]>(path, { method: "POST", body: JSON.stringify(body) });
      if (created.length === 0) throw new Error(`Those ${w.many} already exist`);
      onDone();
    } catch (err) {
      setError((err as Error).message);
      setBusy(false);
    }
  }

  const label = "block text-sm font-medium text-slate-700";
  return (
    <form onSubmit={save} className="mb-5 space-y-4 rounded-lg bg-slate-50 p-4 ring-1 ring-slate-200">
      <div className="flex gap-4 text-sm">
        <label className="flex items-center gap-2"><input type="radio" checked={mode === "repeat"} onChange={() => setMode("repeat")} /> Repeating schedule</label>
        <label className="flex items-center gap-2"><input type="radio" checked={mode === "one"} onChange={() => setMode("one")} /> One {w.one}</label>
      </div>
      {mode === "one" ? (
        <label className={label}>Starts<input type="datetime-local" required value={startsAt} onChange={(e) => setStartsAt(e.target.value)} className={`mt-1 max-w-xs ${inputClass}`} /></label>
      ) : (
        <>
          <div className="grid gap-4 sm:grid-cols-3">
            <label className={label}>From<input type="date" required value={first} onChange={(e) => setFirst(e.target.value)} className={`mt-1 ${inputClass}`} /></label>
            <label className={label}>Until<input type="date" required value={last} onChange={(e) => setLast(e.target.value)} className={`mt-1 ${inputClass}`} /></label>
            <label className={label}>Times (comma separated)<input required value={times} onChange={(e) => setTimes(e.target.value)} placeholder="09:00, 14:00" className={`mt-1 ${inputClass}`} /></label>
          </div>
          <div className="flex flex-wrap gap-2">
            {DAYS.map((d, i) => (
              <label key={d} className={`cursor-pointer rounded-lg px-3 py-1.5 text-sm ring-1 ${days.includes(i) ? "bg-slate-900 text-white ring-slate-900" : "bg-white ring-slate-300"}`}>
                <input type="checkbox" className="sr-only" checked={days.includes(i)} onChange={(e) => setDays(e.target.checked ? [...days, i] : days.filter((x) => x !== i))} />
                {d}
              </label>
            ))}
          </div>
        </>
      )}
      <div className="grid gap-4 sm:grid-cols-2">
        <label className={label}>{w.Seats} per {w.one}<input type="number" min={1} required value={capacity} onChange={(e) => setCapacity(e.target.value)} className={`mt-1 ${inputClass}`} /></label>
        <label className={label}>Team note (optional)<input maxLength={300} value={note} onChange={(e) => setNote(e.target.value)} placeholder={w.note} className={`mt-1 ${inputClass}`} /></label>
      </div>
      <p className="text-xs text-slate-500">Times are in your business time zone (Hours &amp; rules tab). {w.Many} that already exist are skipped.</p>
      <ErrorNote>{error}</ErrorNote>
      <div className="flex gap-3">
        <Button type="submit" disabled={busy}>{busy ? "Adding…" : `Add ${w.many}`}</Button>
        <Button type="button" variant="secondary" onClick={onDone}>Cancel</Button>
      </div>
    </form>
  );
}

/** Who's booked on a departure, with one-tap check-in per ticket. */
export function Manifest({ businessId, sessionId, lessons = false }: { businessId: string; sessionId: string; lessons?: boolean }) {
  const { data: orders, reload } = useApi<TicketOrder[]>(`/businesses/${businessId}/sessions/${sessionId}/manifest`);
  const [error, setError] = useState<string>();
  if (!orders) return <Loading />;
  const confirmed = orders.filter((o) => o.status === "confirmed");
  const waiting = orders.filter((o) => o.status === "requested");
  const tickets = confirmed.flatMap((o) => o.tickets);

  async function toggle(code: string, undo: boolean) {
    setError(undefined);
    try {
      await api(`/businesses/${businessId}/tickets/check-in`, { method: "POST", body: JSON.stringify({ code, session_id: sessionId, undo }) });
      reload();
    } catch (e) {
      setError((e as Error).message);
    }
  }

  async function cancelOrder(o: TicketOrder) {
    if (!(await confirmAction(`Cancel ${o.name}'s booking (${o.quantity} tickets)? They'll be emailed.`))) return;
    await api(`/businesses/${businessId}/ticket-orders/${o.id}/cancel`, { method: "POST" });
    reload();
  }

  return (
    <div className="mt-3 rounded-lg bg-slate-50 p-3">
      <p className="mb-2 text-sm font-medium text-slate-700">
        {tickets.filter((t) => t.checked_in_at).length}/{tickets.length} checked in
      </p>
      <ErrorNote>{error}</ErrorNote>
      {waiting.length > 0 && (
        <p className="mb-2 rounded-md bg-amber-50 px-2 py-1 text-xs text-amber-800">
          {waiting.length} {waiting.length === 1 ? "request" : "requests"} waiting for confirmation ({waiting.map((o) => o.name).join(", ")}). See Requests.
        </p>
      )}
      {confirmed.length === 0 ? (
        <p className="text-sm text-slate-500">Nobody booked yet.</p>
      ) : (
        <ul className="space-y-3">
          {confirmed.map((o) => (
            <li key={o.id} className="rounded-md bg-white p-3 text-sm ring-1 ring-slate-200">
              <div className="flex flex-wrap justify-between gap-2">
                <span className="font-semibold text-slate-900">
                  #{o.number} {o.name}
                  {o.waivers_needed != null && (
                    <span className={`ml-2 rounded px-1.5 py-0.5 text-xs font-medium ${(o.waivers_signed ?? 0) >= o.waivers_needed ? "bg-green-50 text-green-700" : "bg-amber-50 text-amber-800"}`}>
                      Waivers {o.waivers_signed}/{o.waivers_needed}
                    </span>
                  )}
                </span>
                <span className="text-slate-500">
                  {o.phone ? <a href={`tel:${o.phone}`} className="text-indigo-600">{o.phone}</a> : o.email}
                  <button onClick={() => cancelOrder(o)} className="ml-3 text-xs text-slate-400 hover:text-red-600">Cancel booking</button>
                </span>
              </div>
              {o.notes && <p className="mt-1 text-xs font-medium text-amber-700">“{o.notes}”</p>}
              <div className="mt-2 flex flex-wrap gap-2">
                {o.tickets.map((t) => (
                  <button
                    key={t.id}
                    onClick={() => toggle(t.code, !!t.checked_in_at)}
                    className={`rounded-md px-2 py-1 font-mono text-xs ring-1 ${t.checked_in_at ? "bg-green-50 text-green-800 ring-green-200" : "bg-white ring-slate-300 hover:bg-slate-50"}`}
                    title={t.checked_in_at ? "Checked in. Click to undo." : "Click to check in"}
                  >
                    {t.checked_in_at ? "✓ " : ""}{t.type_name} · {t.code}
                  </button>
                ))}
              </div>
              {lessons && <ProgressNotes businessId={businessId} target={{ order_id: o.id }} />}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/** Check a ticket in by typing (or scanning into) its code. */
export function CheckInBox({ businessId }: { businessId: string }) {
  const [code, setCode] = useState("");
  const [result, setResult] = useState<{ ok: boolean; text: string }>();

  async function submit(e: FormEvent) {
    e.preventDefault();
    try {
      const r = await api<{ already: boolean; name: string; parent_name: string; ticket: { type_name: string }; starts_at: string; waivers_missing: number }>(
        `/businesses/${businessId}/tickets/check-in`,
        { method: "POST", body: JSON.stringify({ code }) },
      );
      const waiver = r.waivers_missing ? ` · ⚠️ ${r.waivers_missing} waiver${r.waivers_missing > 1 ? "s" : ""} not signed` : "";
      setResult({ ok: !r.already && !r.waivers_missing, text: `${r.already ? "Already checked in" : "Checked in"}: ${r.name} · ${r.ticket.type_name} · ${r.parent_name}, ${when(r.starts_at)}${waiver}` });
      setCode("");
    } catch (err) {
      setResult({ ok: false, text: (err as Error).message });
    }
  }

  return (
    <form onSubmit={submit} className="flex flex-wrap items-center gap-3 rounded-xl bg-white p-4 shadow-sm ring-1 ring-slate-200">
      <span className="text-sm font-semibold text-slate-900">Check in</span>
      <input value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} placeholder="Ticket code" aria-label="Ticket code" className={`w-40 font-mono uppercase ${inputClass}`} />
      <Button type="submit" disabled={code.trim().length < 4}>Check in</Button>
      {result && <span className={`text-sm font-medium ${result.ok ? "text-green-700" : "text-amber-700"}`}>{result.text}</span>}
    </form>
  );
}
