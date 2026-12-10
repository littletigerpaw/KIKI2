"use client";

import { useState, type FormEvent } from "react";
import { Stat } from "@/components/admin/businesses-tab";
import { ago } from "@/components/admin/errors-tab";
import { Button, ErrorNote, Loading, inputClass } from "@/components/ui";
import { api } from "@/lib/api";
import { useApi } from "@/lib/use-api";
import { confirmAction } from "@/lib/dialog";

interface Settings { enabled: boolean; auto_block: boolean; auto_block_after: number; auto_block_minutes: number }
interface Block { id: string; network: string; reason: string; created_by: string; created_at: string; expires_at: string | null }
interface Event { ip: string; rule: string; label: string; path: string; count: number; first_at: string; last_at: string }
interface Rule { name: string; label: string; limit: number; seconds: number }
interface Overview { settings: Settings; your_ip: string; stopped_24h: number; blocks: Block[]; events: Event[]; rules: Rule[] }

const per = (s: number) => (s % 3600 === 0 ? `${s / 3600} h` : s % 60 === 0 ? `${s / 60} min` : `${s} s`);
const until = (iso: string | null) => (iso ? `until ${new Date(iso).toLocaleString(undefined, { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })}` : "until removed");

/** KIKI's own firewall: what it stopped, who's blocked, and its switches. (Cloudflare will sit in front in production.) */
export function SecurityTab() {
  const { data, error, reload, setData } = useApi<Overview>("/admin/security");
  const [form, setForm] = useState({ network: "", reason: "", minutes: "1440" });
  const [formError, setFormError] = useState<string>();

  if (error) return <ErrorNote>{error}</ErrorNote>;
  if (!data) return <Loading />;
  const s = data.settings;

  async function save(next: Settings) {
    if (!data) return;
    setData({ ...data, settings: await api<Settings>("/admin/security/settings", { method: "PUT", body: JSON.stringify(next) }) });
  }

  async function block(e: FormEvent, confirmSelf = false) {
    e.preventDefault();
    setFormError(undefined);
    try {
      await api("/admin/security/blocks", { method: "POST", body: JSON.stringify({
        network: form.network.trim(), reason: form.reason.trim(), minutes: form.minutes ? Number(form.minutes) : null, confirm_self: confirmSelf }) });
      setForm({ network: "", reason: "", minutes: "1440" });
      reload();
    } catch (ex) {
      const msg = (ex as Error).message;
      if (msg.includes("your own IP") && (await confirmAction(`${msg}\n\nBlock it anyway?`))) return block(e, true);
      setFormError(msg);
    }
  }

  async function unblock(b: Block) {
    if (!(await confirmAction(`Unblock ${b.network}?`))) return;
    await api(`/admin/security/blocks/${b.id}`, { method: "DELETE" });
    reload();
  }

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Stat label="Firewall" value={s.enabled ? "On" : "Off"} note={s.auto_block ? "Auto-blocking repeat offenders" : "No auto-blocking"} />
        <Stat label="Stopped (24 h)" value={String(data.stopped_24h)} note="Requests limited or blocked" />
        <Stat label="Blocked now" value={String(data.blocks.length)} note={`${data.blocks.filter((b) => b.created_by === "auto").length} automatic`} />
        <Stat label="Your IP" value={data.your_ip} note="Never block this one" />
      </div>

      <section className="rounded-xl bg-white p-4 text-sm ring-1 ring-slate-200">
        <h2 className="font-semibold text-slate-900">Switches</h2>
        <div className="mt-2 space-y-2">
          <label className="flex items-center gap-2"><input type="checkbox" checked={s.enabled} onChange={(e) => save({ ...s, enabled: e.target.checked })} /> Firewall on</label>
          <label className="flex flex-wrap items-center gap-2">
            <input type="checkbox" checked={s.auto_block} onChange={(e) => save({ ...s, auto_block: e.target.checked })} />
            Block an IP automatically after it goes over the limits
            <input type="number" min={3} value={s.auto_block_after} aria-label="Times" onChange={(e) => setData({ ...data, settings: { ...s, auto_block_after: Number(e.target.value) || 20 } })}
              onBlur={() => save(s)} className="w-16 rounded-md border-0 px-2 py-1 ring-1 ring-slate-300" />
            times in an hour, for
            <input type="number" min={5} value={s.auto_block_minutes} aria-label="Minutes" onChange={(e) => setData({ ...data, settings: { ...s, auto_block_minutes: Number(e.target.value) || 60 } })}
              onBlur={() => save(s)} className="w-20 rounded-md border-0 px-2 py-1 ring-1 ring-slate-300" />
            minutes
          </label>
        </div>
        <details className="mt-3 text-xs text-slate-500">
          <summary className="cursor-pointer">The limits (per IP)</summary>
          <ul className="mt-1 space-y-0.5">{data.rules.map((r) => <li key={r.name}>{r.label}: {r.limit} per {per(r.seconds)}</li>)}</ul>
          <p className="mt-1">On your own computer the limits are 10× higher and you&apos;re never blocked automatically. In production, Cloudflare&apos;s firewall sits in front of this one.</p>
        </details>
      </section>

      <section>
        <h2 className="text-sm font-semibold text-slate-900">Block an IP or range</h2>
        <form onSubmit={(e) => block(e)} className="mt-2 flex flex-wrap gap-2">
          <input value={form.network} onChange={(e) => setForm({ ...form, network: e.target.value })} placeholder="203.0.113.7 or 203.0.113.0/24" aria-label="IP or range" className={`w-56 ${inputClass}`} />
          <input value={form.reason} onChange={(e) => setForm({ ...form, reason: e.target.value })} placeholder="Why (e.g. testing stolen cards)" aria-label="Reason" className={`min-w-0 flex-1 ${inputClass}`} />
          <select value={form.minutes} onChange={(e) => setForm({ ...form, minutes: e.target.value })} aria-label="How long" className={`w-auto ${inputClass}`}>
            <option value="60">1 hour</option><option value="1440">1 day</option><option value="10080">1 week</option><option value="43200">30 days</option><option value="">Until I remove it</option>
          </select>
          <Button type="submit" disabled={!form.network.trim() || form.reason.trim().length < 3}>Block</Button>
        </form>
        <ErrorNote>{formError}</ErrorNote>
        {data.blocks.length > 0 && (
          <ul className="mt-3 divide-y divide-slate-100 rounded-xl bg-white ring-1 ring-slate-200">
            {data.blocks.map((b) => (
              <li key={b.id} className="flex flex-wrap items-center gap-3 px-4 py-2.5 text-sm">
                <code className="font-semibold text-slate-900">{b.network}</code>
                <span className="flex-1 text-slate-600">{b.reason}</span>
                <span className="text-xs text-slate-500">{b.created_by === "auto" ? "automatic" : b.created_by} · {until(b.expires_at)}</span>
                <button onClick={() => unblock(b)} className="text-xs font-medium text-slate-400 hover:text-rose-600">Unblock</button>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section>
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-semibold text-slate-900">What it stopped</h2>
          <button onClick={reload} className="text-sm font-medium text-slate-600 hover:text-indigo-600">Refresh</button>
        </div>
        {data.events.length === 0 ? <p className="mt-2 rounded-xl bg-slate-50 px-4 py-8 text-center text-sm text-slate-500">Nothing stopped yet.</p> : (
          <ul className="mt-2 divide-y divide-slate-100 rounded-xl bg-white ring-1 ring-slate-200">
            {data.events.map((e, i) => (
              <li key={`${e.ip}${e.rule}${i}`} className="flex flex-wrap items-center gap-3 px-4 py-2.5 text-sm">
                <code className="w-36 shrink-0 text-slate-900">{e.ip}</code>
                <span className={`rounded px-1.5 py-0.5 text-xs font-semibold ${e.rule === "blocked" ? "bg-rose-50 text-rose-700" : "bg-amber-50 text-amber-800"}`}>{e.label}</span>
                <span className="min-w-0 flex-1 truncate font-mono text-xs text-slate-500">{e.path}</span>
                <span className="text-xs text-slate-500">×{e.count} · {ago(e.last_at)}</span>
                {e.rule !== "blocked" && !data.blocks.some((b) => b.network === `${e.ip}/32`) && (
                  <button onClick={() => setForm({ network: e.ip, reason: `Abuse: ${e.label}`, minutes: "1440" })} className="text-xs font-medium text-indigo-600 hover:underline">Block…</button>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
