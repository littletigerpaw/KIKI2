"use client";

import Link from "next/link";
import { useState, useSyncExternalStore } from "react";
import { useMe } from "@/components/me-context";
import { ErrorNote } from "@/components/ui";
import { useApi } from "@/lib/use-api";
import { timeIn } from "@/lib/when";

interface AgendaItem { at: string; kind: string; title: string; detail: string; page: string; done: boolean }
interface Count { label: string; value: number; page: string; attention: boolean }
interface Today { day: string; timezone: string; counts: Count[]; agenda: AgendaItem[] }
interface Step { key: string; label: string; hint: string; done: boolean; page: string; optional: boolean }

const KIND: Record<string, [string, string]> = {
  appointment: ["Appointment", "bg-indigo-50 text-indigo-700 ring-indigo-200"],
  class: ["Class", "bg-violet-50 text-violet-700 ring-violet-200"],
  table: ["Table", "bg-amber-50 text-amber-800 ring-amber-200"],
  event: ["Event", "bg-pink-50 text-pink-700 ring-pink-200"],
  tour: ["Tour", "bg-sky-50 text-sky-700 ring-sky-200"],
  pickup: ["Pickup", "bg-emerald-50 text-emerald-700 ring-emerald-200"],
  return: ["Return", "bg-teal-50 text-teal-700 ring-teal-200"],
  food: ["Order", "bg-orange-50 text-orange-700 ring-orange-200"],
};

const subscribe = (tick: () => void) => {
  const id = setInterval(tick, 30_000);
  return () => clearInterval(id);
};
/** The current minute (ticking), or null while rendering on the server. */
const useMinute = () => useSyncExternalStore(subscribe, () => Math.floor(Date.now() / 60_000), () => null);

const href = (businessId: string, page: string) => (page ? `/dashboard/${businessId}/${page}` : `/dashboard/${businessId}`);

/** "Good morning, Ana" with today's date in the business's time zone. */
export function Greeting({ timeZone }: { timeZone: string }) {
  const { me } = useMe();
  const minute = useMinute();
  const at = minute === null ? null : new Date(minute * 60_000);
  const hour = at ? Number(at.toLocaleString("en-US", { timeZone, hour: "numeric", hourCycle: "h23" })) : 12;
  const part = hour < 12 ? "Good morning" : hour < 18 ? "Good afternoon" : "Good evening";
  const name = me?.display_name?.split(" ")[0];
  return (
    <div>
      <h1 className="text-2xl font-semibold tracking-tight text-slate-900">{at ? `${part}${name ? `, ${name}` : ""}` : `Welcome${name ? `, ${name}` : ""}`}</h1>
      {at && <p className="mt-1 text-sm text-slate-500">{at.toLocaleDateString(undefined, { timeZone, weekday: "long", month: "long", day: "numeric" })}</p>}
    </div>
  );
}

/** What's left to set up, with progress. Hidden once everything that matters is done. */
export function SetupChecklist({ businessId }: { businessId: string }) {
  const { data: steps, error } = useApi<Step[]>(`/businesses/${businessId}/setup`);
  const [open, setOpen] = useState(true);
  if (error) return <ErrorNote>{error}</ErrorNote>;
  if (!steps) return null;
  const required = steps.filter((s) => !s.optional);
  const done = required.filter((s) => s.done).length;
  if (done === required.length) return null;
  const pct = Math.round((done / required.length) * 100);
  const next = steps.find((s) => !s.done);

  return (
    <section className="overflow-hidden rounded-xl bg-white shadow-sm ring-1 ring-slate-200">
      <div className="flex flex-wrap items-center gap-4 bg-gradient-to-r from-indigo-600 to-violet-600 px-6 py-5 text-white">
        <div className="min-w-0 flex-1">
          <h2 className="font-semibold">Get your business ready</h2>
          <p className="mt-0.5 text-sm text-indigo-100">{done} of {required.length} done{next ? ` · Next: ${next.label.toLowerCase()}` : ""}</p>
        </div>
        <div className="flex items-center gap-3">
          <div className="h-2 w-40 overflow-hidden rounded-full bg-white/25" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}>
            <div className="h-full rounded-full bg-white transition-all" style={{ width: `${pct}%` }} />
          </div>
          <span className="text-sm font-semibold tabular-nums">{pct}%</span>
          <button onClick={() => setOpen(!open)} className="rounded-md px-2 py-1 text-sm text-indigo-100 hover:bg-white/10 hover:text-white" aria-expanded={open}>
            {open ? "Hide" : "Show"}
          </button>
        </div>
      </div>
      {open && (
        <ol className="divide-y divide-slate-100">
          {steps.map((s) => (
            <li key={s.key} className="flex items-center gap-4 px-6 py-3.5">
              <span className={`flex size-6 shrink-0 items-center justify-center rounded-full text-xs font-bold ${s.done ? "bg-emerald-500 text-white" : "ring-2 ring-slate-300 text-transparent"}`} aria-hidden>
                ✓
              </span>
              <div className="min-w-0 flex-1">
                <p className={`text-sm font-medium ${s.done ? "text-slate-400 line-through" : "text-slate-900"}`}>
                  {s.label}{s.optional && <span className="ml-2 text-xs font-normal text-slate-400">optional</span>}
                </p>
                {s.hint && !s.done && <p className="text-xs text-slate-500">{s.hint}</p>}
              </div>
              {!s.done && (
                <Link href={s.page ? href(businessId, s.page) : `#${s.key}`}
                  className={`shrink-0 rounded-lg px-3 py-1.5 text-sm font-semibold ${s === next ? "bg-indigo-600 text-white hover:bg-indigo-500" : "text-indigo-600 hover:bg-indigo-50"}`}>
                  {s === next ? "Start →" : "Go →"}
                </Link>
              )}
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}

/** Live counts and today's agenda across every module, with a "now" line. */
export function TodayPanel({ businessId }: { businessId: string }) {
  const { data: today, error } = useApi<Today>(`/businesses/${businessId}/today`);
  const minute = useMinute();
  if (error) return <ErrorNote>{error}</ErrorNote>;
  if (!today) return <div className="h-40 animate-pulse rounded-xl bg-slate-100" />;
  const now = minute === null ? null : minute * 60_000;
  const nowIndex = now === null ? -1 : today.agenda.findIndex((a) => new Date(a.at).getTime() > now);

  return (
    <div className="space-y-4">
      {today.counts.length > 0 && (
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          {today.counts.map((c) => (
            <Link key={c.label} href={href(businessId, c.page)}
              className={`group rounded-xl p-4 ring-1 transition hover:shadow-sm ${c.attention ? "bg-amber-50 ring-amber-200 hover:ring-amber-300" : "bg-white ring-slate-200 hover:ring-slate-300"}`}>
              <p className={`text-xs font-medium ${c.attention ? "text-amber-800" : "text-slate-500"}`}>{c.label}</p>
              <p className="mt-1 flex items-baseline gap-2">
                <span className="text-2xl font-semibold tracking-tight text-slate-900 tabular-nums">{c.value}</span>
                {c.attention && <span className="size-2 rounded-full bg-amber-500" aria-label="Needs attention" />}
              </p>
            </Link>
          ))}
        </div>
      )}

      <section className="rounded-xl bg-white shadow-sm ring-1 ring-slate-200">
        <div className="flex items-center justify-between border-b border-slate-100 px-6 py-4">
          <h2 className="font-semibold text-slate-900">Today</h2>
          <span className="text-xs text-slate-500">{today.agenda.length} {today.agenda.length === 1 ? "thing" : "things"} on</span>
        </div>
        {today.agenda.length === 0 ? (
          <div className="px-6 py-12 text-center">
            <p className="text-3xl">☀️</p>
            <p className="mt-2 text-sm font-medium text-slate-700">Nothing on the schedule today</p>
            <p className="text-xs text-slate-500">Bookings, classes, event dates, rentals and scheduled orders show up here.</p>
          </div>
        ) : (
          <ol className="relative px-6 py-2">
            {today.agenda.map((a, i) => {
              const [label, tone] = KIND[a.kind] ?? [a.kind, "bg-slate-50 text-slate-700 ring-slate-200"];
              const past = now !== null && new Date(a.at).getTime() <= now;
              return (
                <li key={`${a.at}${a.title}${i}`}>
                  {i === nowIndex && <NowLine timeZone={today.timezone} at={now!} />}
                  <Link href={href(businessId, a.page)} className="-mx-3 flex items-center gap-4 rounded-lg px-3 py-2.5 hover:bg-slate-50">
                    <span className={`w-16 shrink-0 text-sm font-semibold tabular-nums ${past ? "text-slate-400" : "text-slate-900"}`}>{timeIn(a.at, today.timezone)}</span>
                    <span className={`w-24 shrink-0 rounded-md px-2 py-0.5 text-center text-[11px] font-semibold ring-1 ${tone}`}>{label}</span>
                    <span className="min-w-0 flex-1">
                      <span className={`block truncate text-sm font-medium ${a.done ? "text-slate-400" : "text-slate-900"}`}>{a.title}</span>
                      <span className="block truncate text-xs text-slate-500">{a.detail}</span>
                    </span>
                    {a.done && <span className="text-xs font-semibold text-emerald-600">✓</span>}
                  </Link>
                </li>
              );
            })}
            {nowIndex === -1 && now !== null && <NowLine timeZone={today.timezone} at={now} />}
          </ol>
        )}
      </section>
    </div>
  );
}

function NowLine({ timeZone, at }: { timeZone: string; at: number }) {
  return (
    <div className="my-1 flex items-center gap-2" aria-label="Now">
      <span className="w-16 text-[11px] font-bold text-rose-600 tabular-nums">{timeIn(new Date(at).toISOString(), timeZone)}</span>
      <span className="size-2 rounded-full bg-rose-500" />
      <span className="h-px flex-1 bg-rose-300" />
    </div>
  );
}
