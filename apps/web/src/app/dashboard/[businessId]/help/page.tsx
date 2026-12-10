"use client";

import { useState, type FormEvent } from "react";
import { useBusiness } from "@/components/business-context";
import { Button, ErrorNote, Loading, inputClass } from "@/components/ui";
import { api } from "@/lib/api";
import { useApi } from "@/lib/use-api";

interface Message { side: "business" | "kiki"; author: string; body: string; created_at: string }
interface Ticket {
  id: string; number: number; requester: string; topic: string; subject: string; status: "open" | "waiting" | "closed";
  created_at: string; updated_at: string; messages: Message[];
}

const STATUS: Record<Ticket["status"], [string, string]> = {
  open: ["Waiting for KIKI", "bg-amber-50 text-amber-800"],
  waiting: ["KIKI replied", "bg-indigo-50 text-indigo-700"],
  closed: ["Solved", "bg-slate-100 text-slate-500"],
};
const when = (iso: string) => new Date(iso).toLocaleString(undefined, { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });

/** Ask KIKI for help, and see the answers. */
export default function HelpPage() {
  const { business } = useBusiness();
  const base = `/businesses/${business.id}/support`;
  const { data: tickets, error, reload } = useApi<Ticket[]>(base);
  const { data: topics } = useApi<Record<string, string>>("/support-topics");
  const [writing, setWriting] = useState(false);
  const [open, setOpen] = useState<string>();

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900">Help & support</h1>
          <p className="text-sm text-slate-500">Ask the KIKI team anything. We reply here and by email, usually within one business day.</p>
        </div>
        {!writing && <Button onClick={() => setWriting(true)}>Ask for help</Button>}
      </div>

      {writing && topics && <NewRequest base={base} topics={topics} onDone={(id) => { setWriting(false); setOpen(id); reload(); }} onCancel={() => setWriting(false)} />}

      {error ? <ErrorNote>{error}</ErrorNote> : !tickets ? <Loading /> : tickets.length === 0 ? (
        !writing && <p className="rounded-xl bg-slate-50 px-4 py-10 text-center text-sm text-slate-500">No requests yet. If anything is confusing or not working, tell us.</p>
      ) : (
        <ul className="space-y-3">
          {tickets.map((t) => (
            <li key={t.id} className="rounded-xl bg-white ring-1 ring-slate-200">
              <button onClick={() => setOpen(open === t.id ? undefined : t.id)} className="flex w-full items-center gap-3 px-4 py-3 text-left">
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-medium text-slate-900">{t.subject}</span>
                  <span className="block text-xs text-slate-500">#{t.number} · {t.requester} · {when(t.updated_at)}</span>
                </span>
                <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${STATUS[t.status][1]}`}>{STATUS[t.status][0]}</span>
              </button>
              {open === t.id && <Conversation base={base} ticket={t} onChange={reload} />}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function NewRequest({ base, topics, onDone, onCancel }: { base: string; topics: Record<string, string>; onDone: (id: string) => void; onCancel: () => void }) {
  const [form, setForm] = useState({ topic: "question", subject: "", body: "" });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  async function send(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(undefined);
    try {
      // The page they came from, so KIKI can look at the same thing.
      const from = document.referrer && new URL(document.referrer).origin === window.location.origin ? new URL(document.referrer).pathname : null;
      const t = await api<Ticket>(base, { method: "POST", body: JSON.stringify({ ...form, subject: form.subject.trim(), body: form.body.trim(), page: from }) });
      onDone(t.id);
    } catch (ex) {
      setError((ex as Error).message);
      setBusy(false);
    }
  }
  return (
    <form onSubmit={send} className="space-y-3 rounded-xl bg-white p-5 ring-1 ring-slate-200">
      <label className="block text-sm font-medium text-slate-700">What&apos;s it about?
        <select value={form.topic} onChange={(e) => setForm({ ...form, topic: e.target.value })} className={`mt-1 ${inputClass}`}>
          {Object.entries(topics).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
        </select>
      </label>
      <label className="block text-sm font-medium text-slate-700">Subject
        <input value={form.subject} onChange={(e) => setForm({ ...form, subject: e.target.value })} required minLength={3} maxLength={200}
          placeholder="e.g. Can't add a second location" className={`mt-1 ${inputClass}`} />
      </label>
      <label className="block text-sm font-medium text-slate-700">Tell us more
        <textarea value={form.body} onChange={(e) => setForm({ ...form, body: e.target.value })} required minLength={3} rows={5}
          placeholder={form.topic === "problem" ? "What were you doing, what did you expect, and what happened instead?" : "The more detail, the faster we can help."}
          className={`mt-1 ${inputClass}`} />
      </label>
      <div className="flex gap-2">
        <Button type="submit" disabled={busy}>{busy ? "Sending…" : "Send to KIKI"}</Button>
        <Button type="button" variant="secondary" onClick={onCancel}>Cancel</Button>
      </div>
      <ErrorNote>{error}</ErrorNote>
    </form>
  );
}

function Conversation({ base, ticket: t, onChange }: { base: string; ticket: Ticket; onChange: () => void }) {
  const [reply, setReply] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  async function act(path: string, body?: object) {
    setBusy(true);
    setError(undefined);
    try {
      await api(`${base}/${t.id}${path}`, { method: "POST", body: body ? JSON.stringify(body) : undefined });
      setReply("");
      onChange();
    } catch (ex) {
      setError((ex as Error).message);
    }
    setBusy(false);
  }
  return (
    <div className="space-y-3 border-t border-slate-100 px-4 py-4 text-sm">
      <ul className="space-y-2">
        {t.messages.map((m, i) => (
          <li key={i} className={`max-w-[85%] rounded-xl px-3 py-2 ${m.side === "business" ? "ml-auto bg-indigo-600 text-white" : "bg-slate-100 text-slate-800"}`}>
            <p className="whitespace-pre-wrap">{m.body}</p>
            <p className={`mt-0.5 text-[11px] ${m.side === "business" ? "text-indigo-100" : "text-slate-500"}`}>{m.side === "kiki" ? "KIKI support" : m.author} · {when(m.created_at)}</p>
          </li>
        ))}
      </ul>
      <form onSubmit={(e) => { e.preventDefault(); if (reply.trim()) act("/reply", { body: reply.trim() }); }} className="flex gap-2">
        <input value={reply} onChange={(e) => setReply(e.target.value)} placeholder={t.status === "closed" ? "Reply to reopen it…" : "Write a reply…"} aria-label="Reply" className={inputClass} />
        <Button type="submit" variant="secondary" disabled={busy || !reply.trim()}>Send</Button>
      </form>
      {t.status !== "closed" && <button onClick={() => act("/close")} disabled={busy} className="text-xs font-medium text-slate-500 hover:text-emerald-700">✓ It&apos;s solved, close it</button>}
      <ErrorNote>{error}</ErrorNote>
    </div>
  );
}
