"use client";

import { useState } from "react";
import { ago } from "@/components/admin/errors-tab";
import { type DesignOrder, STEPS, day } from "@/components/billing/design-order";
import { Button, ErrorNote, Loading, inputClass } from "@/components/ui";
import { api } from "@/lib/api";
import { money } from "@/lib/money";
import { useApi } from "@/lib/use-api";
import { confirmAction } from "@/lib/dialog";

interface AdminOrder extends DesignOrder { assigned_to: string | null; internal_notes: string | null; late: boolean }

const LOOK: Record<DesignOrder["status"], string> = {
  paid: "bg-amber-50 text-amber-800", in_progress: "bg-indigo-50 text-indigo-700", review: "bg-violet-50 text-violet-700",
  delivered: "bg-emerald-50 text-emerald-700", cancelled: "bg-slate-100 text-slate-500",
};
const label = (o: DesignOrder) => (o.status === "paid" ? (o.brief_at ? "Ready to start" : "Waiting for brief") : STEPS.find(([k]) => k === o.status)?.[1] ?? "Cancelled");

/** The design packages KIKI's designers deliver: who's on what, what's late, and each conversation. */
export function DesignsTab() {
  const [state, setState] = useState<"open" | "delivered" | "all">("open");
  const { data, error, reload } = useApi<AdminOrder[]>(`/admin/designs?state=${state}`);
  const [open, setOpen] = useState<string>();

  const replace = () => reload();
  const waitingBrief = data?.filter((o) => o.status === "paid" && !o.brief_at).length ?? 0;
  const late = data?.filter((o) => o.late).length ?? 0;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        {(["open", "delivered", "all"] as const).map((k) => (
          <button key={k} onClick={() => setState(k)}
            className={`rounded-full px-3 py-1 text-sm font-medium ring-1 ${state === k ? "bg-slate-900 text-white ring-slate-900" : "bg-white text-slate-600 ring-slate-200"}`}>
            {k === "open" ? "To do" : k === "delivered" ? "Delivered" : "All"}
          </button>
        ))}
        {state === "open" && data && (
          <span className="ml-2 text-sm text-slate-500">{data.length} open{waitingBrief ? ` · ${waitingBrief} waiting for a brief` : ""}{late ? ` · ` : ""}
            {late > 0 && <span className="font-semibold text-rose-700">{late} late</span>}</span>
        )}
      </div>
      {error ? <ErrorNote>{error}</ErrorNote> : !data ? <Loading /> : data.length === 0 ? (
        <p className="rounded-xl bg-slate-50 px-4 py-10 text-center text-sm text-slate-500">{state === "open" ? "No design work waiting. 🎨" : "Nothing here yet."}</p>
      ) : (
        <ul className="divide-y divide-slate-100 rounded-xl bg-white ring-1 ring-slate-200">
          {data.map((o) => (
            <li key={o.id}>
              <button onClick={() => setOpen(open === o.id ? undefined : o.id)} className="flex w-full flex-wrap items-center gap-3 px-4 py-3 text-left hover:bg-slate-50">
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-medium text-slate-900">{o.business_name}</span>
                  <span className="block truncate text-xs text-slate-500">{o.name} · {o.paid_cents ? money(o.paid_cents) : "free / included"} · ordered {ago(o.created_at)}</span>
                </span>
                <span className="text-xs text-slate-500">{o.assigned_to ?? "Unassigned"}</span>
                {o.due_on && <span className={`text-xs ${o.late ? "font-semibold text-rose-700" : "text-slate-500"}`}>due {day(o.due_on)}</span>}
                <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${LOOK[o.status]}`}>{label(o)}</span>
              </button>
              {open === o.id && <OrderPanel order={o} onChange={replace} />}
            </li>
          ))}
        </ul>
      )}
      <AddByHand onDone={reload} />
    </div>
  );
}

function OrderPanel({ order: o, onChange }: { order: AdminOrder; onChange: () => void }) {
  const { data: fields } = useApi<Record<string, string>>("/design-brief-fields");
  const [assigned, setAssigned] = useState(o.assigned_to ?? "");
  const [due, setDue] = useState(o.due_on ?? "");
  const [preview, setPreview] = useState(o.preview_url ?? "");
  const [notes, setNotes] = useState(o.internal_notes ?? "");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();

  async function save(extra: object = {}) {
    setBusy(true);
    setError(undefined);
    try {
      await api(`/admin/designs/${o.id}`, { method: "PATCH", body: JSON.stringify({
        assigned_to: assigned.trim() || null, due_on: due || null, preview_url: preview.trim() || null, internal_notes: notes, ...extra }) });
      setMessage("");
      onChange();
    } catch (e) {
      setError((e as Error).message);
    }
    setBusy(false);
  }

  const next: [string, string] | null = o.status === "paid" ? ["in_progress", "Start designing"] : o.status === "in_progress" ? ["review", "Send preview to the owner"]
    : o.status === "review" ? ["delivered", "Mark live (owner approved by phone/email)"] : null;

  return (
    <div className="grid gap-4 bg-slate-50 px-4 py-4 text-sm md:grid-cols-2">
      <div className="space-y-3">
        <p className="text-xs font-semibold tracking-wide text-slate-500 uppercase">The brief</p>
        {!o.brief_at ? <p className="text-amber-800">They haven&apos;t sent it yet. Nudge them with a message.</p> : (
          <dl className="space-y-2">
            {Object.entries(fields ?? {}).filter(([k]) => o.brief[k]).map(([k, l]) => (
              <div key={k}><dt className="text-xs text-slate-500">{l}</dt><dd className="whitespace-pre-wrap text-slate-800">{o.brief[k]}</dd></div>
            ))}
          </dl>
        )}
        <a href={`/dashboard/${o.business_id}`} className="inline-block text-xs font-medium text-indigo-600 hover:underline"
          onClick={async (e) => {
            e.preventDefault();
            await api(`/admin/businesses/${o.business_id}/support`, { method: "POST", body: JSON.stringify({ reason: `Design order: ${o.name}` }) });
            window.open(`/dashboard/${o.business_id}`, "_blank");
          }}>Open their dashboard (read-only) ↗</a>
        <p className="text-xs font-semibold tracking-wide text-slate-500 uppercase">Conversation</p>
        {o.messages.length === 0 ? <p className="text-slate-500">No messages.</p> : (
          <ul className="space-y-1.5">
            {o.messages.map((m, i) => (
              <li key={i} className={`rounded-lg px-3 py-1.5 ${m.side === "kiki" ? "bg-indigo-50" : "bg-white ring-1 ring-slate-200"}`}>
                <p className="whitespace-pre-wrap text-slate-800">{m.body}</p>
                <p className="text-[11px] text-slate-500">{m.side === "kiki" ? "KIKI" : m.author} · {day(m.created_at)}</p>
              </li>
            ))}
          </ul>
        )}
      </div>
      <div className="space-y-3">
        <label className="block">Designer<input value={assigned} onChange={(e) => setAssigned(e.target.value)} placeholder="their email" className={`mt-1 ${inputClass}`} /></label>
        <label className="block">Due<input type="date" value={due} onChange={(e) => setDue(e.target.value)} className={`mt-1 ${inputClass}`} /></label>
        <label className="block">Preview link<input value={preview} onChange={(e) => setPreview(e.target.value)} placeholder="https://…" className={`mt-1 ${inputClass}`} /></label>
        <label className="block">KIKI-only notes<textarea value={notes} onChange={(e) => setNotes(e.target.value)} rows={2} className={`mt-1 ${inputClass}`} /></label>
        <label className="block">Message to the owner (emailed)<textarea value={message} onChange={(e) => setMessage(e.target.value)} rows={2} className={`mt-1 ${inputClass}`} /></label>
        <div className="flex flex-wrap gap-2">
          <Button variant="secondary" disabled={busy} onClick={() => save(message.trim() ? { message: message.trim() } : {})}>{message.trim() ? "Save and send" : "Save"}</Button>
          {next && <Button disabled={busy} onClick={() => save({ status: next[0], message: message.trim() || null })}>{next[1]}</Button>}
          {o.status !== "delivered" && o.status !== "cancelled" && (
            <button disabled={busy} onClick={async () => { if ((await confirmAction("Cancel this design order? Refund the payment in Stripe separately."))) save({ status: "cancelled" }); }}
              className="text-xs text-slate-400 hover:text-rose-600">Cancel order</button>
          )}
        </div>
        {o.revisions > 0 && <p className="text-xs text-slate-500">Rounds of changes so far: {o.revisions}</p>}
        <ErrorNote>{error}</ErrorNote>
      </div>
    </div>
  );
}

/** For design work sold outside Stripe, or given free. */
function AddByHand({ onDone }: { onDone: () => void }) {
  const { data } = useApi<{ businesses: { id: string; name: string }[] }>("/admin/businesses");
  const [form, setForm] = useState({ business_id: "", kind: "quick", reason: "", paid: "" });
  const [error, setError] = useState<string>();
  async function add() {
    setError(undefined);
    try {
      await api("/admin/designs", { method: "POST", body: JSON.stringify({ business_id: form.business_id, kind: form.kind, reason: form.reason.trim(),
        paid_cents: Math.round(Number(form.paid || 0) * 100) }) });
      setForm({ business_id: "", kind: "quick", reason: "", paid: "" });
      onDone();
    } catch (e) {
      setError((e as Error).message);
    }
  }
  return (
    <details className="text-sm">
      <summary className="cursor-pointer text-slate-500">Add a design order by hand…</summary>
      <div className="mt-2 flex flex-wrap gap-2">
        <select value={form.business_id} onChange={(e) => setForm({ ...form, business_id: e.target.value })} aria-label="Business" className={`w-auto ${inputClass}`}>
          <option value="">Business…</option>
          {data?.businesses.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
        </select>
        <select value={form.kind} onChange={(e) => setForm({ ...form, kind: e.target.value })} aria-label="Package" className={`w-auto ${inputClass}`}>
          <option value="quick">Quick-start</option><option value="custom">Custom</option>
        </select>
        <input value={form.paid} onChange={(e) => setForm({ ...form, paid: e.target.value })} placeholder="Paid $ (0 if free)" aria-label="Paid" className={`w-32 ${inputClass}`} />
        <input value={form.reason} onChange={(e) => setForm({ ...form, reason: e.target.value })} placeholder="Why (e.g. paid by invoice)" aria-label="Reason" className={`min-w-0 flex-1 ${inputClass}`} />
        <Button disabled={!form.business_id || form.reason.trim().length < 3} onClick={add}>Add</Button>
      </div>
      <ErrorNote>{error}</ErrorNote>
    </details>
  );
}
