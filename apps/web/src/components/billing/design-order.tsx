"use client";

import { useState } from "react";
import { Button, ErrorNote, Loading, inputClass } from "@/components/ui";
import { api } from "@/lib/api";
import { useApi } from "@/lib/use-api";
import { confirmAction } from "@/lib/dialog";

export interface DesignMessage { side: "owner" | "kiki"; author: string; body: string; created_at: string }
export interface DesignOrder {
  id: string; business_id: string; business_name: string; kind: "quick" | "custom"; name: string;
  status: "paid" | "in_progress" | "review" | "delivered" | "cancelled"; paid_cents: number;
  brief: Record<string, string>; brief_at: string | null; due_on: string | null; preview_url: string | null;
  revisions: number; created_at: string; updated_at: string; delivered_at: string | null; messages: DesignMessage[];
}

export const STEPS: [DesignOrder["status"], string][] = [["paid", "Paid"], ["in_progress", "Designing"], ["review", "Your review"], ["delivered", "Live"]];

export const day = (d: string) => new Date(d.length === 10 ? `${d}T12:00:00` : d).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" });

/** Where the design package is, what to do next, and a conversation with KIKI's designers. */
export function DesignOrderPanel({ businessId, owner }: { businessId: string; owner: boolean }) {
  const base = `/businesses/${businessId}/design-order`;
  const { data: order, error, setData } = useApi<DesignOrder | null>(base);
  const { data: fields } = useApi<Record<string, string>>("/design-brief-fields");
  const [editing, setEditing] = useState(false);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState<string>();

  if (error) return <ErrorNote>{error}</ErrorNote>;
  if (order === undefined || !fields) return <Loading />;
  if (order === null) return <p className="text-sm text-slate-600">Your design package is set up. Our team will be in touch.</p>;

  async function act(path: string, body?: object) {
    setBusy(true);
    setActionError(undefined);
    try {
      setData(await api<DesignOrder>(`${base}${path}`, { method: path === "/brief" ? "PUT" : "POST", body: body ? JSON.stringify(body) : undefined }));
      return true;
    } catch (e) {
      setActionError((e as Error).message);
      return false;
    } finally {
      setBusy(false);
    }
  }

  const step = STEPS.findIndex(([k]) => k === order.status);
  const needsBrief = !order.brief_at;

  return (
    <div className="space-y-5 text-sm">
      <div>
        <p className="font-semibold text-slate-900">{order.name}</p>
        <ol className="mt-3 grid grid-cols-4 gap-1" aria-label="Progress">
          {STEPS.map(([k, label], i) => (
            <li key={k} className={`border-t-4 pt-1.5 text-xs ${i <= step ? "border-indigo-600 font-semibold text-indigo-700" : "border-slate-200 text-slate-400"}`}>{label}</li>
          ))}
        </ol>
      </div>

      {needsBrief && !editing && (
        <div className="rounded-lg bg-amber-50 p-4 ring-1 ring-amber-200">
          <p className="font-semibold text-amber-900">Next: tell our designers about your business</p>
          <p className="mt-1 text-amber-900">It takes about 5 minutes. We start as soon as we have it.</p>
          <Button className="mt-3" onClick={() => setEditing(true)}>Fill in the brief</Button>
        </div>
      )}
      {order.status === "paid" && order.brief_at && <p className="text-slate-600">Thanks, we have your brief. Our designers will start shortly and let you know.</p>}
      {order.status === "in_progress" && (
        <p className="text-slate-600">Our designers are working on your site{order.due_on ? `. You'll have a preview by ${day(order.due_on)}` : ""}. Nothing goes live until you approve it.</p>
      )}
      {order.status === "review" && (
        <div className="rounded-lg bg-indigo-50 p-4 ring-1 ring-indigo-200">
          <p className="font-semibold text-indigo-900">Your design is ready to review</p>
          {order.preview_url && <a href={order.preview_url} target="_blank" rel="noreferrer" className="mt-2 inline-block font-semibold text-indigo-700 hover:underline">Open the preview ↗</a>}
          {owner ? (
            <div className="mt-3 space-y-2">
              <textarea value={message} onChange={(e) => setMessage(e.target.value)} rows={2} placeholder="What should we change? (leave empty to approve)" aria-label="Changes" className={inputClass} />
              <div className="flex flex-wrap gap-2">
                <Button disabled={busy} onClick={async () => { if ((await confirmAction("Approve this design? We'll put it live."))) act("/approve"); }}>Approve and go live</Button>
                <Button variant="secondary" disabled={busy || !message.trim()} onClick={async () => { if (await act("/changes", { body: message.trim() })) setMessage(""); }}>Ask for changes</Button>
              </div>
            </div>
          ) : <p className="mt-2 text-indigo-900">The owner approves it or asks for changes.</p>}
        </div>
      )}
      {order.status === "delivered" && <p className="text-slate-600">Your new design went live {order.delivered_at ? day(order.delivered_at) : ""}. You can keep adjusting it in KIKI Studio anytime.</p>}

      {editing ? (
        <BriefForm fields={fields} initial={order.brief} busy={busy}
          onCancel={() => setEditing(false)} onSave={async (brief) => { if (await act("/brief", brief)) setEditing(false); }} />
      ) : order.brief_at && (
        <details className="rounded-lg bg-slate-50 p-3">
          <summary className="cursor-pointer font-medium text-slate-800">Your brief</summary>
          <dl className="mt-2 space-y-2">
            {Object.entries(fields).filter(([k]) => order.brief[k]).map(([k, label]) => (
              <div key={k}><dt className="text-xs text-slate-500">{label}</dt><dd className="whitespace-pre-wrap text-slate-800">{order.brief[k]}</dd></div>
            ))}
          </dl>
          {order.status !== "delivered" && <button onClick={() => setEditing(true)} className="mt-2 text-xs font-medium text-indigo-600 hover:underline">Edit the brief</button>}
        </details>
      )}

      <section>
        <p className="font-medium text-slate-900">Messages with our designers</p>
        {order.messages.length === 0 ? <p className="mt-1 text-slate-500">No messages yet. Questions? Write to us here.</p> : (
          <ul className="mt-2 space-y-2">
            {order.messages.map((m, i) => (
              <li key={i} className={`max-w-[85%] rounded-xl px-3 py-2 ${m.side === "owner" ? "ml-auto bg-indigo-600 text-white" : "bg-slate-100 text-slate-800"}`}>
                <p className="whitespace-pre-wrap">{m.body}</p>
                <p className={`mt-0.5 text-[11px] ${m.side === "owner" ? "text-indigo-100" : "text-slate-500"}`}>{m.side === "kiki" ? "KIKI design team" : m.author} · {day(m.created_at)}</p>
              </li>
            ))}
          </ul>
        )}
        {order.status !== "review" && order.status !== "cancelled" && (
          <form onSubmit={async (e) => { e.preventDefault(); if (message.trim() && await act("/messages", { body: message.trim() })) setMessage(""); }} className="mt-2 flex gap-2">
            <input value={message} onChange={(e) => setMessage(e.target.value)} placeholder="Write a message…" aria-label="Message" className={inputClass} />
            <Button type="submit" variant="secondary" disabled={busy || !message.trim()}>Send</Button>
          </form>
        )}
      </section>
      <ErrorNote>{actionError}</ErrorNote>
    </div>
  );
}

function BriefForm({ fields, initial, busy, onSave, onCancel }: {
  fields: Record<string, string>; initial: Record<string, string>; busy: boolean;
  onSave: (brief: Record<string, string>) => void; onCancel: () => void;
}) {
  const [brief, setBrief] = useState<Record<string, string>>(() => Object.fromEntries(Object.keys(fields).map((k) => [k, initial[k] ?? ""])));
  return (
    <form onSubmit={(e) => { e.preventDefault(); onSave(brief); }} className="space-y-3 rounded-lg bg-slate-50 p-4">
      <p className="font-semibold text-slate-900">Your design brief</p>
      {Object.entries(fields).map(([k, label]) => (
        <label key={k} className="block">
          <span className="text-slate-700">{label}{k === "about" && " *"}</span>
          <textarea value={brief[k]} onChange={(e) => setBrief({ ...brief, [k]: e.target.value })} rows={k === "about" || k === "likes" ? 3 : 2}
            required={k === "about"} minLength={k === "about" ? 10 : undefined} className={`mt-1 ${inputClass}`} />
        </label>
      ))}
      <p className="text-xs text-slate-500">Your logo, address and opening hours come from your business profile. Photos: add them to your products or menu, or send links here.</p>
      <div className="flex gap-2">
        <Button type="submit" disabled={busy}>Send to our designers</Button>
        <Button type="button" variant="secondary" onClick={onCancel}>Cancel</Button>
      </div>
    </form>
  );
}
