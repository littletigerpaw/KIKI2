"use client";

import { useMemo, useState, type FormEvent, type ReactNode } from "react";
import { useBusiness } from "@/components/business-context";
import { Button, Card, ErrorNote, inputClass, Loading } from "@/components/ui";
import { ShippingCard } from "@/components/shop/shipping-card";
import { api } from "@/lib/api";
import { useApi } from "@/lib/use-api";
import { calendarDay } from "@/lib/when";

interface Hours { weekday: number; opens: string; closes: string }
interface Rule { key: string; label: string; help: string; unit: "minutes" | "hours" | "days"; value: number; min: number; max: number }
interface ModuleHours { module: string; name: string; enabled: boolean; timed: boolean; own_hours: boolean; hours: Hours[]; rules: Rule[] }
export interface HoursOut { timezone: string; hours: Hours[]; closures: { day: string; reason: string | null }[]; modules: ModuleHours[] }

const DAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
const hhmm = (h: Hours[]) => h.map((x) => ({ ...x, opens: x.opens.slice(0, 5), closes: x.closes.slice(0, 5) }));
const label = "block text-sm font-medium text-slate-700";

/** A module page with an "Hours & rules" tab next to its main view. */
export function ModulePage({ module, label: name, children }: { module: string | string[]; label: string; children: ReactNode }) {
  const { business } = useBusiness();
  const [view, setView] = useState<"main" | "hours">("main");
  return (
    <div className="space-y-6">
      <div className="flex gap-1 rounded-lg bg-slate-200/70 p-1 text-sm font-semibold sm:w-fit">
        {([["main", name], ["hours", "Hours & rules"]] as const).map(([value, text]) => (
          <button key={value} onClick={() => setView(value)}
            className={`flex-1 rounded-md px-4 py-1.5 sm:flex-none ${view === value ? "bg-white text-slate-900 shadow-sm" : "text-slate-600 hover:text-slate-900"}`}>
            {text}
          </button>
        ))}
      </div>
      {view === "main" ? children : <HoursAndRules businessId={business.id} modules={Array.isArray(module) ? module : [module]} manager={business.role !== "staff"} />}
    </div>
  );
}

/** The modules' own hours and rules, then the business's shared hours and closed days. */
export function HoursAndRules({ businessId, modules, manager, onSaved }: { businessId: string; modules: string[]; manager: boolean; onSaved?: (h: HoursOut) => void }) {
  const { data, error, setData } = useApi<HoursOut>(`/businesses/${businessId}/hours`);
  if (!data) return error ? <ErrorNote>{error}</ErrorNote> : <Loading />;
  const saved = (h: HoursOut) => {
    setData(h);
    onSaved?.(h);
  };
  const mine = data.modules.filter((m) => modules.includes(m.module) && (m.timed || m.rules.length) && (m.enabled || m.module === modules[0]));
  const following = data.modules.filter((m) => m.enabled && m.timed && !m.own_hours).map((m) => m.name);

  return (
    <div className="space-y-6">
      {!manager && <p className="text-sm text-slate-500">Only owners and admins can change hours and rules.</p>}
      {modules.includes("products") && <ShippingCard businessId={businessId} manager={manager} />}
      {mine.map((m) => <ModuleCard key={m.module} businessId={businessId} m={m} manager={manager} onSaved={saved} />)}
      {mine.length === 0 && !modules.includes("products") && (
        <p className="rounded-lg bg-slate-50 px-4 py-3 text-sm text-slate-600 ring-1 ring-slate-200">
          This doesn&apos;t depend on opening times. Below are your business hours, shared by every part of your business and shown to customers.
        </p>
      )}
      <SharedCard businessId={businessId} data={data} manager={manager} following={following} onSaved={saved} />
    </div>
  );
}

function ModuleCard({ businessId, m, manager, onSaved }: { businessId: string; m: ModuleHours; manager: boolean; onSaved: (h: HoursOut) => void }) {
  const [own, setOwn] = useState(m.own_hours);
  const [hours, setHours] = useState(hhmm(m.hours));
  const [values, setValues] = useState(() => Object.fromEntries(m.rules.map((r) => [r.key, String(r.value)])));
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);

  async function save(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(undefined);
    setDone(false);
    try {
      const rules = Object.fromEntries(Object.entries(values).map(([k, v]) => [k, Math.round(Number(v))]));
      onSaved(await api<HoursOut>(`/businesses/${businessId}/hours/${m.module}`, { method: "PUT", body: JSON.stringify({ own_hours: own, hours: own ? hours : [], rules }) }));
      setDone(true);
    } catch (err) {
      setError((err as Error).message);
    }
    setBusy(false);
  }

  return (
    <form onSubmit={save}>
      <fieldset disabled={!manager}>
        <Card title={`${m.name}: hours & rules`}>
          {m.timed && (
            <div className="space-y-3">
              <div className="flex flex-col gap-2 text-sm text-slate-700 sm:flex-row sm:gap-6">
                <label className="flex items-center gap-2"><input type="radio" checked={!own} onChange={() => setOwn(false)} /> Same as business hours</label>
                <label className="flex items-center gap-2">
                  <input type="radio" checked={own} onChange={() => { setOwn(true); if (!hours.length) setHours([0, 1, 2, 3, 4].map((weekday) => ({ weekday, opens: "09:00", closes: "17:00" }))); }} />
                  Its own hours
                </label>
              </div>
              {own && <WeekHours hours={hours} setHours={setHours} />}
            </div>
          )}
          {m.rules.length > 0 && (
            <div className={`grid gap-4 sm:grid-cols-2 lg:grid-cols-3 ${m.timed ? "mt-6 border-t border-slate-100 pt-5" : ""}`}>
              {m.rules.map((r) => (
                <label key={r.key} className={label}>
                  {r.label}
                  <span className="mt-1 flex items-center gap-2">
                    <input type="number" required min={r.min} max={r.max} value={values[r.key]} onChange={(e) => setValues({ ...values, [r.key]: e.target.value })} className={`w-28 ${inputClass}`} />
                    <span className="font-normal text-slate-500">{r.unit}</span>
                  </span>
                  <span className="mt-1 block text-xs font-normal text-slate-500">{r.help}</span>
                </label>
              ))}
            </div>
          )}
          <div className="mt-5 flex items-center gap-3">
            {manager && <Button type="submit" disabled={busy}>{busy ? "Saving…" : "Save"}</Button>}
            {done && <span className="text-sm text-green-700">Saved. Customers see it right away.</span>}
          </div>
          <div className="mt-3"><ErrorNote>{error}</ErrorNote></div>
        </Card>
      </fieldset>
    </form>
  );
}

function SharedCard({ businessId, data, manager, following, onSaved }: {
  businessId: string; data: HoursOut; manager: boolean; following: string[]; onSaved: (h: HoursOut) => void;
}) {
  const [timezone, setTimezone] = useState(data.timezone);
  const [hours, setHours] = useState(hhmm(data.hours));
  const [closures, setClosures] = useState(data.closures);
  const [newClosure, setNewClosure] = useState("");
  const [reason, setReason] = useState("");
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const zones = useMemo(() => Intl.supportedValuesOf("timeZone"), []);

  async function save(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(undefined);
    setDone(false);
    try {
      onSaved(await api<HoursOut>(`/businesses/${businessId}/hours`, { method: "PUT", body: JSON.stringify({ timezone, hours, closures }) }));
      setDone(true);
    } catch (err) {
      setError((err as Error).message);
    }
    setBusy(false);
  }

  return (
    <form onSubmit={save}>
      <fieldset disabled={!manager} className="space-y-6">
        <Card title="Business hours"
          description={`Shared by your whole business${following.length ? `: ${following.join(", ")} follow these` : ""}. Add a second time on a day for a lunch break. Late nights: a closing time earlier than the opening time means the next day (9pm to 2am).`}>
          <WeekHours hours={hours} setHours={setHours} />
          <label className={`mt-4 ${label}`}>
            Time zone
            <select value={timezone} onChange={(e) => setTimezone(e.target.value)} className={`mt-1 max-w-sm ${inputClass}`}>
              {zones.map((z) => <option key={z} value={z}>{z.replaceAll("_", " ")}</option>)}
            </select>
          </label>
        </Card>

        <Card title="Closed days" description="Holidays and time off. Everything is closed these days: bookings, ordering, rentals.">
          {closures.length > 0 && (
            <ul className="mb-4 space-y-1 text-sm">
              {closures.map((c) => (
                <li key={c.day} className="flex items-center gap-3">
                  <span className="w-40 font-medium text-slate-800">{calendarDay(c.day, "long")}</span>
                  <span className="flex-1 text-slate-500">{c.reason}</span>
                  <button type="button" onClick={() => setClosures(closures.filter((x) => x.day !== c.day))} className="text-slate-400 hover:text-red-600">Remove</button>
                </li>
              ))}
            </ul>
          )}
          <div className="flex flex-wrap gap-2">
            <input type="date" aria-label="Closed day" value={newClosure} onChange={(e) => setNewClosure(e.target.value)} className="rounded-lg border-0 px-3 py-2 text-sm ring-1 ring-slate-300" />
            <input maxLength={120} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Reason (optional)" aria-label="Reason" className={`max-w-60 ${inputClass}`} />
            <Button type="button" variant="secondary" disabled={!newClosure}
              onClick={() => {
                setClosures([...closures.filter((c) => c.day !== newClosure), { day: newClosure, reason: reason.trim() || null }].sort((a, b) => a.day.localeCompare(b.day)));
                setNewClosure("");
                setReason("");
              }}>
              Add closed day
            </Button>
          </div>
        </Card>

        <ErrorNote>{error}</ErrorNote>
        <div className="flex items-center gap-3">
          {manager && <Button type="submit" disabled={busy}>{busy ? "Saving…" : "Save business hours"}</Button>}
          {done && <span className="text-sm text-green-700">Saved. Customers see the new times right away.</span>}
        </div>
      </fieldset>
    </form>
  );
}

export function WeekHours({ hours, setHours }: { hours: Hours[]; setHours: (h: Hours[]) => void }) {
  const update = (i: number, change: Partial<Hours>) => setHours(hours.map((h, j) => (j === i ? { ...h, ...change } : h)));
  return (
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
                  {h.closes && h.opens && h.closes <= h.opens && <span className="text-xs text-slate-500">next day</span>}
                  <button type="button" onClick={() => setHours(hours.filter((_, j) => j !== i))} className="text-slate-400 hover:text-red-600" aria-label="Remove these hours">✕</button>
                </div>
              ))}
            </div>
            <button type="button"
              onClick={() => setHours([...hours, periods.length ? { weekday, opens: "13:00", closes: "17:00" } : { weekday, opens: "09:00", closes: "17:00" }])}
              className="pt-1.5 text-sm font-medium text-indigo-600 hover:text-indigo-500">
              {periods.length ? "+ Add time" : "+ Open"}
            </button>
          </li>
        );
      })}
    </ul>
  );
}
