"use client";

import { useState } from "react";
import { Button, Card, ErrorNote, Loading, inputClass } from "@/components/ui";
import { api } from "@/lib/api";
import { useApi } from "@/lib/use-api";
import { confirmAction } from "@/lib/dialog";

interface Letter {
  id: string; subject: string; body: string; button_label: string | null; button_path: string | null; tag: string | null;
  status: "draft" | "sent"; recipients: number; sent_at: string | null; sent_by: string | null; created_at: string;
}
interface Overview {
  subscribers: number; unsubscribed: number; by_tag: Record<string, number>;
  recent: { email: string; name: string | null; source: string; created_at: string }[];
  newsletters: Letter[];
}
type Draft = Omit<Letter, "id" | "status" | "recipients" | "sent_at" | "sent_by" | "created_at"> & { id?: string };

const BLANK: Draft = { subject: "", body: "", button_label: "", button_path: "", tag: null };
const PAGES: [string, string][] = [
  ["", "No button"], ["/", "Home page"], ["/products", "Shop"], ["/book", "Book"], ["/schedule", "Class schedule"], ["/events", "Events"],
  ["/tours", "Tours"], ["/rentals", "Rentals"], ["/menu", "Menu"], ["/memberships", "Memberships"], ["/packs", "Class packs"], ["/gift-cards", "Gift cards"],
];
const day = (iso: string) => new Date(iso).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" });

/** Marketing › Newsletters: subscribers, write a newsletter, send a test, send it. */
export function Newsletters({ businessId }: { businessId: string }) {
  const path = `/businesses/${businessId}/newsletters`;
  const { data, error, reload } = useApi<Overview>(path);
  const [draft, setDraft] = useState<Draft | null>(null);

  if (error) return <ErrorNote>{error}</ErrorNote>;
  if (!data) return <Card title="Newsletters"><Loading /></Card>;

  return (
    <Card title="Newsletters" description="Email your customers about new arrivals, classes, events and offers. Only people who signed up get them (on your store's footer, or when making an account), and every email has an unsubscribe link."
      action={!draft && <Button onClick={() => setDraft({ ...BLANK })}>Write a newsletter</Button>}>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        <Stat label="Subscribers" value={data.subscribers} />
        <Stat label="Unsubscribed" value={data.unsubscribed} />
        <Stat label="Newsletters sent" value={data.newsletters.filter((n) => n.status === "sent").length} />
      </div>

      {draft && (
        <Composer path={path} draft={draft} overview={data} onDone={() => { setDraft(null); reload(); }} onCancel={() => setDraft(null)} />
      )}

      {data.newsletters.length > 0 && (
        <ul className="mt-6 divide-y divide-slate-100 rounded-lg ring-1 ring-slate-200">
          {data.newsletters.map((n) => (
            <li key={n.id} className="flex flex-wrap items-center gap-3 px-4 py-3 text-sm">
              <span className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ring-1 ${n.status === "sent" ? "bg-emerald-50 text-emerald-700 ring-emerald-200" : "bg-slate-50 text-slate-600 ring-slate-200"}`}>
                {n.status === "sent" ? "Sent" : "Draft"}
              </span>
              <span className="min-w-0 flex-1">
                <span className="block truncate font-medium text-slate-900">{n.subject}</span>
                <span className="block text-xs text-slate-500">
                  {n.status === "sent" ? `${day(n.sent_at!)} · ${n.recipients} ${n.recipients === 1 ? "person" : "people"}` : `Saved ${day(n.created_at)}`}
                  {n.tag ? ` · tagged ${n.tag}` : ""}
                </span>
              </span>
              {n.status === "draft" && <Button variant="secondary" className="!px-3 !py-1.5 !text-xs" onClick={() => setDraft(n)}>Edit</Button>}
            </li>
          ))}
        </ul>
      )}

      {data.recent.length > 0 && (
        <details className="mt-4 text-sm">
          <summary className="cursor-pointer font-medium text-slate-700">Newest subscribers</summary>
          <ul className="mt-2 space-y-1 text-slate-600">
            {data.recent.map((s) => <li key={s.email}>{s.name ? `${s.name} · ` : ""}{s.email} <span className="text-xs text-slate-400">· {day(s.created_at)} · {s.source === "account" ? "signed up with an account" : s.source === "site" ? "sign-up form on your site" : "store footer"}</span></li>)}
          </ul>
        </details>
      )}
    </Card>
  );
}

function Stat({ label, value }: { label: string; value: number }) {
  return (
    <div className="rounded-lg bg-slate-50 px-4 py-3">
      <p className="text-xs font-medium text-slate-500">{label}</p>
      <p className="text-2xl font-semibold text-slate-900 tabular-nums">{value}</p>
    </div>
  );
}

function Composer({ path, draft, overview, onDone, onCancel }: { path: string; draft: Draft; overview: Overview; onDone: () => void; onCancel: () => void }) {
  const [d, setD] = useState<Draft>(draft);
  const [id, setId] = useState(draft.id);
  const [busy, setBusy] = useState<string>();
  const [error, setError] = useState<string>();
  const [note, setNote] = useState<string>();
  const audience = d.tag ? overview.by_tag[d.tag] ?? 0 : overview.subscribers;
  const set = (change: Partial<Draft>) => { setD({ ...d, ...change }); setNote(undefined); };

  async function persist(): Promise<string> {
    const body = JSON.stringify({ subject: d.subject, body: d.body, tag: d.tag || null,
      button_path: d.button_path || null, button_label: d.button_path ? d.button_label || "Visit us" : null });
    const out = await api<Letter>(id ? `${path}/${id}` : path, { method: id ? "PUT" : "POST", body });
    setId(out.id);
    return out.id;
  }

  async function run(kind: string, fn: () => Promise<void>) {
    setBusy(kind);
    setError(undefined);
    try {
      await fn();
    } catch (e) {
      setError((e as Error).message);
    }
    setBusy(undefined);
  }

  const ready = d.subject.trim() && d.body.trim();
  return (
    <div className="mt-6 grid gap-6 rounded-xl bg-slate-50 p-5 ring-1 ring-slate-200 lg:grid-cols-2">
      <div className="space-y-4">
        <label className="block text-sm font-medium text-slate-700">Subject
          <input maxLength={150} value={d.subject} onChange={(e) => set({ subject: e.target.value })} placeholder="e.g. Our winter sale starts Friday" className={`mt-1 ${inputClass}`} />
        </label>
        <label className="block text-sm font-medium text-slate-700">Message
          <textarea rows={8} maxLength={20000} value={d.body} onChange={(e) => set({ body: e.target.value })}
            placeholder={"Write it like you'd talk to a regular.\n\nLeave a blank line between paragraphs. Links work too."} className={`mt-1 ${inputClass}`} />
        </label>
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="block text-sm font-medium text-slate-700">Button goes to
            <select value={d.button_path ?? ""} onChange={(e) => set({ button_path: e.target.value })} className={`mt-1 ${inputClass}`}>
              {PAGES.map(([p, l]) => <option key={p} value={p}>{l}</option>)}
            </select>
          </label>
          {d.button_path && (
            <label className="block text-sm font-medium text-slate-700">Button text
              <input maxLength={40} value={d.button_label ?? ""} onChange={(e) => set({ button_label: e.target.value })} placeholder="Shop the sale" className={`mt-1 ${inputClass}`} />
            </label>
          )}
        </div>
        <label className="block text-sm font-medium text-slate-700">Send to
          <select value={d.tag ?? ""} onChange={(e) => set({ tag: e.target.value || null })} className={`mt-1 ${inputClass}`}>
            <option value="">Everyone subscribed ({overview.subscribers})</option>
            {Object.entries(overview.by_tag).map(([t, n]) => <option key={t} value={t}>Tagged {t} ({n})</option>)}
          </select>
          <span className="mt-1 block text-xs font-normal text-slate-500">Tags come from your Customer book.</span>
        </label>
        <ErrorNote>{error}</ErrorNote>
        {note && <p className="text-sm text-emerald-700">{note}</p>}
        <div className="flex flex-wrap gap-2">
          <Button variant="secondary" disabled={!ready || !!busy} onClick={() => run("save", async () => { await persist(); setNote("Draft saved."); })}>
            {busy === "save" ? "Saving…" : "Save draft"}
          </Button>
          <Button variant="secondary" disabled={!ready || !!busy} onClick={() => run("test", async () => {
            const nid = await persist();
            const r = await api<{ sent_to: string }>(`${path}/${nid}/test`, { method: "POST" });
            setNote(`Test sent to ${r.sent_to}.`);
          })}>{busy === "test" ? "Sending…" : "Send me a test"}</Button>
          <Button disabled={!ready || !!busy || audience === 0} onClick={() => run("send", async () => {
            if (!(await confirmAction(`Send "${d.subject}" to ${audience} ${audience === 1 ? "person" : "people"} now? This can't be undone.`))) return;
            const nid = await persist();
            await api(`${path}/${nid}/send`, { method: "POST" });
            onDone();
          })}>{busy === "send" ? "Sending…" : `Send to ${audience} ${audience === 1 ? "person" : "people"}`}</Button>
          <Button variant="secondary" onClick={onCancel} disabled={!!busy}>Close</Button>
        </div>
      </div>

      <div>
        <p className="text-xs font-semibold tracking-wide text-slate-400 uppercase">Preview</p>
        <div className="mt-2 rounded-xl bg-white p-6 shadow-sm ring-1 ring-slate-200">
          <p className="text-lg font-bold text-slate-900">{d.subject || "Your subject"}</p>
          <div className="mt-3 space-y-3 text-sm leading-relaxed text-slate-700">
            {(d.body || "Your message").split(/\n\s*\n/).map((p, i) => <p key={i} className="whitespace-pre-line">{p}</p>)}
          </div>
          {d.button_path && <span className="mt-4 inline-block rounded-lg bg-slate-900 px-4 py-2 text-sm font-semibold text-white">{d.button_label || "Visit us"}</span>}
          <p className="mt-6 text-xs text-slate-400">Sent with your logo, brand color and contact details, and an unsubscribe link.</p>
        </div>
      </div>
    </div>
  );
}
