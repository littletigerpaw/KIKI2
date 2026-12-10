"use client";

import { useState, type FormEvent } from "react";
import { ago } from "@/components/admin/errors-tab";
import { Button, ErrorNote, Loading, inputClass } from "@/components/ui";
import { api } from "@/lib/api";
import { API_URL } from "@/lib/config";
import { useApi } from "@/lib/use-api";
import { confirmAction } from "@/lib/dialog";

interface Key { id: string; name: string; prefix: string; scope: "read" | "write"; created_by: string; created_at: string; last_used_at: string | null; revoked_at: string | null }
interface Action { at: string; who: string; action: string; target: string | null; detail: string | null }

const ACTIONS: Record<string, string> = {
  "business.suspend": "Suspended", "business.restore": "Restored", "error.resolve": "Resolved error", "error.reopen": "Reopened error",
  "jobs.run": "Ran jobs", "key.create": "Made key", "key.revoke": "Revoked key",
  "support.open": "Opened support view", "support.end": "Ended support view", "bot.ask": "Asked the bot", "bot.cancel": "Stopped the bot",
  "bot.finish": "Bot reported", "bot.settings": "Changed bot settings", "notice.set": "Set dashboard notice", "notice.clear": "Took down notice",
  "firewall.block": "Blocked", "firewall.unblock": "Unblocked", "firewall.settings": "Changed firewall",
  "design.create": "Added design order", "business.email": "Emailed owners", "support.close": "Closed support request", "announcement.send": "Sent announcement", "team.set": "Set team role", "team.remove": "Removed from team", "design.in_progress": "Started design", "design.review": "Sent design preview",
  "design.delivered": "Design delivered", "design.cancelled": "Cancelled design",
};

/** Keys for KIKI's own tools (like a maintenance bot) to use the admin API, and everything admins changed. */
export function KeysTab() {
  const { data: keys, error, reload } = useApi<Key[]>("/admin/keys");
  const { data: actions, reload: reloadActions } = useApi<Action[]>("/admin/activity");
  const [name, setName] = useState("");
  const [scope, setScope] = useState<"read" | "write">("read");
  const [made, setMade] = useState<string>();
  const [copied, setCopied] = useState(false);
  const [err, setErr] = useState<string>();

  async function create(e: FormEvent) {
    e.preventDefault();
    setErr(undefined);
    try {
      const k = await api<Key & { key: string }>("/admin/keys", { method: "POST", body: JSON.stringify({ name: name.trim(), scope }) });
      setMade(k.key);
      setCopied(false);
      setName("");
      reload();
      reloadActions();
    } catch (ex) {
      setErr((ex as Error).message);
    }
  }

  async function revoke(k: Key) {
    if (!(await confirmAction(`Revoke "${k.name}"? Anything using it stops working right away.`))) return;
    await api(`/admin/keys/${k.id}`, { method: "DELETE" });
    reload();
    reloadActions();
  }

  return (
    <div className="space-y-8">
      <section className="space-y-3">
        <div>
          <h2 className="text-sm font-semibold text-slate-900">Bot keys</h2>
          <p className="text-sm text-slate-500">
            Give a tool (like your maintenance bot) its own key to use the admin API. <b>Read</b> keys can only look (errors, health, jobs, businesses);
            <b> write</b> keys can also resolve errors, run jobs and suspend businesses. Only signed-in admins can make keys. Everything a key changes shows in the activity below.
          </p>
        </div>
        <form onSubmit={create} className="flex flex-wrap gap-2">
          <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Name, e.g. Fixer bot" aria-label="Key name" className={`max-w-xs ${inputClass}`} />
          <select aria-label="Access" value={scope} onChange={(e) => setScope(e.target.value as "read" | "write")} className={`w-auto ${inputClass}`}>
            <option value="read">Read only</option><option value="write">Read and write</option>
          </select>
          <Button type="submit" disabled={!name.trim()}>Make a key</Button>
        </form>
        <ErrorNote>{err ?? error}</ErrorNote>
        {made && (
          <div className="rounded-xl bg-amber-50 p-4 text-sm ring-1 ring-amber-200">
            <p className="font-semibold text-amber-900">Copy this key now. It won&apos;t be shown again.</p>
            <code className="mt-2 block break-all rounded bg-white p-2 font-mono text-xs text-slate-900 ring-1 ring-amber-200">{made}</code>
            <div className="mt-2 flex gap-3">
              <button onClick={async () => { await navigator.clipboard.writeText(made); setCopied(true); }} className="font-medium text-amber-900 hover:underline">{copied ? "Copied ✓" : "Copy"}</button>
              <button onClick={() => setMade(undefined)} className="text-amber-800 hover:underline">I&apos;ve saved it</button>
            </div>
            <p className="mt-3 text-xs text-amber-900">
              Keep it in your bot&apos;s secret settings (never in code or chat). Your bot sends it as <code>Authorization: Bearer &lt;key&gt;</code> to {API_URL}/admin/…
              Try <code>GET /admin/whoami</code> first. The full list of endpoints is at {API_URL}/docs under &quot;platform admin&quot;.
            </p>
          </div>
        )}
        {!keys ? <Loading /> : keys.length === 0 ? <p className="text-sm text-slate-500">No keys yet.</p> : (
          <ul className="divide-y divide-slate-100 rounded-xl bg-white ring-1 ring-slate-200">
            {keys.map((k) => (
              <li key={k.id} className={`flex flex-wrap items-center gap-3 px-4 py-2.5 text-sm ${k.revoked_at ? "opacity-50" : ""}`}>
                <span className="font-medium text-slate-900">{k.name}</span>
                <code className="text-xs text-slate-500">{k.prefix}…</code>
                <span className={`rounded px-1.5 py-0.5 text-xs font-semibold ${k.scope === "write" ? "bg-amber-50 text-amber-800" : "bg-slate-100 text-slate-600"}`}>{k.scope}</span>
                <span className="flex-1 text-xs text-slate-500">
                  {k.revoked_at ? `revoked ${ago(k.revoked_at)}` : k.last_used_at ? `last used ${ago(k.last_used_at)}` : "never used"} · made by {k.created_by}
                </span>
                {!k.revoked_at && <button onClick={() => revoke(k)} className="text-xs font-medium text-slate-400 hover:text-rose-600">Revoke</button>}
              </li>
            ))}
          </ul>
        )}
      </section>

      <section>
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-semibold text-slate-900">Activity</h2>
          <button onClick={reloadActions} className="text-sm font-medium text-slate-600 hover:text-indigo-600">Refresh</button>
        </div>
        {!actions ? <Loading /> : actions.length === 0 ? <p className="mt-2 text-sm text-slate-500">Nothing yet.</p> : (
          <ul className="mt-2 divide-y divide-slate-100 rounded-xl bg-white ring-1 ring-slate-200">
            {actions.map((a, i) => (
              <li key={`${a.at}${i}`} className="flex flex-wrap gap-x-3 px-4 py-2 text-sm">
                <span className="w-36 shrink-0 text-slate-500">{new Date(a.at).toLocaleString()}</span>
                <span className={a.who.startsWith("key:") ? "font-medium text-amber-800" : "font-medium text-slate-900"}>{a.who}</span>
                <span className="text-slate-700">{ACTIONS[a.action] ?? a.action}</span>
                {a.target && <span className="truncate text-slate-500">{a.target}</span>}
                {a.detail && <span className="w-full pl-0 text-xs text-slate-500 sm:pl-39">{a.detail}</span>}
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
