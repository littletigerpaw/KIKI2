"use client";

import { useMemo, useState } from "react";
import type { Departure } from "@/lib/types";
import { timeIn } from "@/lib/when";

const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const FEW = 5;

/** "2026-12-05" for an instant, in the business's time zone. */
export const dayOf = (iso: string, timeZone: string) => new Intl.DateTimeFormat("en-CA", { timeZone }).format(new Date(iso));

function shiftMonth(ym: string, by: number) {
  const [y, m] = ym.split("-").map(Number);
  const d = new Date(Date.UTC(y, m - 1 + by, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
}

/**
 * A month calendar of departures: open days show how many seats are left, nearly full days
 * are marked, sold-out days are greyed out. Choosing a day lists its times with seats left.
 */
export function LiveCalendar({
  departures,
  timeZone,
  selectedId,
  onSelect,
  waitlist = false,
}: {
  departures: Departure[];
  timeZone: string;
  selectedId?: string;
  onSelect: (id: string) => void;
  waitlist?: boolean; // sold-out times can be chosen, to join their waitlist
}) {
  const byDay = useMemo(() => {
    const map = new Map<string, Departure[]>();
    for (const d of departures) {
      const key = dayOf(d.starts_at, timeZone);
      map.set(key, [...(map.get(key) ?? []), d]);
    }
    return map;
  }, [departures, timeZone]);

  const selected = departures.find((d) => d.id === selectedId);
  const firstOpen = departures.find((d) => d.left > 0);
  const [day, setDay] = useState(() => (selected ? dayOf(selected.starts_at, timeZone) : firstOpen ? dayOf(firstOpen.starts_at, timeZone) : undefined));
  const [month, setMonth] = useState(() => (day ?? dayOf(new Date().toISOString(), timeZone)).slice(0, 7));
  const today = dayOf(new Date().toISOString(), timeZone);

  const [y, m] = month.split("-").map(Number);
  const firstWeekday = new Date(Date.UTC(y, m - 1, 1)).getUTCDay();
  const daysInMonth = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const cells: (string | null)[] = [
    ...Array<null>(firstWeekday).fill(null),
    ...Array.from({ length: daysInMonth }, (_, i) => `${month}-${String(i + 1).padStart(2, "0")}`),
  ];
  const months = [...new Set(departures.map((d) => dayOf(d.starts_at, timeZone).slice(0, 7)))].sort();
  const title = new Date(Date.UTC(y, m - 1, 15)).toLocaleDateString(undefined, { month: "long", year: "numeric", timeZone: "UTC" });
  const times = day ? (byDay.get(day) ?? []) : [];

  function pick(date: string) {
    setDay(date);
    const list = byDay.get(date) ?? [];
    const open = list.find((d) => d.left > 0) ?? (waitlist ? list[0] : undefined);
    if (open) onSelect(open.id);
  }

  return (
    <div className="space-y-4">
      <div>
        <div className="flex items-center justify-between">
          <button type="button" aria-label="Previous month" disabled={!months.length || month <= months[0]} onClick={() => setMonth(shiftMonth(month, -1))} className="size-8 rounded-lg text-slate-600 hover:bg-slate-100 disabled:opacity-30">‹</button>
          <p className="text-sm font-semibold text-slate-900">{title}</p>
          <button type="button" aria-label="Next month" disabled={!months.length || month >= months[months.length - 1]} onClick={() => setMonth(shiftMonth(month, 1))} className="size-8 rounded-lg text-slate-600 hover:bg-slate-100 disabled:opacity-30">›</button>
        </div>
        <div className="mt-2 grid grid-cols-7 gap-1 text-center text-[11px] text-slate-400">
          {WEEKDAYS.map((w) => <span key={w}>{w}</span>)}
        </div>
        <div className="mt-1 grid grid-cols-7 gap-1">
          {cells.map((date, i) => {
            if (!date) return <span key={`blank-${i}`} />;
            const list = byDay.get(date) ?? [];
            const left = list.reduce((n, d) => n + d.left, 0);
            const has = list.length > 0;
            const soldOut = has && left === 0;
            const few = !soldOut && left <= FEW;
            const isSel = date === day;
            const label = `${date}: ${!has ? "no departures" : soldOut ? "sold out" : `${left} seats left`}`;
            return (
              <button
                key={date}
                type="button"
                aria-label={label}
                aria-pressed={isSel}
                disabled={!has || date < today}
                onClick={() => pick(date)}
                className={`flex h-12 flex-col items-center justify-center rounded-lg text-sm transition ${
                  isSel
                    ? "bg-[var(--store)] text-white"
                    : soldOut
                      ? "bg-slate-50 text-slate-300 line-through"
                      : has
                        ? "bg-green-50 font-semibold text-slate-900 ring-1 ring-green-200 hover:ring-green-400"
                        : "text-slate-300"
                }`}
              >
                {Number(date.slice(8))}
                {has && !soldOut && (
                  <span className={`text-[10px] font-medium no-underline ${isSel ? "text-white/90" : few ? "text-amber-600" : "text-green-700"}`}>
                    {few ? `${left} left` : `${left}`}
                  </span>
                )}
                {soldOut && <span className="text-[10px] no-underline">full</span>}
              </button>
            );
          })}
        </div>
        <p className="mt-2 flex flex-wrap gap-3 text-[11px] text-slate-500">
          <span className="flex items-center gap-1"><span className="size-2 rounded-full bg-green-500" />Seats available</span>
          <span className="flex items-center gap-1"><span className="size-2 rounded-full bg-amber-500" />{FEW} or fewer left</span>
          <span className="flex items-center gap-1"><span className="size-2 rounded-full bg-slate-300" />Sold out</span>
        </p>
      </div>

      {day && (
        <div>
          <p className="text-sm font-semibold text-slate-900">
            {new Date(`${day}T12:00:00Z`).toLocaleDateString(undefined, { weekday: "long", month: "long", day: "numeric", timeZone: "UTC" })}
          </p>
          <div className="mt-2 grid grid-cols-2 gap-2">
            {times.map((d) => {
              const isSel = d.id === selectedId;
              return (
                <button
                  key={d.id}
                  type="button"
                  disabled={d.left === 0 && !waitlist}
                  aria-pressed={isSel}
                  onClick={() => onSelect(d.id)}
                  className={`flex items-center justify-between rounded-lg px-3 py-2 text-sm ring-1 transition disabled:cursor-not-allowed ${
                    isSel ? "bg-slate-900 text-white ring-slate-900" : d.left === 0 ? "bg-slate-50 text-slate-400 ring-slate-200" : "ring-slate-300 hover:ring-slate-500"
                  }`}
                >
                  <span className="font-semibold">{timeIn(d.starts_at, timeZone)}</span>
                  <span className={`text-xs ${isSel ? "text-white/80" : d.left === 0 ? "" : d.left <= FEW ? "font-semibold text-amber-600" : "text-green-700"}`}>
                    {d.left === 0 ? (waitlist ? "Full · waitlist" : "Sold out") : d.left <= FEW ? `Only ${d.left} left` : `${d.left} seats`}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
