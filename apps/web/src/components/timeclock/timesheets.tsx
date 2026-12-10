"use client";

import { useEffect, useMemo, useState, type FormEvent } from "react";
import { Button, Card, ErrorNote, Loading, inputClass } from "@/components/ui";
import { api } from "@/lib/api";
import { hours, timeOfDay, timeZone } from "@/lib/clock";
import { money } from "@/lib/money";
import type { Member, TimeEntry, Timesheet } from "@/lib/types";
import { useApi } from "@/lib/use-api";
import { confirmAction } from "@/lib/dialog";

type Period = "this-week" | "last-week" | "this-month" | "last-month" | "custom";
const PERIODS: [Period, string][] = [
  ["this-week", "This week"],
  ["last-week", "Last week"],
  ["this-month", "This month"],
  ["last-month", "Last month"],
  ["custom", "Custom"],
];

const ymd = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

/** Weeks run Monday to Sunday. */
function range(period: Exclude<Period, "custom">): [string, string] {
  const today = new Date();
  const monday = new Date(today);
  monday.setDate(today.getDate() - ((today.getDay() + 6) % 7));
  const shift = (d: Date, days: number) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + days);
  switch (period) {
    case "this-week":
      return [ymd(monday), ymd(shift(monday, 6))];
    case "last-week":
      return [ymd(shift(monday, -7)), ymd(shift(monday, -1))];
    case "this-month":
      return [ymd(new Date(today.getFullYear(), today.getMonth(), 1)), ymd(new Date(today.getFullYear(), today.getMonth() + 1, 0))];
    case "last-month":
      return [ymd(new Date(today.getFullYear(), today.getMonth() - 1, 1)), ymd(new Date(today.getFullYear(), today.getMonth(), 0))];
  }
}

// <input type="datetime-local"> works in local time without a zone; the API wants full ISO times.
const toInput = (iso: string | null) => {
  if (!iso) return "";
  const d = new Date(iso);
  return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
};
const fromInput = (value: string) => (value ? new Date(value).toISOString() : null);
const dayLabel = (iso: string) => new Date(iso).toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric" });

export function Timesheets({ businessId, manager }: { businessId: string; manager: boolean }) {
  const [period, setPeriod] = useState<Period>("this-week");
  const [custom, setCustom] = useState(() => range("this-week"));
  const [start, end] = period === "custom" ? custom : range(period);
  const [person, setPerson] = useState<string>("all");
  const [editing, setEditing] = useState<TimeEntry | "new" | null>(null);
  const [version, setVersion] = useState(0);

  const path = `/businesses/${businessId}/timeclock/timesheet?start=${start}&end=${end}&tz=${encodeURIComponent(timeZone())}&v=${version}`;
  const { data: sheet, error } = useApi<Timesheet>(start <= end ? path : null);
  const { data: team } = useApi<Member[]>(manager ? `/businesses/${businessId}/members` : null);
  const reload = () => setVersion((v) => v + 1);

  // Punching in or out elsewhere on the page refreshes the sheet too.
  useEffect(() => {
    window.addEventListener("kiki:clock-changed", reload);
    return () => window.removeEventListener("kiki:clock-changed", reload);
  }, []);

  const entries = useMemo(
    () => (sheet?.entries ?? []).filter((e) => person === "all" || e.user_id === person),
    [sheet, person],
  );

  function downloadCsv() {
    if (!sheet) return;
    const quote = (v: string | number | null) => `"${String(v ?? "").replaceAll('"', '""')}"`;
    const rows: (string | number | null)[][] = [
      ["Summary", `${sheet.start} to ${sheet.end}`],
      ["Name", "Email", "Role", "Hours", "Hourly rate", "Estimated pay"],
      ...sheet.people.map((p) => [
        p.name,
        p.email,
        p.role ?? "former",
        (p.minutes / 60).toFixed(2),
        p.pay_rate_cents === null ? "" : (p.pay_rate_cents / 100).toFixed(2),
        p.est_pay_cents === null ? "" : (p.est_pay_cents / 100).toFixed(2),
      ]),
      [],
      ["Shifts"],
      ["Name", "Punched in", "Punched out", "Hours in period", "Note", "Edited by"],
      ...sheet.entries.map((e) => [
        e.name,
        new Date(e.clock_in).toLocaleString(),
        e.clock_out ? new Date(e.clock_out).toLocaleString() : "still on the clock",
        (e.minutes / 60).toFixed(2),
        e.note,
        e.edited_by_name,
      ]),
    ];
    const csv = rows.map((r) => r.map(quote).join(",")).join("\n");
    const link = document.createElement("a");
    link.href = URL.createObjectURL(new Blob([csv], { type: "text/csv" }));
    link.download = `timesheet-${sheet.start}-to-${sheet.end}.csv`;
    link.click();
    URL.revokeObjectURL(link.href);
  }

  async function remove(entry: TimeEntry) {
    if (!(await confirmAction(`Delete ${entry.name}'s shift on ${dayLabel(entry.clock_in)}?`))) return;
    await api(`/businesses/${businessId}/timeclock/entries/${entry.id}`, { method: "DELETE" });
    reload();
  }

  const totalMinutes = sheet?.people.reduce((n, p) => n + p.minutes, 0) ?? 0;
  const totalPay = sheet?.people.reduce((n, p) => n + (p.est_pay_cents ?? 0), 0) ?? 0;

  return (
    <Card
      title={manager ? "Timesheets" : "My hours"}
      description={manager ? "Everyone's hours for payroll. Estimated pay uses the hourly rates set under Team." : undefined}
      action={
        sheet && (
          <Button variant="secondary" onClick={downloadCsv}>
            Download CSV
          </Button>
        )
      }
    >
      <div className="flex flex-wrap items-center gap-2">
        {PERIODS.map(([value, label]) => (
          <button
            key={value}
            onClick={() => setPeriod(value)}
            className={`rounded-full px-3 py-1 text-sm ${period === value ? "bg-slate-900 text-white" : "bg-slate-100 text-slate-700 hover:bg-slate-200"}`}
          >
            {label}
          </button>
        ))}
        {period === "custom" && (
          <span className="flex items-center gap-2 text-sm">
            <input type="date" aria-label="From" value={custom[0]} onChange={(e) => setCustom([e.target.value, custom[1]])} className="rounded-md border-0 px-2 py-1 ring-1 ring-slate-300" />
            to
            <input type="date" aria-label="To" value={custom[1]} onChange={(e) => setCustom([custom[0], e.target.value])} className="rounded-md border-0 px-2 py-1 ring-1 ring-slate-300" />
          </span>
        )}
      </div>

      {error ? (
        <div className="mt-4">
          <ErrorNote>{error}</ErrorNote>
        </div>
      ) : !sheet ? (
        <Loading />
      ) : (
        <>
          {manager && (
            <div className="mt-5 overflow-x-auto rounded-lg ring-1 ring-slate-200">
              <table className="w-full text-sm">
                <thead className="bg-slate-50 text-left text-xs font-semibold text-slate-500">
                  <tr>
                    <th className="px-4 py-2">Person</th>
                    <th className="px-4 py-2 text-right">Hours</th>
                    <th className="px-4 py-2 text-right">Rate</th>
                    <th className="px-4 py-2 text-right">Est. pay</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {sheet.people.map((p) => (
                    <tr key={p.user_id}>
                      <td className="px-4 py-2.5">
                        <span className="font-medium text-slate-900">{p.name}</span>
                        <span className="ml-2 text-xs text-slate-500 capitalize">{p.role ?? "former team member"}</span>
                        {p.on_clock && <span className="ml-2 rounded-full bg-green-50 px-2 py-0.5 text-xs font-medium text-green-700">On the clock</span>}
                      </td>
                      <td className="px-4 py-2.5 text-right font-medium tabular-nums">{hours(p.minutes)}</td>
                      <td className="px-4 py-2.5 text-right text-slate-600 tabular-nums">
                        {p.pay_rate_cents === null ? <span className="text-slate-400">Not set</span> : `${money(p.pay_rate_cents)}/h`}
                      </td>
                      <td className="px-4 py-2.5 text-right tabular-nums">{p.est_pay_cents === null ? "—" : money(p.est_pay_cents)}</td>
                    </tr>
                  ))}
                </tbody>
                <tfoot className="bg-slate-50 font-semibold">
                  <tr>
                    <td className="px-4 py-2.5">Total</td>
                    <td className="px-4 py-2.5 text-right tabular-nums">{hours(totalMinutes)}</td>
                    <td />
                    <td className="px-4 py-2.5 text-right tabular-nums">{money(totalPay)}</td>
                  </tr>
                </tfoot>
              </table>
            </div>
          )}
          {!manager && (
            <p className="mt-4 text-sm text-slate-600">
              Total for this period: <span className="font-semibold text-slate-900">{hours(totalMinutes)}</span>
            </p>
          )}

          <div className="mt-6 flex flex-wrap items-center justify-between gap-3">
            <h3 className="font-semibold text-slate-900">Shifts</h3>
            <div className="flex items-center gap-3">
              {manager && (
                <select aria-label="Show shifts for" value={person} onChange={(e) => setPerson(e.target.value)} className="rounded-lg border-0 py-1.5 pl-3 pr-8 text-sm ring-1 ring-slate-300">
                  <option value="all">Everyone</option>
                  {sheet.people.map((p) => (
                    <option key={p.user_id} value={p.user_id}>
                      {p.name}
                    </option>
                  ))}
                </select>
              )}
              {manager && !editing && (
                <button onClick={() => setEditing("new")} className="text-sm font-semibold text-indigo-600 hover:text-indigo-500">
                  + Add a missed shift
                </button>
              )}
            </div>
          </div>

          {editing && team && (
            <ShiftForm
              key={editing === "new" ? "new" : editing.id}
              businessId={businessId}
              entry={editing === "new" ? undefined : editing}
              team={team}
              onDone={() => {
                setEditing(null);
                reload();
              }}
            />
          )}

          {entries.length === 0 ? (
            <p className="mt-3 rounded-lg bg-slate-50 px-4 py-6 text-center text-sm text-slate-500">No shifts in this period.</p>
          ) : (
            <ul className="mt-3 divide-y divide-slate-100 rounded-lg ring-1 ring-slate-200">
              {entries.map((e) => (
                <li key={e.id} className="flex flex-wrap items-center gap-x-4 gap-y-1 px-4 py-3 text-sm">
                  <span className="w-28 text-slate-500">{dayLabel(e.clock_in)}</span>
                  {manager && <span className="w-40 truncate font-medium text-slate-900">{e.name}</span>}
                  <span className="tabular-nums text-slate-700">
                    {timeOfDay(e.clock_in)} – {e.clock_out ? timeOfDay(e.clock_out) : <span className="font-medium text-green-700">now</span>}
                  </span>
                  <span className="font-medium tabular-nums">{hours(e.minutes)}</span>
                  {e.note && <span className="truncate text-slate-500">“{e.note}”</span>}
                  {e.edited_by_name && (
                    <span className="text-xs text-amber-700" title={e.edited_at ? `Edited ${new Date(e.edited_at).toLocaleString()}` : undefined}>
                      Edited by {e.edited_by_name}
                    </span>
                  )}
                  {manager && (
                    <span className="ml-auto flex gap-3">
                      <button onClick={() => setEditing(e)} className="font-medium text-indigo-600 hover:text-indigo-500">
                        Fix
                      </button>
                      <button onClick={() => remove(e)} className="font-medium text-slate-400 hover:text-red-600">
                        Delete
                      </button>
                    </span>
                  )}
                </li>
              ))}
            </ul>
          )}
        </>
      )}
    </Card>
  );
}

function ShiftForm({ businessId, entry, team, onDone }: { businessId: string; entry?: TimeEntry; team: Member[]; onDone: () => void }) {
  const [userId, setUserId] = useState(entry?.user_id ?? team[0]?.user_id ?? "");
  const [clockIn, setClockIn] = useState(toInput(entry?.clock_in ?? null));
  const [clockOut, setClockOut] = useState(toInput(entry?.clock_out ?? null));
  const [note, setNote] = useState(entry?.note ?? "");
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);

  async function save(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(undefined);
    const body = { clock_in: fromInput(clockIn), clock_out: fromInput(clockOut), note: note.trim() || null };
    try {
      await api(`/businesses/${businessId}/timeclock/entries${entry ? `/${entry.id}` : ""}`, {
        method: entry ? "PUT" : "POST",
        body: JSON.stringify(entry ? body : { ...body, user_id: userId }),
      });
      onDone();
    } catch (err) {
      setError((err as Error).message);
      setBusy(false);
    }
  }

  const label = "block text-sm font-medium text-slate-700";
  return (
    <form onSubmit={save} className="mt-3 space-y-4 rounded-lg bg-slate-50 p-4 ring-1 ring-slate-200">
      <p className="font-semibold text-slate-900">{entry ? `Fix ${entry.name}'s shift` : "Add a missed shift"}</p>
      <div className="grid gap-4 sm:grid-cols-3">
        {!entry && (
          <label className={label}>
            Person
            <select value={userId} onChange={(e) => setUserId(e.target.value)} className={`mt-1 ${inputClass}`}>
              {team.map((m) => (
                <option key={m.user_id} value={m.user_id}>
                  {m.display_name ?? m.email}
                </option>
              ))}
            </select>
          </label>
        )}
        <label className={label}>
          Punched in
          <input type="datetime-local" required value={clockIn} onChange={(e) => setClockIn(e.target.value)} className={`mt-1 ${inputClass}`} />
        </label>
        <label className={label}>
          Punched out
          <input type="datetime-local" value={clockOut} onChange={(e) => setClockOut(e.target.value)} className={`mt-1 ${inputClass}`} />
          <span className="mt-1 block text-xs font-normal text-slate-500">Leave empty if they&apos;re still working.</span>
        </label>
      </div>
      <label className={label}>
        Reason or note
        <input maxLength={300} value={note} onChange={(e) => setNote(e.target.value)} placeholder="e.g. forgot to punch out" className={`mt-1 ${inputClass}`} />
      </label>
      <p className="text-xs text-slate-500">Your name is recorded on this shift as the person who changed it.</p>
      <ErrorNote>{error}</ErrorNote>
      <div className="flex gap-3">
        <Button type="submit" disabled={busy}>
          {busy ? "Saving…" : "Save shift"}
        </Button>
        <Button type="button" variant="secondary" onClick={onDone}>
          Cancel
        </Button>
      </div>
    </form>
  );
}
