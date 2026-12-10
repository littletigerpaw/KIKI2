"use client";

import { useState } from "react";
import { Stat } from "@/components/admin/businesses-tab";
import { ago } from "@/components/admin/errors-tab";
import { ErrorNote, Loading } from "@/components/ui";
import { api } from "@/lib/api";
import { useApi } from "@/lib/use-api";
import { confirmAction } from "@/lib/dialog";

interface Check { key: string; label: string; state: "ok" | "warn" | "bad"; detail: string }
interface JobRun { id: string; trigger: "schedule" | "admin"; started_at: string; finished_at: string | null; results: Record<string, number>; failed: Record<string, string> }
interface Health {
  env: string; release: string; started_at: string; database_ms: number; migration: string; checks: Check[];
  open_errors: number; errors_24h: number; last_job_run: JobRun | null; outbox_emails: number | null;
}
interface Jobs { jobs: string[]; runs: JobRun[] }

const LOOK: Record<Check["state"], [string, string]> = {
  ok: ["✓", "text-emerald-600"],
  warn: ["!", "text-amber-600"],
  bad: ["✗", "text-rose-600"],
};
const nice = (job: string) => job.replaceAll("_", " ");

/** Is everything set up and running? And the scheduled jobs, with a button to run them now. */
export function HealthTab() {
  const { data: h, error, reload } = useApi<Health>("/admin/health");
  const { data: jobs, error: jobsError, reload: reloadJobs } = useApi<Jobs>("/admin/jobs");
  const [only, setOnly] = useState("");
  const [busy, setBusy] = useState(false);
  const [runError, setRunError] = useState<string>();

  async function run() {
    if (!(await confirmAction(only ? `Run "${nice(only)}" now?` : "Run every scheduled job now? (Reminders and other emails that are due will be sent.)"))) return;
    setBusy(true);
    setRunError(undefined);
    try {
      await api("/admin/jobs/run", { method: "POST", body: JSON.stringify({ only: only ? [only] : null }) });
    } catch (e) {
      setRunError((e as Error).message);
    }
    setBusy(false);
    reloadJobs();
    reload();
  }

  if (error) return <ErrorNote>{error}</ErrorNote>;
  if (!h) return <Loading />;
  const problems = h.checks.filter((c) => c.state !== "ok").length;

  return (
    <div className="space-y-6">
      <NoticeCard />
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Stat label="API" value="Up" note={`${h.env} · since ${ago(h.started_at)}`} />
        <Stat label="Database" value={`${h.database_ms} ms`} note={`Code expects migration ${h.migration}`} />
        <Stat label="Open errors" value={String(h.open_errors)} note={`${h.errors_24h} times in the last day`} />
        <Stat label="Code version" value={h.release} note={h.outbox_emails !== null ? `${h.outbox_emails} emails in the local outbox` : "Emails sending"} />
      </div>

      <section>
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-semibold text-slate-900">Setup checks {problems ? <span className="font-normal text-slate-500">· {problems} to look at</span> : "· all good"}</h2>
          <button onClick={reload} className="text-sm font-medium text-slate-600 hover:text-indigo-600">Refresh</button>
        </div>
        <ul className="mt-2 divide-y divide-slate-100 rounded-xl bg-white ring-1 ring-slate-200">
          {h.checks.map((c) => (
            <li key={c.key} className="flex items-center gap-3 px-4 py-2.5 text-sm">
              <span className={`w-4 text-center font-bold ${LOOK[c.state][1]}`} aria-label={c.state}>{LOOK[c.state][0]}</span>
              <span className="w-48 shrink-0 font-medium text-slate-900">{c.label}</span>
              <span className="text-slate-600">{c.detail}</span>
            </li>
          ))}
        </ul>
        {h.env !== "production" && <p className="mt-2 text-xs text-slate-500">Warnings are expected on your computer; in production they turn red until they&apos;re set up.</p>}
      </section>

      <section>
        <h2 className="text-sm font-semibold text-slate-900">Scheduled jobs</h2>
        <p className="text-xs text-slate-500">Reminders, review requests, waitlist offers, cart reminders, repeat invoices and more. In production they run every 15 minutes.</p>
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <select aria-label="Job" value={only} onChange={(e) => setOnly(e.target.value)} className="rounded-lg border-0 px-2 py-1.5 text-sm ring-1 ring-slate-300">
            <option value="">All jobs</option>
            {jobs?.jobs.map((j) => <option key={j} value={j}>{nice(j)}</option>)}
          </select>
          <button onClick={run} disabled={busy} className="rounded-lg bg-indigo-600 px-3 py-1.5 text-sm font-semibold text-white hover:bg-indigo-500 disabled:opacity-50">
            {busy ? "Running…" : "Run now"}
          </button>
        </div>
        <ErrorNote>{runError ?? jobsError}</ErrorNote>
        {jobs && (jobs.runs.length === 0 ? <p className="mt-3 text-sm text-slate-500">No runs yet.</p> : (
          <ul className="mt-3 divide-y divide-slate-100 rounded-xl bg-white ring-1 ring-slate-200">
            {jobs.runs.map((r) => {
              const did = Object.entries(r.results).filter(([, n]) => n > 0);
              const failed = Object.entries(r.failed);
              return (
                <li key={r.id} className="px-4 py-2.5 text-sm">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className={`font-bold ${failed.length ? "text-rose-600" : "text-emerald-600"}`}>{failed.length ? "✗" : "✓"}</span>
                    <span className="text-slate-900">{new Date(r.started_at).toLocaleString()}</span>
                    <span className="rounded bg-slate-100 px-1.5 py-0.5 text-xs text-slate-600">{r.trigger === "admin" ? "run by hand" : "scheduled"}</span>
                    <span className="text-slate-500">{did.length ? did.map(([k, n]) => `${n} ${nice(k)}`).join(" · ") : "nothing due"}</span>
                  </div>
                  {failed.map(([k, msg]) => <p key={k} className="mt-1 font-mono text-xs text-rose-700">{nice(k)} failed: {msg}</p>)}
                </li>
              );
            })}
          </ul>
        ))}
      </section>
    </div>
  );
}

interface Notice { message: string; level: "info" | "warning" }

/** A message at the top of every business's dashboard, e.g. planned maintenance. */
function NoticeCard() {
  const { data: current, setData } = useApi<Notice | null>("/notice");
  const [message, setMessage] = useState<string>();
  const [picked, setLevel] = useState<Notice["level"]>();
  const [error, setError] = useState<string>();
  const text = message ?? current?.message ?? "";
  const level = picked ?? current?.level ?? "info";

  async function save(next: Notice | null) {
    setError(undefined);
    try {
      setData(await api<Notice | null>("/admin/notice", { method: "PUT", body: JSON.stringify(next) }));
      setMessage(undefined);
      setLevel(undefined);
    } catch (e) {
      setError((e as Error).message);
    }
  }

  return (
    <section className="rounded-xl bg-white p-4 ring-1 ring-slate-200">
      <h2 className="text-sm font-semibold text-slate-900">Notice on every dashboard</h2>
      <p className="text-xs text-slate-500">{current ? "Showing now to every business owner and their team." : "Nothing showing. Use it for planned maintenance or an outage."}</p>
      <div className="mt-2 flex flex-wrap gap-2">
        <input value={text} onChange={(e) => setMessage(e.target.value)} maxLength={500} aria-label="Notice"
          placeholder="e.g. KIKI will be down for maintenance Sunday 2–3am Central" className="min-w-0 flex-1 rounded-lg border-0 px-3 py-1.5 text-sm ring-1 ring-slate-300" />
        <select value={level} onChange={(e) => setLevel(e.target.value as Notice["level"])}
          aria-label="Kind" className="rounded-lg border-0 px-2 py-1.5 text-sm ring-1 ring-slate-300">
          <option value="info">Info (blue)</option><option value="warning">Warning (amber)</option>
        </select>
        <button disabled={!text.trim()} onClick={() => save({ message: text.trim(), level })}
          className="rounded-lg bg-slate-900 px-3 py-1.5 text-sm font-semibold text-white hover:bg-slate-700 disabled:opacity-40">{current ? "Update" : "Show it"}</button>
        {current && <button onClick={() => save(null)} className="text-sm text-slate-500 hover:text-rose-600">Take it down</button>}
      </div>
      <ErrorNote>{error}</ErrorNote>
    </section>
  );
}
