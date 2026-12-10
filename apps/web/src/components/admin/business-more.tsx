"use client";

import { useState, type FormEvent } from "react";
import { ago } from "@/components/admin/errors-tab";
import { Button, ErrorNote, Loading, inputClass } from "@/components/ui";
import { api } from "@/lib/api";
import { confirmAction } from "@/lib/dialog";
import { useApi } from "@/lib/use-api";

interface Detail {
  team: { email: string; role: string }[];
  payments: { connected: boolean; ready: boolean | null; needs_info: number | null; problem: string | null };
  domains: { hostname: string; kind: string; verified: boolean; is_primary: boolean }[];
  notes: { id: string; author: string; body: string; created_at: string }[];
  errors: { id: string; kind: string; message: string; count: number; last_seen: string; resolved: boolean }[];
  support_visits: { admin: string; reason: string; created_at: string }[];
  design: { id: string; kind: string; status: string } | null;
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="rounded-lg bg-white p-3 ring-1 ring-slate-200">
      <h3 className="text-xs font-semibold tracking-wide text-slate-500 uppercase">{title}</h3>
      <div className="mt-2">{children}</div>
    </section>
  );
}

/** The rest of what KIKI knows about one business: team, payouts, domains, private notes, emails, errors, visits. */
export function BusinessMore({ businessId }: { businessId: string }) {
  const { data: d, error, reload } = useApi<Detail>(`/admin/businesses/${businessId}`);
  if (error) return <ErrorNote>{error}</ErrorNote>;
  if (!d) return <Loading />;

  const pay = d.payments;
  const payLine = !pay.connected ? ["Not set up yet: they can't take card payments online", "text-amber-800"]
    : pay.ready === null ? [`Connected (couldn't check: ${pay.problem ?? "unknown"})`, "text-slate-600"]
      : pay.ready ? [`Ready to take cards${pay.needs_info ? ` · ${pay.needs_info} thing(s) for them to fill in on Stripe` : ""}`, "text-emerald-700"]
        : [`Connected, not ready yet${pay.needs_info ? `: ${pay.needs_info} thing(s) to fill in on Stripe` : ""}`, "text-amber-800"];

  return (
    <div className="grid gap-3 md:grid-cols-2">
      <Section title="Team">
        <ul className="space-y-0.5">{d.team.map((m) => <li key={m.email}><span className="text-slate-900">{m.email}</span> <span className="text-xs text-slate-500">{m.role}</span></li>)}</ul>
        <EmailOwners businessId={businessId} onSent={reload} />
      </Section>
      <Section title="Payments & addresses">
        <p className={payLine[1]}>💳 {payLine[0]}</p>
        <ul className="mt-2 space-y-0.5">
          {d.domains.map((x) => (
            <li key={x.hostname} className="flex items-center gap-2">
              <span className={x.verified ? "text-emerald-600" : "text-amber-600"}>{x.verified ? "✓" : "…"}</span>
              <span className="text-slate-900">{x.hostname}</span>
              <span className="text-xs text-slate-500">{x.kind === "custom" ? "their domain" : "KIKI address"}{x.is_primary ? " · main" : ""}{!x.verified ? " · not connected yet" : ""}</span>
            </li>
          ))}
        </ul>
        {d.design && <p className="mt-2 text-slate-600">🎨 {d.design.kind === "quick" ? "Quick-start" : "Custom"} design: {d.design.status.replace("_", " ")} (see Designs)</p>}
      </Section>
      <Section title="KIKI notes (private)">
        <Notes businessId={businessId} notes={d.notes} onChange={reload} />
      </Section>
      <Section title="Errors & support visits">
        {d.errors.length === 0 ? <p className="text-slate-500">No errors at this business. 🎉</p> : (
          <ul className="space-y-1">
            {d.errors.map((e) => (
              <li key={e.id} className="truncate font-mono text-xs">
                <span className={e.resolved ? "text-slate-400 line-through" : "text-rose-700"}>{e.kind}</span> <span className="text-slate-700">{e.message}</span>
                <span className="text-slate-400"> ×{e.count} · {ago(e.last_seen)}</span>
              </li>
            ))}
          </ul>
        )}
        {d.support_visits.length > 0 && (
          <ul className="mt-2 space-y-0.5 border-t border-slate-100 pt-2 text-xs text-slate-500">
            {d.support_visits.map((v, i) => <li key={i}>🔍 {v.admin} · {ago(v.created_at)}: {v.reason}</li>)}
          </ul>
        )}
      </Section>
    </div>
  );
}

function Notes({ businessId, notes, onChange }: { businessId: string; notes: Detail["notes"]; onChange: () => void }) {
  const [body, setBody] = useState("");
  const [error, setError] = useState<string>();
  async function add(e: FormEvent) {
    e.preventDefault();
    setError(undefined);
    try {
      await api(`/admin/businesses/${businessId}/notes`, { method: "POST", body: JSON.stringify({ body: body.trim() }) });
      setBody("");
      onChange();
    } catch (ex) {
      setError((ex as Error).message);
    }
  }
  async function remove(id: string) {
    if (!(await confirmAction("Delete this note?", { danger: true, okLabel: "Delete" }))) return;
    await api(`/admin/businesses/${businessId}/notes/${id}`, { method: "DELETE" });
    onChange();
  }
  return (
    <>
      <form onSubmit={add} className="flex gap-2">
        <input value={body} onChange={(e) => setBody(e.target.value)} placeholder="e.g. Called 12/9 about the menu bug" aria-label="New note" className={inputClass} />
        <Button type="submit" variant="secondary" disabled={!body.trim()}>Add</Button>
      </form>
      <ErrorNote>{error}</ErrorNote>
      {notes.length > 0 && (
        <ul className="mt-2 max-h-60 space-y-2 overflow-y-auto">
          {notes.map((n) => (
            <li key={n.id} className="group">
              <p className="whitespace-pre-wrap text-slate-800">{n.body}</p>
              <p className="text-[11px] text-slate-400">{n.author} · {ago(n.created_at)}
                <button onClick={() => remove(n.id)} className="ml-2 hidden text-slate-400 hover:text-rose-600 group-hover:inline">delete</button></p>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}

function EmailOwners({ businessId, onSent }: { businessId: string; onSent: () => void }) {
  const [open, setOpen] = useState(false);
  const [subject, setSubject] = useState("");
  const [body, setBody] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const [sent, setSent] = useState<string>();

  async function send(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(undefined);
    try {
      const res = await api<{ sent_to: string[] }>(`/admin/businesses/${businessId}/email`, { method: "POST", body: JSON.stringify({ subject: subject.trim(), body: body.trim() }) });
      setSent(`Sent to ${res.sent_to.join(", ")}. A copy is in the notes.`);
      setOpen(false);
      setSubject("");
      setBody("");
      onSent();
    } catch (ex) {
      setError((ex as Error).message);
    }
    setBusy(false);
  }

  if (!open) {
    return (
      <div className="mt-2">
        <button onClick={() => { setOpen(true); setSent(undefined); }} className="rounded-lg bg-white px-3 py-1.5 font-medium text-slate-700 ring-1 ring-slate-300 hover:ring-slate-400">✉️ Email the owner</button>
        {sent && <p className="mt-1 text-xs text-emerald-700">{sent}</p>}
      </div>
    );
  }
  return (
    <form onSubmit={send} className="mt-2 space-y-2">
      <input value={subject} onChange={(e) => setSubject(e.target.value)} placeholder="Subject" aria-label="Subject" required className={inputClass} />
      <textarea value={body} onChange={(e) => setBody(e.target.value)} rows={5} placeholder="Your message (from the KIKI team, to the owners and admins)" aria-label="Message" required className={inputClass} />
      <div className="flex gap-2">
        <Button type="submit" disabled={busy || !subject.trim() || !body.trim()}>{busy ? "Sending…" : "Send"}</Button>
        <Button type="button" variant="secondary" onClick={() => setOpen(false)}>Cancel</Button>
      </div>
      <ErrorNote>{error}</ErrorNote>
    </form>
  );
}
