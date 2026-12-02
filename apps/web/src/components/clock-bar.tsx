"use client";

import Link from "next/link";
import { useState } from "react";
import { elapsed, timeOfDay, useMyClock, useNow } from "@/lib/clock";

/** "On the clock since 9:02 AM · 2:05:09 · Punch out", shown on every page of a business. */
export function ClockBar({ businessId }: { businessId: string }) {
  const { clock, punch } = useMyClock(businessId);
  const now = useNow();
  const [busy, setBusy] = useState(false);
  const open = clock?.open_entry;
  if (!open) return null;

  return (
    <div className="mb-6 flex flex-wrap items-center gap-3 rounded-xl bg-green-50 px-4 py-2.5 text-sm ring-1 ring-green-200">
      <span className="relative flex size-2.5" aria-hidden>
        <span className="absolute inline-flex size-full animate-ping rounded-full bg-green-400 opacity-75" />
        <span className="relative inline-flex size-2.5 rounded-full bg-green-600" />
      </span>
      <span className="text-green-900">
        On the clock since <strong>{timeOfDay(open.clock_in)}</strong>
        <span className="ml-2 font-mono tabular-nums">{elapsed(open.clock_in, now)}</span>
      </span>
      <Link href={`/dashboard/${businessId}/timeclock`} className="ml-auto text-green-800 hover:text-green-950">
        Time clock
      </Link>
      <button
        disabled={busy}
        onClick={async () => {
          setBusy(true);
          try {
            await punch("out");
          } finally {
            setBusy(false);
          }
        }}
        className="rounded-lg bg-green-700 px-3 py-1 font-semibold text-white hover:bg-green-800 disabled:opacity-50"
      >
        Punch out
      </button>
    </div>
  );
}
