"use client";

import { useState } from "react";
import { ErrorNote, Loading, inputClass } from "@/components/ui";
import { elapsed, hours, timeOfDay, useMyClock, useNow } from "@/lib/clock";

export function PunchCard({ businessId }: { businessId: string }) {
  const { clock, error, punch } = useMyClock(businessId);
  const now = useNow();
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [punchError, setPunchError] = useState<string>();

  if (error) return <ErrorNote>{error}</ErrorNote>;
  if (!clock) return <Loading />;
  const open = clock.open_entry;

  async function go() {
    setBusy(true);
    setPunchError(undefined);
    try {
      await punch(open ? "out" : "in", note);
      setNote("");
    } catch (e) {
      setPunchError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  // The open shift keeps counting toward today and this week as the timer runs.
  const running = open ? Math.floor((now - new Date(open.clock_in).getTime()) / 60000) - open.minutes : 0;

  return (
    <section className="grid gap-6 rounded-xl bg-white p-6 shadow-sm ring-1 ring-slate-200 md:grid-cols-[1fr_auto]">
      <div>
        <p className="text-sm font-medium text-slate-500">{open ? "You're on the clock" : "You're off the clock"}</p>
        <p className={`mt-1 font-mono text-5xl font-semibold tabular-nums ${open ? "text-green-700" : "text-slate-300"}`}>
          {open ? elapsed(open.clock_in, now) : "0:00:00"}
        </p>
        <p className="mt-2 text-sm text-slate-500">
          {open ? `Punched in at ${timeOfDay(open.clock_in)}` : "Punch in when your shift starts."}
        </p>
        <div className="mt-5 flex flex-wrap gap-6 text-sm">
          <p>
            <span className="block text-slate-500">Today</span>
            <span className="text-lg font-semibold text-slate-900">{hours(clock.today_minutes + running)}</span>
          </p>
          <p>
            <span className="block text-slate-500">This week</span>
            <span className="text-lg font-semibold text-slate-900">{hours(clock.week_minutes + running)}</span>
          </p>
        </div>
      </div>
      <div className="flex w-full flex-col justify-center gap-3 md:w-64">
        <input
          value={note}
          onChange={(e) => setNote(e.target.value)}
          maxLength={300}
          placeholder={open ? "Note (optional), e.g. closed register" : "Note (optional), e.g. covering for Ana"}
          aria-label="Note for this punch"
          className={inputClass}
        />
        <button
          onClick={go}
          disabled={busy}
          className={`rounded-xl px-6 py-4 text-lg font-semibold text-white shadow-sm disabled:opacity-50 ${
            open ? "bg-red-600 hover:bg-red-500" : "bg-green-600 hover:bg-green-500"
          }`}
        >
          {busy ? "One moment…" : open ? "Punch out" : "Punch in"}
        </button>
        <ErrorNote>{punchError}</ErrorNote>
      </div>
    </section>
  );
}
