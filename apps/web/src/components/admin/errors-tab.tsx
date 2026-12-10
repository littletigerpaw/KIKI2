"use client";

import { useState } from "react";
import { type BotTask, TaskCard } from "@/components/admin/bot-tab";
import { ErrorNote, Loading, inputClass } from "@/components/ui";
import { api } from "@/lib/api";
import { useApi } from "@/lib/use-api";

interface ErrorRow {
  id: string; source: "api" | "web"; kind: string; message: string; where: string;
  business_id: string | null; business_name: string | null; user_email: string | null;
  count: number; first_seen: string; last_seen: string; resolved_at: string | null; resolved_by: string | null; note: string | null;
}
interface ErrorDetail extends ErrorRow { traceback: string | null; user_agent: string | null }
interface ErrorList { open: number; new_24h: number; errors: ErrorRow[] }

export function ago(iso: string) {
  const s = (Date.now() - new Date(iso).getTime()) / 1000;
  if (s < 60) return "just now";
  if (s < 3600) return `${Math.floor(s / 60)} min ago`;
  if (s < 86400) return `${Math.floor(s / 3600)} h ago`;
  return `${Math.floor(s / 86400)} d ago`;
}

/** Errors the API hit and browsers reported, grouped, with the traceback and a way to mark them fixed. */
export function ErrorsTab() {
  const [state, setState] = useState<"open" | "resolved" | "all">("open");
  const [source, setSource] = useState("");
  const [q, setQ] = useState("");
  const [search, setSearch] = useState("");
  const params = new URLSearchParams({ state, ...(source ? { source } : {}), ...(search ? { q: search } : {}) });
  const { data, error, reload } = useApi<ErrorList>(`/admin/errors?${params}`);
  const [open, setOpen] = useState<string>();
  const [busy, setBusy] = useState(false);
  const [testNote, setTestNote] = useState<string>();

  async function sendTest() {
    setBusy(true);
    try {
      await api("/admin/errors/test", { method: "POST" });
    } catch (e) {
      setTestNote(`Caught: ${(e as Error).message}`);
    }
    setBusy(false);
    reload();
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <select aria-label="Which errors" value={state} onChange={(e) => setState(e.target.value as typeof state)} className={`w-auto ${inputClass}`}>
          <option value="open">Open</option><option value="resolved">Resolved</option><option value="all">All</option>
        </select>
        <select aria-label="Where" value={source} onChange={(e) => setSource(e.target.value)} className={`w-auto ${inputClass}`}>
          <option value="">API and browsers</option><option value="api">API (server)</option><option value="web">Browsers (pages)</option>
        </select>
        <form onSubmit={(e) => { e.preventDefault(); setSearch(q.trim()); }} className="flex-1">
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search message, page or type…" aria-label="Search errors" className={`max-w-xs ${inputClass}`} />
        </form>
        <button onClick={reload} className="text-sm font-medium text-slate-600 hover:text-indigo-600">Refresh</button>
        <button onClick={sendTest} disabled={busy} className="text-sm font-medium text-slate-400 hover:text-slate-700" title="Raises an error on purpose to check errors are caught">
          Send a test error
        </button>
      </div>
      {testNote && <p className="text-xs text-slate-500">{testNote}</p>}
      {error ? <ErrorNote>{error}</ErrorNote> : !data ? <Loading /> : (
        <>
          <p className="text-sm text-slate-600">
            <span className={`font-semibold ${data.open ? "text-rose-700" : "text-emerald-700"}`}>{data.open} open</span> · {data.new_24h} new in the last day
          </p>
          {data.errors.length === 0 ? (
            <p className="rounded-xl bg-slate-50 px-4 py-10 text-center text-sm text-slate-500">{state === "open" ? "No open errors. 🎉" : "Nothing here."}</p>
          ) : (
            <ul className="divide-y divide-slate-100 rounded-xl bg-white ring-1 ring-slate-200">
              {data.errors.map((e) => (
                <li key={e.id}>
                  <button onClick={() => setOpen(open === e.id ? undefined : e.id)} className="flex w-full items-start gap-3 px-4 py-3 text-left hover:bg-slate-50">
                    <span className={`mt-0.5 rounded px-1.5 py-0.5 text-[10px] font-bold uppercase ${e.source === "api" ? "bg-violet-50 text-violet-700" : "bg-sky-50 text-sky-700"}`}>{e.source}</span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-mono text-sm text-slate-900"><b>{e.kind}</b>: {e.message}</span>
                      <span className="block truncate text-xs text-slate-500">{e.where}{e.business_name ? ` · ${e.business_name}` : ""}</span>
                    </span>
                    <span className="shrink-0 text-right text-xs text-slate-500">
                      <span className="block font-semibold text-slate-900">×{e.count}</span>
                      {ago(e.last_seen)}
                    </span>
                  </button>
                  {open === e.id && <ErrorPanel id={e.id} onChange={reload} />}
                </li>
              ))}
            </ul>
          )}
        </>
      )}
    </div>
  );
}

function ErrorPanel({ id, onChange }: { id: string; onChange: () => void }) {
  const { data: e, error, setData } = useApi<ErrorDetail>(`/admin/errors/${id}`);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);
  if (error) return <div className="px-4 pb-4"><ErrorNote>{error}</ErrorNote></div>;
  if (!e) return <div className="px-4 pb-4"><Loading /></div>;

  async function act(path: string, body?: object) {
    setBusy(true);
    setData(await api<ErrorDetail>(`/admin/errors/${id}/${path}`, { method: "POST", body: body ? JSON.stringify(body) : undefined }));
    setBusy(false);
    onChange();
  }

  // Everything a developer (or a bot) needs to look into it, in one paste.
  const report = [`${e.kind}: ${e.message}`, `Where: ${e.where}`, `Seen ${e.count}× (first ${e.first_seen}, last ${e.last_seen})`,
    e.business_id ? `Business: ${e.business_name ?? ""} ${e.business_id}` : "", e.user_email ? `User: ${e.user_email}` : "",
    e.user_agent ? `Browser: ${e.user_agent}` : "", "", e.traceback ?? ""].filter((l, i) => l || i > 5).join("\n");

  return (
    <div className="space-y-3 bg-slate-50 px-4 py-4 text-sm">
      <dl className="grid gap-x-6 gap-y-1 text-xs sm:grid-cols-2">
        <div><dt className="inline text-slate-500">First seen </dt><dd className="inline text-slate-900">{new Date(e.first_seen).toLocaleString()}</dd></div>
        <div><dt className="inline text-slate-500">Last seen </dt><dd className="inline text-slate-900">{new Date(e.last_seen).toLocaleString()}</dd></div>
        {e.user_email && <div><dt className="inline text-slate-500">Who </dt><dd className="inline text-slate-900">{e.user_email}</dd></div>}
        {e.business_id && <div><dt className="inline text-slate-500">Business </dt><dd className="inline text-slate-900">{e.business_name ?? e.business_id}</dd></div>}
        {e.user_agent && <div className="sm:col-span-2"><dt className="inline text-slate-500">Browser </dt><dd className="inline break-all text-slate-900">{e.user_agent}</dd></div>}
      </dl>
      {e.traceback && (
        <pre className="max-h-96 overflow-auto rounded-lg bg-slate-900 p-3 font-mono text-xs leading-relaxed text-slate-100">{e.traceback}</pre>
      )}
      <AskBot errorId={e.id} />
      <div className="flex flex-wrap items-center gap-2">
        <button onClick={async () => { await navigator.clipboard.writeText(report); setCopied(true); }}
          className="rounded-lg bg-white px-3 py-1.5 font-medium text-slate-700 ring-1 ring-slate-300 hover:ring-slate-400">
          {copied ? "Copied ✓" : "Copy details"}
        </button>
        {e.resolved_at ? (
          <>
            <span className="text-emerald-700">✓ Resolved {new Date(e.resolved_at).toLocaleString()} by {e.resolved_by}{e.note ? `: ${e.note}` : ""}</span>
            <button disabled={busy} onClick={() => act("reopen")} className="font-medium text-slate-500 hover:text-slate-800">Reopen</button>
          </>
        ) : (
          <>
            <input value={note} onChange={(ev) => setNote(ev.target.value)} placeholder="What fixed it (optional)" aria-label="Fix note" className={`min-w-0 flex-1 ${inputClass}`} />
            <button disabled={busy} onClick={() => act("resolve", { note: note.trim() || null })}
              className="rounded-lg bg-emerald-600 px-3 py-1.5 font-semibold text-white hover:bg-emerald-500 disabled:opacity-50">
              Mark resolved
            </button>
          </>
        )}
      </div>
    </div>
  );
}

/** Hand this error to the maintenance bot, and see what it found before. */
function AskBot({ errorId }: { errorId: string }) {
  const { data: tasks, reload } = useApi<BotTask[]>(`/admin/bot/tasks?error_id=${errorId}`);
  const [notes, setNotes] = useState("");
  const [asking, setAsking] = useState(false);
  const [error, setError] = useState<string>();
  const busy = tasks?.some((t) => t.status === "queued" || t.status === "working");

  async function ask() {
    setError(undefined);
    try {
      await api(`/admin/errors/${errorId}/bot`, { method: "POST", body: JSON.stringify({ instructions: notes.trim() || null }) });
      setAsking(false);
      setNotes("");
      reload();
    } catch (e) {
      setError((e as Error).message);
    }
  }

  return (
    <div className="space-y-2">
      {tasks && tasks.length > 0 && <ul className="space-y-2">{tasks.map((t) => <TaskCard key={t.id} task={t} onChange={reload} />)}</ul>}
      {!busy && (asking ? (
        <div className="space-y-2 rounded-lg bg-white p-3 ring-1 ring-slate-200">
          <textarea value={notes} onChange={(ev) => setNotes(ev.target.value)} rows={2} aria-label="Notes for the bot"
            placeholder="Anything it should know (optional), e.g. 'happens only for restaurants'"
            className={inputClass} />
          <div className="flex gap-2">
            <button onClick={ask} className="rounded-lg bg-indigo-600 px-3 py-1.5 font-semibold text-white hover:bg-indigo-500">Send to the bot</button>
            <button onClick={() => setAsking(false)} className="text-slate-500 hover:text-slate-800">Cancel</button>
          </div>
        </div>
      ) : (
        <button onClick={() => setAsking(true)} className="rounded-lg bg-indigo-50 px-3 py-1.5 font-medium text-indigo-700 ring-1 ring-indigo-200 hover:bg-indigo-100">
          🤖 {tasks && tasks.length > 0 ? "Ask the bot again" : "Ask the bot to fix this"}
        </button>
      ))}
      <ErrorNote>{error}</ErrorNote>
    </div>
  );
}
