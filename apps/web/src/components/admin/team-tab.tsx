"use client";

import { useState, type FormEvent } from "react";
import { Button, ErrorNote, Loading, inputClass } from "@/components/ui";
import { api } from "@/lib/api";
import { confirmAction } from "@/lib/dialog";
import { useApi } from "@/lib/use-api";

interface Member { email: string; role: string; role_name: string; locked: boolean; added_by: string | null; created_at: string | null }
interface Team { members: Member[]; roles: Record<string, string>; describe: Record<string, string> }

/** KIKI's own team and what each person may do. */
export function TeamTab() {
  const { data, error, setData } = useApi<Team>("/admin/team");
  const [email, setEmail] = useState("");
  const [role, setRole] = useState("support");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string>();

  if (error) return <ErrorNote>{error}</ErrorNote>;
  if (!data) return <Loading />;

  async function call(fn: () => Promise<Team>) {
    setBusy(true);
    setErr(undefined);
    try {
      setData(await fn());
      return true;
    } catch (e) {
      setErr((e as Error).message);
      return false;
    } finally {
      setBusy(false);
    }
  }
  const put = (e: string, r: string) => call(() => api<Team>("/admin/team", { method: "PUT", body: JSON.stringify({ email: e, role: r }) }));

  async function add(e: FormEvent) {
    e.preventDefault();
    if (await put(email.trim(), role)) setEmail("");
  }

  async function remove(m: Member) {
    if (!(await confirmAction(`Remove ${m.email} from KIKI's team? They lose access to KIKI admin right away.`, { danger: true, okLabel: "Remove" }))) return;
    await call(() => api<Team>(`/admin/team/${encodeURIComponent(m.email)}`, { method: "DELETE" }));
  }

  return (
    <div className="space-y-6">
      <section className="rounded-xl bg-white p-5 text-sm ring-1 ring-slate-200">
        <h2 className="font-semibold text-slate-900">Roles</h2>
        <dl className="mt-2 space-y-1.5">
          {Object.entries(data.roles).map(([k, name]) => (
            <div key={k} className="flex gap-3"><dt className="w-28 shrink-0 font-medium text-slate-800">{name}</dt><dd className="text-slate-600">{data.describe[k]}</dd></div>
          ))}
        </dl>
      </section>

      <form onSubmit={add} className="flex flex-wrap gap-2">
        <input value={email} onChange={(e) => setEmail(e.target.value)} type="email" required placeholder="their@email.com" aria-label="Email" className={`w-64 ${inputClass}`} />
        <select value={role} onChange={(e) => setRole(e.target.value)} aria-label="Role" className={`w-auto ${inputClass}`}>
          {Object.entries(data.roles).map(([k, name]) => <option key={k} value={k}>{name}</option>)}
        </select>
        <Button type="submit" disabled={busy || !email.trim()}>Add to the team</Button>
      </form>
      <p className="-mt-4 text-xs text-slate-500">They sign in to KIKI with that email, then open KIKI admin from the button at the top.</p>
      <ErrorNote>{err}</ErrorNote>

      <ul className="divide-y divide-slate-100 rounded-xl bg-white ring-1 ring-slate-200">
        {data.members.map((m) => (
          <li key={m.email} className="flex flex-wrap items-center gap-3 px-4 py-2.5 text-sm">
            <span className="min-w-0 flex-1 truncate font-medium text-slate-900">{m.email}</span>
            {m.locked ? (
              <span className="text-xs text-slate-500">{m.role_name} · set in KIKI_ADMINS</span>
            ) : (
              <>
                <select value={m.role} disabled={busy} onChange={(e) => put(m.email, e.target.value)} aria-label={`Role for ${m.email}`}
                  className="rounded-md border-0 px-2 py-1 text-xs ring-1 ring-slate-300">
                  {Object.entries(data.roles).map(([k, name]) => <option key={k} value={k}>{name}</option>)}
                </select>
                <span className="text-xs text-slate-400">added by {m.added_by}</span>
                <button onClick={() => remove(m)} disabled={busy} className="text-xs font-medium text-slate-400 hover:text-rose-600">Remove</button>
              </>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}
