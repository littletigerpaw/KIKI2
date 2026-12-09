"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { Avatar } from "@/components/bookings/team-profiles";
import { ErrorNote, Loading } from "@/components/ui";
import { money } from "@/lib/money";
import { shopApi } from "@/lib/shop-api";
import { duration, timeIn } from "@/lib/when";

export interface ClassSession {
  service_id: string; name: string; description: string; starts_at: string; ends_at: string;
  instructor: { id: string; name: string; photo_url: string | null } | null;
  price_cents: number; capacity: number; status: "open" | "full" | "cancelled";
  spots_left: number | null; booked: number | null; checked_in?: number | null; waiting: number | null; cancel_reason: string | null;
}
export interface Week { timezone: string; waitlist: boolean; sessions: ClassSession[] }

/** "YYYY-MM-DD" for a date in the business's time zone. */
export const localDay = (d: Date, timeZone: string) => d.toLocaleDateString("en-CA", { timeZone });
export const addDays = (day: string, n: number) => {
  const d = new Date(`${day}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};
export const dayTitle = (day: string) =>
  new Date(`${day}T12:00:00Z`).toLocaleDateString(undefined, { weekday: "long", month: "short", day: "numeric", timeZone: "UTC" });

/** The store's Schedule page: this week's classes, day by day, with Book and waitlist buttons. */
export function ClassSchedule({ host, base }: { host: string; base: string }) {
  const [start, setStart] = useState<string>();
  const [week, setWeek] = useState<Week>();
  const [error, setError] = useState<string>();
  const [today, setToday] = useState<string>();

  useEffect(() => {
    let stale = false;
    shopApi<Week>(host, `/schedule?days=7${start ? `&start=${start}` : ""}`).then((w) => {
      if (stale) return;
      setWeek(w);
      if (!start) {
        const t = localDay(new Date(), w.timezone);
        setToday(t);
        setStart(t);
      }
    }, (e: Error) => setError(e.message));
    return () => {
      stale = true;
    };
  }, [host, start]);

  if (error) return <ErrorNote>{error}</ErrorNote>;
  if (!week || !start) return <Loading />;
  const days = Array.from({ length: 7 }, (_, i) => addDays(start, i));
  const byDay = new Map(days.map((d) => [d, week.sessions.filter((s) => localDay(new Date(s.starts_at), week.timezone) === d)]));

  return (
    <div>
      <div className="mb-6 flex items-center justify-between">
        <button onClick={() => setStart(addDays(start, -7))} disabled={!today || start <= today} className="rounded-lg px-3 py-1.5 text-sm font-medium ring-1 ring-slate-300 disabled:opacity-30">‹ Earlier</button>
        <p className="text-sm font-semibold text-slate-700">{dayTitle(days[0])} – {dayTitle(days[6])}</p>
        <button onClick={() => setStart(addDays(start, 7))} className="rounded-lg px-3 py-1.5 text-sm font-medium ring-1 ring-slate-300">Later ›</button>
      </div>
      <div className="space-y-8">
        {days.map((d) => (
          <section key={d}>
            <h2 className="border-b border-slate-200 pb-2 font-semibold text-slate-900">{d === today ? "Today" : dayTitle(d)}</h2>
            {(byDay.get(d) ?? []).length === 0 ? (
              <p className="py-3 text-sm text-slate-400">No classes</p>
            ) : (
              <ul className="divide-y divide-slate-100">
                {(byDay.get(d) ?? []).map((s) => (
                  <li key={`${s.service_id}${s.starts_at}`} className={`flex flex-wrap items-center gap-4 py-3 ${s.status === "cancelled" ? "opacity-60" : ""}`}>
                    <div className="w-20 shrink-0">
                      <p className="font-semibold text-slate-900">{timeIn(s.starts_at, week.timezone)}</p>
                      <p className="text-xs text-slate-500">{duration((new Date(s.ends_at).getTime() - new Date(s.starts_at).getTime()) / 60000)}</p>
                    </div>
                    <div className="flex min-w-0 flex-1 items-center gap-3">
                      {s.instructor && <Avatar src={s.instructor.photo_url} name={s.instructor.name} size="size-9" />}
                      <div className="min-w-0">
                        <p className={`font-medium text-slate-900 ${s.status === "cancelled" ? "line-through" : ""}`}>{s.name}</p>
                        <p className="truncate text-sm text-slate-500">
                          {s.instructor ? `with ${s.instructor.name}` : ""}
                          {s.status === "cancelled" ? `${s.instructor ? " · " : ""}Cancelled${s.cancel_reason ? `: ${s.cancel_reason}` : ""}` : ""}
                        </p>
                      </div>
                    </div>
                    {s.status === "open" && (
                      <div className="flex items-center gap-4">
                        <span className={`text-xs ${(s.spots_left ?? 0) <= 3 ? "font-semibold text-amber-600" : "text-slate-500"}`}>
                          {s.spots_left} {s.spots_left === 1 ? "spot" : "spots"} left
                        </span>
                        <Link href={`${base}/book/${s.service_id}?start=${encodeURIComponent(s.starts_at)}`}
                          className="rounded-lg bg-[var(--store)] px-4 py-2 text-sm font-semibold text-white hover:opacity-90">
                          Book{s.price_cents ? ` · ${money(s.price_cents)}` : ""}
                        </Link>
                      </div>
                    )}
                    {s.status === "full" && (
                      <div className="flex items-center gap-4">
                        <span className="text-xs font-semibold text-slate-500">Full</span>
                        {week.waitlist && (
                          <Link href={`${base}/book/${s.service_id}?start=${encodeURIComponent(s.starts_at)}`}
                            className="rounded-lg px-4 py-2 text-sm font-semibold text-slate-700 ring-1 ring-slate-300 hover:ring-slate-500">
                            Join waitlist
                          </Link>
                        )}
                      </div>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </section>
        ))}
      </div>
    </div>
  );
}
