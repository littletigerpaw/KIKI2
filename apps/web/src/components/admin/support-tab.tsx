"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { ago } from "@/components/admin/errors-tab";
import { Button, ErrorNote, Loading, inputClass } from "@/components/ui";
import { api } from "@/lib/api";
import { useApi } from "@/lib/use-api";

interface Message { side: "business" | "kiki"; author: string; body: string; internal: boolean; created_at: string }
interface Ticket {
  id: string; number: number; business_id: string; business_name: string; requester: string; topic: string; subject: string;
  page: string | null; status: "open" | "waiting" | "closed"; assigned_to: string | null; last_from: string | null;
  created_at: string; updated_at: string; messages: Message[];
}
interface Inbox { open: number; waiting: number; tickets: Ticket[] }

const TOPIC: Record<string, string> = { question: "Question", problem: "Problem", billing: "Billing", idea: "Idea" };
const STATES: [string, string][] = [["open", "Needs a reply"], ["waiting", "Waiting on them"], ["closed", "Closed"], ["all", "All"]];

/** Requests from businesses: reply (emailed), private notes, who's on it, and their dashboard one click away. */
export function SupportTab() {
  const [state, setState] = useState("open");
  const { data, error, reload } = useApi<Inbox>(`/admin/support?state=${state}`);
  const [open, setOpen] = useState<string>();

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        {STATES.map(([k, l]) => (
          <button key={k} onClick={() => setState(k)}
            className={`rounded-full px-3 py-1 text-sm font-medium ring-1 ${state === k ? "bg-slate-900 text-white ring-slate-900" : "bg-white text-slate-600 ring-slate-200"}`}>
            {l}{k === "open" && data ? ` · ${data.open}` : k === "waiting" && data ? ` · ${data.waiting}` : ""}
          </button>
        ))}
        <button onClick={reload} className="ml-auto text-sm font-medium text-slate-600 hover:text-indigo-600">Refresh</button>
      </div>
      {error ? <ErrorNote>{error}</ErrorNote> : !data ? <Loading /> : data.tickets.length === 0 ? (
        <p className="rounded-xl bg-slate-50 px-4 py-10 text-center text-sm text-slate-500">{state === "open" ? "Nobody is waiting for a reply. 🎉" : "Nothing here."}</p>
      ) : (
        <ul className="divide-y divide-slate-100 rounded-xl bg-white ring-1 ring-slate-200">
          {data.tickets.map((t) => (
            <li key={t.id}>
              <button onClick={() => setOpen(open === t.id ? undefined : t.id)} className="flex w-full flex-wrap items-center gap-3 px-4 py-3 text-left hover:bg-slate-50">
                <span className="rounded bg-slate-100 px-1.5 py-0.5 text-xs font-semibold text-slate-600">{TOPIC[t.topic] ?? t.topic}</span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-medium text-slate-900">{t.subject}</span>
                  <span className="block truncate text-xs text-slate-500">#{t.number} · {t.business_name} · {t.requester}</span>
                </span>
                <span className="text-xs text-slate-500">{t.assigned_to ?? "Unassigned"}</span>
                <span className="text-xs text-slate-500">{ago(t.updated_at)}</span>
              </button>
              {open === t.id && <TicketPanel ticket={t} onChange={reload} />}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function TicketPanel({ ticket: t, onChange }: { ticket: Ticket; onChange: () => void }) {
  const router = useRouter();
  const [body, setBody] = useState("");
  const [assigned, setAssigned] = useState(t.assigned_to ?? "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();

  async function send(extra: { internal?: boolean; then?: string } = {}) {
    setBusy(true);
    setError(undefined);
    try {
      await api(`/admin/support/${t.id}`, { method: "POST", body: JSON.stringify({ body: body.trim(), assigned_to: assigned.trim() || null, ...extra }) });
      setBody("");
      onChange();
    } catch (ex) {
      setError((ex as Error).message);
    }
    setBusy(false);
  }

  async function lookAtDashboard() {
    try {
      await api(`/admin/businesses/${t.business_id}/support`, { method: "POST", body: JSON.stringify({ reason: `Support request #${t.number}: ${t.subject}`.slice(0, 500) }) });
      router.push(t.page && t.page.startsWith(`/dashboard/${t.business_id}`) ? t.page : `/dashboard/${t.business_id}`);
    } catch (ex) {
      setError((ex as Error).message);
    }
  }

  return (
    <div className="space-y-3 bg-slate-50 px-4 py-4 text-sm">
      <div className="flex flex-wrap items-center gap-3 text-xs text-slate-500">
        <span>Opened {ago(t.created_at)}{t.page ? ` · from ${t.page}` : ""}</span>
        <button onClick={lookAtDashboard} className="rounded-lg bg-indigo-600 px-2.5 py-1 font-semibold text-white hover:bg-indigo-500">🔍 See their dashboard{t.page ? " (that page)" : ""}</button>
      </div>
      <ul className="space-y-2">
        {t.messages.map((m, i) => (
          <li key={i} className={`max-w-[85%] rounded-xl px-3 py-2 ${m.internal ? "ml-auto bg-amber-50 ring-1 ring-amber-200" : m.side === "kiki" ? "ml-auto bg-indigo-600 text-white" : "bg-white ring-1 ring-slate-200"}`}>
            <p className="whitespace-pre-wrap">{m.body}</p>
            <p className={`mt-0.5 text-[11px] ${!m.internal && m.side === "kiki" ? "text-indigo-100" : "text-slate-500"}`}>
              {m.internal ? "🔒 KIKI note · " : ""}{m.author} · {ago(m.created_at)}
            </p>
          </li>
        ))}
      </ul>
      <textarea value={body} onChange={(e) => setBody(e.target.value)} rows={3} placeholder={`Reply to ${t.requester} (emailed), or a private note`} aria-label="Reply" className={inputClass} />
      <div className="flex flex-wrap items-center gap-2">
        <Button disabled={busy || !body.trim()} onClick={() => send()}>Send reply</Button>
        <Button variant="secondary" disabled={busy || !body.trim()} onClick={() => send({ then: "closed" })}>Reply and close</Button>
        <button disabled={busy || !body.trim()} onClick={() => send({ internal: true })} className="text-xs font-medium text-amber-700 hover:underline disabled:opacity-40">🔒 Save as private note</button>
        <span className="ml-auto flex items-center gap-2">
          <input value={assigned} onChange={(e) => setAssigned(e.target.value)} onBlur={() => assigned !== (t.assigned_to ?? "") && send()} placeholder="Who's on it (email)"
            aria-label="Assigned to" className="w-48 rounded-lg border-0 px-2 py-1 text-xs ring-1 ring-slate-300" />
          {t.status !== "closed" ? (
            <button disabled={busy} onClick={() => send({ then: "closed" })} className="text-xs text-slate-500 hover:text-slate-800">Close</button>
          ) : (
            <button disabled={busy} onClick={() => send({ then: "open" })} className="text-xs text-slate-500 hover:text-slate-800">Reopen</button>
          )}
        </span>
      </div>
      <ErrorNote>{error}</ErrorNote>
    </div>
  );
}
