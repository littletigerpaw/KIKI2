"use client";

import { useState, type FormEvent } from "react";
import { Button, Card, ErrorNote, Loading, inputClass } from "@/components/ui";
import { api } from "@/lib/api";
import type { Member, Role } from "@/lib/types";
import { useApi } from "@/lib/use-api";
import { ask, confirmAction } from "@/lib/dialog";

const ROLE_HELP = "Admins can change tools, publish and add staff. Staff can work in the dashboard.";

export function TeamCard({ businessId, myRole, myId, staffLoginUrl }: { businessId: string; myRole: Role; myId?: string; staffLoginUrl?: string }) {
  const path = `/businesses/${businessId}/members`;
  const { data: members, error: loadError, setData } = useApi<Member[]>(path);
  const [email, setEmail] = useState("");
  const [role, setRole] = useState<"staff" | "admin" | "bookkeeper">("staff");
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);
  const canAdd = myRole !== "staff";

  async function run(action: () => Promise<Member[]>) {
    setBusy(true);
    setError(undefined);
    try {
      setData(await action());
      return true;
    } catch (e) {
      setError((e as Error).message);
      return false;
    } finally {
      setBusy(false);
    }
  }

  async function addMember(e: FormEvent) {
    e.preventDefault();
    const ok = await run(async () => {
      const added = await api<Member>(path, { method: "POST", body: JSON.stringify({ email, role }) });
      return [...(members ?? []), added];
    });
    if (ok) setEmail("");
  }

  const changeRole = (m: Member, newRole: string) =>
    run(async () => {
      const updated = await api<Member>(`${path}/${m.user_id}`, { method: "PATCH", body: JSON.stringify({ role: newRole }) });
      return (members ?? []).map((x) => (x.user_id === m.user_id ? updated : x));
    });

  const remove = async (m: Member) => {
    if (!(await confirmAction(`Remove ${m.display_name ?? m.email} from the team?`))) return;
    run(async () => {
      await api(`${path}/${m.user_id}`, { method: "DELETE" });
      return (members ?? []).filter((x) => x.user_id !== m.user_id);
    });
  };

  // Owners set hourly pay (used on timesheets); admins can see it; staff never get it.
  async function setPay(m: Member) {
    const current = m.pay_rate_cents === null ? "" : (m.pay_rate_cents / 100).toFixed(2);
    const answer = (await ask(`Hourly pay for ${m.display_name ?? m.email} (leave empty for none)`, { value: current }));
    if (answer === null) return;
    const clean = answer.replace(/[$,\s]/g, "");
    if (clean && !/^\d+(\.\d{0,2})?$/.test(clean)) return setError("Enter an hourly rate like 18 or 18.50");
    const pct = (await ask(`Commission on the services ${m.display_name ?? m.email} does, in % (leave empty for none)`, { value: m.commission_percent == null ? "" : String(m.commission_percent) }));
    if (pct === null) return;
    const cleanPct = pct.replace(/[%\s]/g, "");
    if (cleanPct && (!/^\d+(\.\d{0,2})?$/.test(cleanPct) || parseFloat(cleanPct) > 100)) return setError("Enter a commission like 40 or 12.5 (up to 100)");
    run(async () => {
      const updated = await api<Member>(`${path}/${m.user_id}/pay`, {
        method: "PUT",
        body: JSON.stringify({ pay_rate_cents: clean ? Math.round(parseFloat(clean) * 100) : null, commission_percent: cleanPct ? parseFloat(cleanPct) : null }),
      });
      return (members ?? []).map((x) => (x.user_id === m.user_id ? updated : x));
    });
  }

  const canRemove = (m: Member) => m.role !== "owner" && (myRole === "owner" || (myRole === "admin" && m.role === "staff"));

  return (
    <Card
      title="Team"
      description={
        staffLoginUrl
          ? `Employees sign in at ${staffLoginUrl.replace(/^https?:\/\//, "")}. ${ROLE_HELP}`
          : ROLE_HELP
      }
    >
      {loadError ? (
        <ErrorNote>{loadError}</ErrorNote>
      ) : !members ? (
        <Loading />
      ) : (
        <ul className="divide-y divide-slate-100">
          {members.map((m) => (
            <li key={m.user_id} className="flex items-center gap-4 py-3">
              <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-slate-100 text-sm font-semibold text-slate-600 uppercase">
                {(m.display_name ?? m.email)[0]}
              </span>
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium text-slate-800">
                  {m.display_name ?? m.email}
                  {m.user_id === myId && <span className="font-normal text-slate-400"> (you)</span>}
                </p>
                {m.display_name && <p className="truncate text-sm text-slate-500">{m.email}</p>}
              </div>
              {myRole === "owner" ? (
                <button
                  onClick={() => setPay(m)}
                  disabled={busy}
                  title="Hourly pay and commission, used on timesheets and the team report"
                  className="text-sm text-slate-500 tabular-nums hover:text-indigo-600"
                >
                  {m.pay_rate_cents === null && m.commission_percent == null ? "Set pay"
                    : [m.pay_rate_cents !== null && `$${(m.pay_rate_cents / 100).toFixed(2)}/h`, m.commission_percent != null && `${m.commission_percent}%`].filter(Boolean).join(" · ")}
                </button>
              ) : (
                myRole === "admin" &&
                m.pay_rate_cents !== null && (
                  <span className="text-sm text-slate-500 tabular-nums">${(m.pay_rate_cents / 100).toFixed(2)}/h</span>
                )
              )}
              {myRole === "owner" && m.role !== "owner" ? (
                <select
                  aria-label={`Role for ${m.email}`}
                  value={m.role}
                  disabled={busy}
                  onChange={(e) => changeRole(m, e.target.value)}
                  className="rounded-lg border-0 bg-slate-100 py-1 pl-2 pr-7 text-sm text-slate-700"
                >
                  <option value="admin">Admin</option>
                  <option value="staff">Staff</option>
                  <option value="bookkeeper">Bookkeeper</option>
                </select>
              ) : (
                <span className="text-sm text-slate-500 capitalize">{m.role}</span>
              )}
              {m.role === "staff" && (myRole === "owner" || myRole === "admin") && (
                <select aria-label={`Where ${m.email} works`} value={m.workspace ?? "both"} disabled={busy}
                  onChange={async (e) => {
                    const updated = await api<Member>(`${path}/${m.user_id}/workspace`, { method: "PUT", body: JSON.stringify({ workspace: e.target.value }) });
                    setData(members!.map((x) => (x.user_id === m.user_id ? updated : x)));
                  }}
                  className="rounded-lg border-0 bg-slate-100 py-1 pl-2 pr-7 text-sm text-slate-700">
                  <option value="both">In store & online</option>
                  <option value="in_store">In store only</option>
                  <option value="online">Online only</option>
                </select>
              )}
              {canRemove(m) && (
                <button
                  onClick={() => remove(m)}
                  disabled={busy}
                  className="text-sm font-medium text-slate-400 hover:text-red-600"
                >
                  Remove
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
      {canAdd && (
        <form onSubmit={addMember} className="mt-4 flex flex-wrap gap-2 border-t border-slate-100 pt-4">
          <input
            type="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="employee@example.com"
            aria-label="Employee email"
            className={`min-w-48 flex-1 ${inputClass}`}
          />
          <select
            aria-label="Role"
            value={role}
            onChange={(e) => setRole(e.target.value as "staff" | "admin" | "bookkeeper")}
            className="rounded-lg border-0 py-2 pl-3 pr-8 text-sm ring-1 ring-slate-300"
          >
            <option value="staff">Staff</option>
            {myRole === "owner" && <option value="admin">Admin</option>}
            <option value="bookkeeper">Bookkeeper (sees only sales, tax and records)</option>
          </select>
          <Button type="submit" disabled={busy}>
            Add to team
          </Button>
        </form>
      )}
      <div className="mt-3">
        <ErrorNote>{error}</ErrorNote>
      </div>
    </Card>
  );
}
