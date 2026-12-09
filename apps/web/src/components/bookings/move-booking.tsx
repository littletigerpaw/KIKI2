"use client";

import { useEffect, useState } from "react";
import { ErrorNote } from "@/components/ui";
import type { Booking } from "@/lib/types";
import { timeIn } from "@/lib/when";

/** Pick a new day and time for a booking. `times(day)` loads the free start times for that day
 *  (the customer's store availability, or the team's own list); `move(start)` saves the change. */
export function MoveBooking({ booking, timeZone, times, move, onDone, onCancel, team = false }: {
  booking: Booking; timeZone: string; times: (day: string) => Promise<string[]>;
  move: (start: string, notify: boolean) => Promise<Booking>; onDone: (b: Booking) => void; onCancel: () => void; team?: boolean;
}) {
  const first = new Date(booking.starts_at).toLocaleDateString("en-CA", { timeZone });
  const [day, setDay] = useState(first);
  const [found, setFound] = useState<{ day: string; starts: string[] }>();
  const [chosen, setChosen] = useState<string>();
  const [notify, setNotify] = useState(true);
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);
  const today = new Date().toLocaleDateString("en-CA", { timeZone });

  useEffect(() => {
    let stale = false;
    times(day).then((starts) => { if (!stale) setFound({ day, starts }); }, (e: Error) => { if (!stale) setError(e.message); });
    return () => { stale = true; };
  }, [day, times]);

  const current = new Date(booking.starts_at).getTime();
  const options = found?.day === day ? found.starts.filter((s) => new Date(s).getTime() !== current) : undefined;

  async function save() {
    if (!chosen) return;
    setBusy(true);
    setError(undefined);
    try {
      onDone(await move(chosen, notify));
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  }

  return (
    <div className="mt-3 w-full space-y-3 rounded-xl bg-slate-50 p-4 ring-1 ring-slate-200">
      <div className="flex flex-wrap items-center gap-3">
        <p className="text-sm font-semibold text-slate-900">Move to</p>
        <input type="date" value={day} min={today} onChange={(e) => { if (e.target.value) { setDay(e.target.value); setChosen(undefined); } }}
          className="rounded-lg border-0 px-3 py-1.5 text-sm ring-1 ring-slate-300" />
      </div>
      {!options ? <p className="text-sm text-slate-500">Finding free times…</p> : options.length === 0 ? (
        <p className="text-sm text-slate-500">No free times that day. Try another.</p>
      ) : (
        <div className="flex flex-wrap gap-2">
          {options.map((s) => (
            <button key={s} type="button" onClick={() => setChosen(s)}
              className={`rounded-lg px-3 py-1.5 text-sm font-medium ring-1 ${chosen === s ? "bg-[var(--store,#4f46e5)] text-white ring-transparent" : "bg-white text-slate-700 ring-slate-300 hover:ring-slate-500"}`}>
              {timeIn(s, timeZone)}
            </button>
          ))}
        </div>
      )}
      {team && (
        <label className="flex items-center gap-2 text-sm text-slate-700">
          <input type="checkbox" checked={notify} onChange={(e) => setNotify(e.target.checked)} /> Email {booking.name.split(" ")[0]} the new time
        </label>
      )}
      <ErrorNote>{error}</ErrorNote>
      <div className="flex gap-2">
        <button type="button" onClick={save} disabled={!chosen || busy}
          className="rounded-lg bg-[var(--store,#4f46e5)] px-4 py-2 text-sm font-semibold text-white hover:opacity-90 disabled:opacity-40">
          {busy ? "Moving…" : chosen ? `Move to ${timeIn(chosen, timeZone)}` : "Pick a time"}
        </button>
        <button type="button" onClick={onCancel} className="rounded-lg px-4 py-2 text-sm font-semibold text-slate-600 ring-1 ring-slate-300 hover:bg-white">Keep it</button>
      </div>
    </div>
  );
}
