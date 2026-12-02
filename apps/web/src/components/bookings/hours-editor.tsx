"use client";

import { useMemo, useState, type FormEvent } from "react";
import { Button, Card, ErrorNote, inputClass } from "@/components/ui";
import { api } from "@/lib/api";
import { calendarDay } from "@/lib/when";
import type { BookingSettings, Hours } from "./types";

const DAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
const hhmm = (t: string) => t.slice(0, 5);

export function HoursEditor({
  businessId,
  settings,
  manager,
  onSaved,
}: {
  businessId: string;
  settings: BookingSettings;
  manager: boolean;
  onSaved: (s: BookingSettings) => void;
}) {
  const [timezone, setTimezone] = useState(settings.timezone);
  const [hours, setHours] = useState<Hours[]>(settings.hours.map((h) => ({ ...h, opens: hhmm(h.opens), closes: hhmm(h.closes) })));
  const [slot, setSlot] = useState(String(settings.slot_minutes));
  const [notice, setNotice] = useState(String(settings.min_notice_minutes / 60));
  const [ahead, setAhead] = useState(String(settings.max_days_ahead));
  const [closures, setClosures] = useState(settings.closures);
  const [newClosure, setNewClosure] = useState("");
  const [reason, setReason] = useState("");
  const [error, setError] = useState<string>();
  const [saved, setSaved] = useState(false);
  const [busy, setBusy] = useState(false);
  const zones = useMemo(() => Intl.supportedValuesOf("timeZone"), []);

  const update = (i: number, change: Partial<Hours>) => setHours(hours.map((h, j) => (j === i ? { ...h, ...change } : h)));

  async function save(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(undefined);
    setSaved(false);
    try {
      onSaved(
        await api<BookingSettings>(`/businesses/${businessId}/booking-settings`, {
          method: "PUT",
          body: JSON.stringify({
            timezone,
            slot_minutes: Number(slot),
            min_notice_minutes: Math.round(Number(notice) * 60),
            max_days_ahead: Number(ahead),
            hours,
            closures,
          }),
        }),
      );
      setSaved(true);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  const label = "block text-sm font-medium text-slate-700";
  return (
    <form onSubmit={save}>
      <fieldset disabled={!manager} className="space-y-6">
        {!manager && <p className="text-sm text-slate-500">Only owners and admins can change hours.</p>}
        <Card title="Opening hours" description="When customers can book. Add a second time on a day for a lunch break.">
          <ul className="divide-y divide-slate-100">
            {DAYS.map((name, weekday) => {
              const periods = hours.map((h, i) => [h, i] as const).filter(([h]) => h.weekday === weekday);
              return (
                <li key={name} className="flex flex-wrap items-start gap-4 py-3">
                  <span className="w-28 pt-1.5 text-sm font-medium text-slate-800">{name}</span>
                  <div className="flex-1 space-y-2">
                    {periods.length === 0 && <p className="pt-1.5 text-sm text-slate-400">Closed</p>}
                    {periods.map(([h, i]) => (
                      <div key={i} className="flex items-center gap-2 text-sm">
                        <input type="time" required aria-label={`${name} opens`} value={h.opens} onChange={(e) => update(i, { opens: e.target.value })} className="rounded-md border-0 px-2 py-1 ring-1 ring-slate-300" />
                        to
                        <input type="time" required aria-label={`${name} closes`} value={h.closes} onChange={(e) => update(i, { closes: e.target.value })} className="rounded-md border-0 px-2 py-1 ring-1 ring-slate-300" />
                        <button type="button" onClick={() => setHours(hours.filter((_, j) => j !== i))} className="text-slate-400 hover:text-red-600" aria-label="Remove these hours">
                          ✕
                        </button>
                      </div>
                    ))}
                  </div>
                  <button
                    type="button"
                    onClick={() => setHours([...hours, periods.length ? { weekday, opens: "13:00", closes: "17:00" } : { weekday, opens: "09:00", closes: "17:00" }])}
                    className="pt-1.5 text-sm font-medium text-indigo-600 hover:text-indigo-500"
                  >
                    {periods.length ? "+ Add time" : "+ Open"}
                  </button>
                </li>
              );
            })}
          </ul>
          <label className={`mt-4 ${label}`}>
            Time zone
            <select value={timezone} onChange={(e) => setTimezone(e.target.value)} className={`mt-1 max-w-sm ${inputClass}`}>
              {zones.map((z) => (
                <option key={z} value={z}>
                  {z.replaceAll("_", " ")}
                </option>
              ))}
            </select>
          </label>
        </Card>

        <Card title="Booking rules">
          <div className="grid gap-4 sm:grid-cols-3">
            <label className={label}>
              Bookings start every
              <select value={slot} onChange={(e) => setSlot(e.target.value)} className={`mt-1 ${inputClass}`}>
                {[10, 15, 20, 30, 45, 60, 90, 120].map((m) => (
                  <option key={m} value={m}>
                    {m} minutes
                  </option>
                ))}
              </select>
            </label>
            <label className={label}>
              Book at least (hours ahead)
              <input type="number" min={0} max={336} step={0.5} value={notice} onChange={(e) => setNotice(e.target.value)} className={`mt-1 ${inputClass}`} />
            </label>
            <label className={label}>
              Book up to (days ahead)
              <input type="number" min={1} max={365} value={ahead} onChange={(e) => setAhead(e.target.value)} className={`mt-1 ${inputClass}`} />
            </label>
          </div>
        </Card>

        <Card title="Closed days" description="Holidays and time off. Customers can't book these days.">
          {closures.length > 0 && (
            <ul className="mb-4 space-y-1 text-sm">
              {closures.map((c) => (
                <li key={c.day} className="flex items-center gap-3">
                  <span className="w-40 font-medium text-slate-800">{calendarDay(c.day, "long")}</span>
                  <span className="flex-1 text-slate-500">{c.reason}</span>
                  <button type="button" onClick={() => setClosures(closures.filter((x) => x.day !== c.day))} className="text-slate-400 hover:text-red-600">
                    Remove
                  </button>
                </li>
              ))}
            </ul>
          )}
          <div className="flex flex-wrap gap-2">
            <input type="date" aria-label="Closed day" value={newClosure} onChange={(e) => setNewClosure(e.target.value)} className="rounded-lg border-0 px-3 py-2 text-sm ring-1 ring-slate-300" />
            <input maxLength={120} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Reason (optional)" aria-label="Reason" className={`max-w-60 ${inputClass}`} />
            <Button
              type="button"
              variant="secondary"
              disabled={!newClosure}
              onClick={() => {
                setClosures([...closures.filter((c) => c.day !== newClosure), { day: newClosure, reason: reason.trim() || null }].sort((a, b) => a.day.localeCompare(b.day)));
                setNewClosure("");
                setReason("");
              }}
            >
              Add closed day
            </Button>
          </div>
        </Card>

        <ErrorNote>{error}</ErrorNote>
        {saved && <p className="text-sm text-green-700">Saved. Customers see the new times right away.</p>}
        {manager && (
          <Button type="submit" disabled={busy}>
            {busy ? "Saving…" : "Save hours & rules"}
          </Button>
        )}
      </fieldset>
    </form>
  );
}
