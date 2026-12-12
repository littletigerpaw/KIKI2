"use client";

import { useEffect, useState } from "react";
import { Button, Card, ErrorNote, Loading, inputClass } from "@/components/ui";
import { api } from "@/lib/api";
import { shopApi } from "@/lib/shop-api";
import { useApi } from "@/lib/use-api";
import { dayIn, timeIn } from "@/lib/when";

export interface JobSettings { on: boolean; steps: string[] }
interface Update { status: string; note: string | null; created_at: string; notified: boolean }
interface Progress { steps: string[]; current: string | null; updates: Update[]; track_url: string | null }
interface Tracking { business_name: string; service_name: string; what: string; details: string | null; starts_at: string; timezone: string; steps: string[]; current: string | null; updates: Update[]; photos?: { url: string; caption: string }[] }

const when = (iso: string) => new Date(iso).toLocaleString(undefined, { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });

/** The steps as a progress bar: done, current, still to come. */
function Steps({ steps, current }: { steps: string[]; current: string | null }) {
  const at = current ? steps.indexOf(current) : -1;
  return (
    <ol className="flex flex-wrap gap-1" aria-label="Progress">
      {steps.map((s, i) => (
        <li key={s} className={`rounded-full px-2 py-0.5 text-xs font-medium ${i < at ? "bg-emerald-50 text-emerald-700" : i === at ? "bg-emerald-600 text-white" : "bg-slate-100 text-slate-500"}`}>
          {i < at ? "✓ " : ""}{s}
        </li>
      ))}
    </ol>
  );
}

/** On a booking in the schedule: where the job is, and moving it on (the customer is told). */
export function JobTracker({ businessId, bookingId, settings, onChange }: { businessId: string; bookingId: string; settings: JobSettings; onChange?: () => void }) {
  const url = `/businesses/${businessId}/bookings/${bookingId}/progress`;
  const [open, setOpen] = useState(false);
  const { data, setData } = useApi<Progress>(open ? url : null);
  const [next, setNext] = useState("");
  const [note, setNote] = useState("");
  const [notify, setNotify] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const [copied, setCopied] = useState(false);

  async function move(step: string) {
    setBusy(true);
    setError(undefined);
    try {
      setData(await api<Progress>(url, { method: "POST", body: JSON.stringify({ status: step, note: note.trim() || null, notify }) }));
      setNote("");
      setNext("");
      onChange?.();
    } catch (e) {
      setError((e as Error).message);
    }
    setBusy(false);
  }

  if (!open) return <button onClick={() => setOpen(true)} className="mt-1 text-xs font-medium text-indigo-600">🔧 Job progress</button>;
  if (!data) return <Loading />;
  const at = data.current ? data.steps.indexOf(data.current) : -1;
  const suggested = next || data.steps[Math.min(at + 1, data.steps.length - 1)];
  return (
    <div className="mt-2 space-y-2 rounded-lg bg-slate-50 p-2 text-xs">
      <Steps steps={data.steps} current={data.current} />
      <div className="flex flex-wrap items-center gap-2">
        <select value={suggested} onChange={(e) => setNext(e.target.value)} aria-label="Next step" className="rounded-md border-0 px-2 py-1 ring-1 ring-slate-300">
          {settings.steps.map((s) => <option key={s} value={s}>{s}</option>)}
        </select>
        <input value={note} onChange={(e) => setNote(e.target.value)} placeholder="Note for the customer (optional)" aria-label="Note" className="min-w-40 flex-1 rounded-md border-0 px-2 py-1 ring-1 ring-slate-300" />
        <label className="flex items-center gap-1"><input type="checkbox" checked={notify} onChange={(e) => setNotify(e.target.checked)} /> Tell them</label>
        <button disabled={busy} onClick={() => move(suggested)} className="rounded-md bg-emerald-600 px-2.5 py-1 font-semibold text-white disabled:opacity-50">Update</button>
      </div>
      {data.updates.length > 0 && (
        <ul className="space-y-0.5 text-slate-600">
          {data.updates.slice().reverse().map((u, i) => <li key={i}>{when(u.created_at)} · <b>{u.status}</b>{u.note ? `: ${u.note}` : ""}{u.notified ? "" : " (not sent)"}</li>)}
        </ul>
      )}
      {data.track_url && (
        <button onClick={async () => { await navigator.clipboard.writeText(data.track_url!); setCopied(true); }} className="font-medium text-indigo-600">
          {copied ? "Tracking link copied ✓" : "Copy the customer's tracking link"}
        </button>
      )}
      <ErrorNote>{error}</ErrorNote>
    </div>
  );
}

/** Settings: turn job tracking on and name the steps. */
export function JobTrackingCard({ businessId }: { businessId: string }) {
  const { data, setData } = useApi<JobSettings>(`/businesses/${businessId}/job-tracking`);
  const [text, setText] = useState<string>();
  const [error, setError] = useState<string>();
  const [saved, setSaved] = useState(false);
  if (!data) return null;
  const steps = text ?? data.steps.join("\n");

  async function save(next: JobSettings) {
    setError(undefined);
    setSaved(false);
    try {
      setData(await api<JobSettings>(`/businesses/${businessId}/job-tracking`, { method: "PUT", body: JSON.stringify(next) }));
      setText(undefined);
      setSaved(true);
    } catch (e) {
      setError((e as Error).message);
    }
  }
  return (
    <Card title="Job tracking" description="For work that takes a while (a car repair, alterations): move each booking through your steps and the customer follows along, with a message at each step.">
      <div className="space-y-2 text-sm">
        <label className="flex items-center gap-2 font-medium text-slate-800">
          <input type="checkbox" checked={data.on} onChange={(e) => save({ ...data, on: e.target.checked })} /> Track jobs
        </label>
        {data.on && (
          <>
            <textarea rows={Math.max(4, steps.split("\n").length)} value={steps} onChange={(e) => setText(e.target.value)} aria-label="Steps, one per line" className={inputClass} />
            <p className="text-xs text-slate-500">One step per line, in order.</p>
            <div className="flex items-center gap-3">
              <Button variant="secondary" onClick={() => save({ on: true, steps: steps.split("\n").map((s) => s.trim()).filter(Boolean) })}>Save steps</Button>
              {saved && <span className="text-xs text-emerald-700">Saved.</span>}
            </div>
          </>
        )}
        <ErrorNote>{error}</ErrorNote>
      </div>
    </Card>
  );
}

/** The customer's tracking page (from the link in their messages). */
export function TrackPage({ host, token }: { host: string; token: string }) {
  const [t, setT] = useState<Tracking | null>();
  useEffect(() => {
    let stale = false;
    const load = () => shopApi<Tracking>(host, `/track/${token}`).then((x) => { if (!stale) setT(x); }, () => { if (!stale) setT(null); });
    load();
    const every = setInterval(load, 60_000); // keeps itself up to date while open
    return () => { stale = true; clearInterval(every); };
  }, [host, token]);
  if (t === undefined) return <Loading />;
  if (t === null) return <p className="py-16 text-center text-slate-500">This link isn&apos;t valid.</p>;
  const latest = t.updates[t.updates.length - 1];
  return (
    <div className="mx-auto max-w-lg space-y-6 px-6 py-12">
      <div>
        <p className="text-sm text-slate-500">{t.service_name} · {dayIn(t.starts_at, t.timezone)} {timeIn(t.starts_at, t.timezone)}</p>
        <h1 className="mt-1 text-2xl font-semibold text-slate-900">{t.what}</h1>
        {t.details && <p className="text-slate-600">{t.details}</p>}
      </div>
      <div className="rounded-2xl bg-slate-50 p-5">
        <p className="text-sm text-slate-500">Now</p>
        <p className="text-2xl font-bold text-[var(--store)]">{t.current ?? "Booked"}</p>
        {latest?.note && <p className="mt-2 text-slate-700">{latest.note}</p>}
        <div className="mt-4"><Steps steps={t.steps} current={t.current} /></div>
      </div>
      {t.updates.length > 0 && (
        <ol className="space-y-2 text-sm">
          {t.updates.slice().reverse().map((u, i) => (
            <li key={i} className="border-l-2 border-slate-200 pl-3">
              <p className="font-medium text-slate-900">{u.status}</p>
              {u.note && <p className="text-slate-600">{u.note}</p>}
              <p className="text-xs text-slate-400">{when(u.created_at)}</p>
            </li>
          ))}
        </ol>
      )}
      {(t.photos?.length ?? 0) > 0 && (
        <div>
          <p className="text-sm font-semibold text-slate-900">Photos</p>
          <div className="mt-2 grid grid-cols-3 gap-2">
            {t.photos!.map((p, i) => (
              <figure key={i}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <a href={p.url} target="_blank" rel="noreferrer"><img src={p.url} alt={p.caption || "Photo of the work"} className="aspect-square w-full rounded-lg object-cover" /></a>
                {p.caption && <figcaption className="mt-0.5 text-xs text-slate-500">{p.caption}</figcaption>}
              </figure>
            ))}
          </div>
        </div>
      )}
      <p className="text-xs text-slate-400">This page updates by itself. Questions? Contact {t.business_name}.</p>
    </div>
  );
}
