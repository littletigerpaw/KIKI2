"use client";

import { useState } from "react";
import { ago } from "@/components/admin/errors-tab";
import { Button, ErrorNote, Loading } from "@/components/ui";
import { api } from "@/lib/api";
import { money } from "@/lib/money";
import { useApi } from "@/lib/use-api";
import { confirmAction } from "@/lib/dialog";

export interface BotTask {
  id: string; error_id: string | null; status: "queued" | "working" | "done" | "failed" | "cancelled";
  instructions: string | null; requested_by: string; requested_at: string; started_at: string | null; finished_at: string | null;
  session_id: string | null; progress: string | null; diagnosis: string | null; fix_summary: string | null; files_changed: string[];
  tests: string | null; confidence: "low" | "medium" | "high" | null; branch: string | null; pr_url: string | null;
  cost_cents: number | null; failure: string | null; error_kind: string | null; error_message: string | null; error_where: string | null;
}
interface Settings { auto: boolean; auto_min_count: number; budget_cents: number; paused: boolean }

const STATUS: Record<BotTask["status"], [string, string]> = {
  queued: ["Waiting", "bg-slate-100 text-slate-700"],
  working: ["Working…", "bg-indigo-50 text-indigo-700"],
  done: ["Done", "bg-emerald-50 text-emerald-700"],
  failed: ["Failed", "bg-rose-50 text-rose-700"],
  cancelled: ["Cancelled", "bg-slate-100 text-slate-500"],
};

/** The maintenance bot: its switches and everything it has looked into. */
export function BotTab() {
  const { data: tasks, error, reload } = useApi<BotTask[]>("/admin/bot/tasks");
  const { data: settings, setData: setSettings } = useApi<Settings>("/admin/bot/settings");
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string>();

  async function save(next: Settings) {
    setSaving(true);
    setSaveError(undefined);
    try {
      setSettings(await api<Settings>("/admin/bot/settings", { method: "PUT", body: JSON.stringify(next) }));
    } catch (e) {
      setSaveError((e as Error).message);
    }
    setSaving(false);
  }

  const working = tasks?.some((t) => t.status === "working");
  const spent = (tasks ?? []).reduce((sum, t) => sum + (t.cost_cents ?? 0), 0);

  return (
    <div className="space-y-6">
      <div className="rounded-xl bg-white p-5 ring-1 ring-slate-200">
        <p className="font-semibold text-slate-900">🤖 Maintenance bot</p>
        <p className="mt-1 text-sm text-slate-600">
          Ask it about an error (Errors tab → open one → Ask the bot). Claude reads the code, finds the cause and, when it&apos;s safe,
          writes the fix with a test and opens a pull request on GitHub for you to review. It never changes the live site or merges anything.
        </p>
        {settings && (
          <div className="mt-4 space-y-3 text-sm">
            <label className="flex items-center gap-2">
              <input type="checkbox" checked={!settings.paused} disabled={saving} onChange={(e) => save({ ...settings, paused: !e.target.checked })} />
              <span className="text-slate-800">On (takes work)</span>
            </label>
            <label className="flex flex-wrap items-center gap-2">
              <input type="checkbox" checked={settings.auto} disabled={saving} onChange={(e) => save({ ...settings, auto: e.target.checked })} />
              <span className="text-slate-800">Look into new server errors by itself, once they&apos;ve happened</span>
              <input type="number" min={1} max={1000} value={settings.auto_min_count} disabled={saving} aria-label="Times"
                onChange={(e) => setSettings({ ...settings, auto_min_count: Math.max(1, Number(e.target.value) || 1) })}
                onBlur={() => save(settings)} className="w-16 rounded-md border-0 px-2 py-1 ring-1 ring-slate-300" />
              <span className="text-slate-800">times</span>
            </label>
            <label className="flex flex-wrap items-center gap-2">
              <span className="text-slate-800">Spending limit per investigation</span>
              <span className="text-slate-500">$</span>
              <input type="number" min={0.5} max={100} step={0.5} value={settings.budget_cents / 100} disabled={saving} aria-label="Limit in dollars"
                onChange={(e) => setSettings({ ...settings, budget_cents: Math.round(Math.min(100, Math.max(0.5, Number(e.target.value) || 5)) * 100) })}
                onBlur={() => save(settings)} className="w-20 rounded-md border-0 px-2 py-1 ring-1 ring-slate-300" />
              <span className="text-xs text-slate-500">Claude usage is billed to your Anthropic account. Spent so far (shown below): {money(spent)}</span>
            </label>
            <ErrorNote>{saveError}</ErrorNote>
          </div>
        )}
      </div>

      <section>
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-semibold text-slate-900">What it has looked into</h2>
          <button onClick={reload} className="text-sm font-medium text-slate-600 hover:text-indigo-600">{working ? "Refresh (it's working)" : "Refresh"}</button>
        </div>
        {error ? <ErrorNote>{error}</ErrorNote> : !tasks ? <Loading /> : tasks.length === 0 ? (
          <div className="mt-2 rounded-xl bg-slate-50 p-5 text-sm text-slate-600">
            <p className="font-medium text-slate-900">Nothing yet.</p>
            <p className="mt-1">To start the bot: make a <b>Read and write</b> key in the Bot keys tab, put it in <code>bot/.env</code> with your Anthropic and GitHub keys
              (see <code>bot/README.md</code>), then run <code>uv run kiki-bot setup</code> once and <code>uv run kiki-bot watch</code>.</p>
          </div>
        ) : (
          <ul className="mt-2 space-y-3">{tasks.map((t) => <TaskCard key={t.id} task={t} onChange={reload} />)}</ul>
        )}
      </section>
    </div>
  );
}

/** One investigation: status while it works, then the diagnosis, the fix and the pull request. */
export function TaskCard({ task: t, onChange }: { task: BotTask; onChange: () => void }) {
  const [open, setOpen] = useState(t.status === "working" || t.status === "queued");
  const [label, look] = STATUS[t.status];
  async function cancel() {
    if (!(await confirmAction("Stop this investigation?"))) return;
    await api(`/admin/bot/tasks/${t.id}/cancel`, { method: "POST" });
    onChange();
  }
  return (
    <li className="rounded-xl bg-white ring-1 ring-slate-200">
      <button onClick={() => setOpen(!open)} className="flex w-full items-start gap-3 px-4 py-3 text-left">
        <span className={`mt-0.5 shrink-0 rounded-full px-2 py-0.5 text-xs font-semibold ${look}`}>{label}</span>
        <span className="min-w-0 flex-1">
          <span className="block truncate font-mono text-sm text-slate-900">{t.error_kind ? <><b>{t.error_kind}</b>: {t.error_message}</> : "Task"}</span>
          <span className="block truncate text-xs text-slate-500">
            {t.status === "working" && t.progress ? t.progress : `${t.requested_by === "auto" ? "Picked up automatically" : `Asked by ${t.requested_by}`} · ${ago(t.requested_at)}`}
          </span>
        </span>
        {t.pr_url && <span className="shrink-0 rounded-full bg-violet-50 px-2 py-0.5 text-xs font-semibold text-violet-700">Pull request</span>}
        {t.cost_cents !== null && <span className="shrink-0 text-xs tabular-nums text-slate-500">{money(t.cost_cents)}</span>}
      </button>
      {open && (
        <div className="space-y-3 border-t border-slate-100 px-4 py-3 text-sm">
          {t.instructions && <p className="text-slate-600"><span className="font-medium text-slate-900">Your notes: </span>{t.instructions}</p>}
          {t.failure && <p className="text-rose-700">{t.failure}</p>}
          {t.diagnosis && <Block title="What's wrong">{t.diagnosis}</Block>}
          {t.fix_summary && <Block title={t.pr_url ? "The fix" : "Suggested fix"}>{t.fix_summary}</Block>}
          {t.tests && <Block title="Tests">{t.tests}</Block>}
          {t.files_changed.length > 0 && <p className="font-mono text-xs text-slate-500">{t.files_changed.join(" · ")}</p>}
          <div className="flex flex-wrap items-center gap-3">
            {t.pr_url && (
              <a href={t.pr_url} target="_blank" rel="noreferrer" className="rounded-lg bg-slate-900 px-3 py-1.5 font-semibold text-white hover:bg-slate-700">
                Review the pull request ↗
              </a>
            )}
            {t.confidence && <span className="text-xs text-slate-500">Confidence: {t.confidence}</span>}
            {t.session_id && (
              <a href={`https://platform.claude.com/workspaces/default/sessions/${t.session_id}`} target="_blank" rel="noreferrer" className="text-xs text-slate-500 hover:text-indigo-600">
                See what Claude did ↗
              </a>
            )}
            {(t.status === "queued" || t.status === "working") && (
              <Button variant="secondary" onClick={cancel}>Stop</Button>
            )}
          </div>
          {t.pr_url && <p className="text-xs text-slate-500">After you merge it and it&apos;s live, mark the error resolved in the Errors tab.</p>}
        </div>
      )}
    </li>
  );
}

function Block({ title, children }: { title: string; children: string }) {
  return (
    <div>
      <p className="text-xs font-semibold tracking-wide text-slate-500 uppercase">{title}</p>
      <p className="mt-0.5 whitespace-pre-wrap text-slate-800">{children}</p>
    </div>
  );
}
