"use client";

import { useState } from "react";
import { addDays, dayTitle, localDay, type Week } from "@/components/classes/class-schedule";
import { ClassRoster } from "@/components/classes/class-roster";
import { Card, ErrorNote, Loading } from "@/components/ui";
import { api } from "@/lib/api";
import { useApi } from "@/lib/use-api";
import { timeIn } from "@/lib/when";
import { ask, confirmAction } from "@/lib/dialog";

/** The team's class timetable for a week: who's booked and checked in, the roster, cancel a session. */
export function TeamClasses({ businessId, timeZone, manager }: { businessId: string; timeZone: string; manager: boolean }) {
  const today = localDay(new Date(), timeZone);
  const [start, setStart] = useState(today);
  const { data: week, error, reload } = useApi<Week>(`/businesses/${businessId}/classes?start=${start}&days=7`);
  const [actionError, setActionError] = useState<string>();
  const [busy, setBusy] = useState(false);
  const [open, setOpen] = useState<string>();

  async function cancel(serviceId: string, name: string, startsAt: string, booked: number) {
    const reason = (await ask(`Cancel ${name} at ${timeIn(startsAt, timeZone)} on ${dayTitle(localDay(new Date(startsAt), timeZone))}?` +
        `${booked ? `\n\n${booked} ${booked === 1 ? "person is" : "people are"} booked: they'll be emailed and class pack credits go back.` : ""}` +
        "\n\nReason (optional, included in the email):"));
    if (reason === null) return;
    await run(() => api(`/businesses/${businessId}/classes/cancel`, { method: "POST", body: JSON.stringify({ service_id: serviceId, starts_at: startsAt, reason: reason || null }) }));
  }

  async function restore(serviceId: string, startsAt: string) {
    if (!(await confirmAction("Put this class back on the schedule? People who were booked need to book again."))) return;
    await run(() => api(`/businesses/${businessId}/classes/cancel?service_id=${serviceId}&starts_at=${encodeURIComponent(startsAt)}`, { method: "DELETE" }));
  }

  async function run(fn: () => Promise<unknown>) {
    setBusy(true);
    setActionError(undefined);
    try {
      await fn();
      reload();
    } catch (e) {
      setActionError((e as Error).message);
    }
    setBusy(false);
  }

  const days = Array.from({ length: 7 }, (_, i) => addDays(start, i));
  return (
    <Card
      title="Class timetable"
      description="Classes with weekly times (set them under Services). Open a class for its roster: check people in and add walk-ins. Cancel a single class if an instructor is out or for a holiday."
      action={
        <div className="flex gap-2 text-sm">
          <button onClick={() => setStart(addDays(start, -7))} disabled={start <= today} className="rounded-lg px-3 py-1.5 ring-1 ring-slate-300 disabled:opacity-30">‹</button>
          <button onClick={() => setStart(today)} className="rounded-lg px-3 py-1.5 ring-1 ring-slate-300">This week</button>
          <button onClick={() => setStart(addDays(start, 7))} className="rounded-lg px-3 py-1.5 ring-1 ring-slate-300">›</button>
        </div>
      }
    >
      <ErrorNote>{error ?? actionError}</ErrorNote>
      {!week ? <Loading /> : week.sessions.length === 0 ? (
        <p className="rounded-lg bg-slate-50 px-4 py-10 text-center text-sm text-slate-500">No timetabled classes this week. Give a class weekly times under Services.</p>
      ) : (
        <div className="space-y-6">
          {days.map((d) => {
            const list = week.sessions.filter((s) => localDay(new Date(s.starts_at), timeZone) === d);
            if (!list.length) return null;
            return (
              <section key={d}>
                <h3 className="text-sm font-semibold text-slate-900">{d === today ? "Today" : dayTitle(d)}</h3>
                <ul className="mt-2 divide-y divide-slate-100 rounded-lg ring-1 ring-slate-200">
                  {list.map((s) => {
                    const past = new Date(s.starts_at) <= new Date();
                    const key = `${s.service_id}${s.starts_at}`;
                    return (
                      <li key={key}>
                      <div className={`flex flex-wrap items-center gap-3 px-4 py-2.5 text-sm ${s.status === "cancelled" ? "bg-slate-50" : ""}`}>
                        <button onClick={() => setOpen(open === key ? undefined : key)} aria-expanded={open === key}
                          className="w-5 text-slate-400 hover:text-slate-700" title="Roster">{open === key ? "▾" : "▸"}</button>
                        <span className="w-16 font-semibold">{timeIn(s.starts_at, timeZone)}</span>
                        <span className="min-w-0 flex-1">
                          <button onClick={() => setOpen(open === key ? undefined : key)} className={`text-left hover:underline ${s.status === "cancelled" ? "text-slate-400 line-through" : "text-slate-900"}`}>{s.name}</button>
                          {s.instructor && <span className="text-slate-500"> · {s.instructor.name}</span>}
                          {s.status === "cancelled" && <span className="block text-xs text-red-600">Cancelled{s.cancel_reason ? `: ${s.cancel_reason}` : ""}</span>}
                        </span>
                        {s.status !== "cancelled" && (
                          <span className={`text-xs ${s.status === "full" ? "font-semibold text-amber-700" : "text-slate-600"}`}>
                            {s.booked} / {s.capacity} booked{s.checked_in ? ` · ${s.checked_in} here` : ""}{s.waiting ? ` · ${s.waiting} waiting` : ""}
                          </span>
                        )}
                        {manager && !past && (
                          s.status === "cancelled"
                            ? <button disabled={busy} onClick={() => restore(s.service_id, s.starts_at)} className="text-xs font-medium text-indigo-600">Restore</button>
                            : <button disabled={busy} onClick={() => cancel(s.service_id, s.name, s.starts_at, s.booked ?? 0)} className="text-xs font-medium text-red-600">Cancel class</button>
                        )}
                      </div>
                      {open === key && <ClassRoster businessId={businessId} serviceId={s.service_id} startsAt={s.starts_at} onChange={reload} />}
                      </li>
                    );
                  })}
                </ul>
              </section>
            );
          })}
        </div>
      )}
    </Card>
  );
}
