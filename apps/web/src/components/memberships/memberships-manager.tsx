"use client";

import { useState, type FormEvent } from "react";
import { Button, Card, ErrorNote, Loading, inputClass } from "@/components/ui";
import { api } from "@/lib/api";
import { money, toCents, toDollars } from "@/lib/money";
import type { ClubMember, MemberPlan } from "@/lib/types";
import { useApi } from "@/lib/use-api";
import { day, memberStatus, per } from "./status";
import { confirmAction } from "@/lib/dialog";

export function MembershipsManager({ businessId, manager }: { businessId: string; manager: boolean }) {
  const plans = useApi<MemberPlan[]>(`/businesses/${businessId}/member-plans`);
  const [show, setShow] = useState<"current" | "all">("current");
  const members = useApi<{ members: ClubMember[]; active: number; monthly_revenue_cents: number }>(`/businesses/${businessId}/memberships?show=${show}`);
  const [editing, setEditing] = useState<MemberPlan | "new" | null>(null);
  const [error, setError] = useState<string>();
  const [ending, setEnding] = useState<string>();

  if (plans.error) return <ErrorNote>{plans.error}</ErrorNote>;
  if (!plans.data) return <Loading />;
  if (editing) {
    return <PlanForm businessId={businessId} plan={editing === "new" ? undefined : editing} onDone={() => { setEditing(null); plans.reload(); }} />;
  }

  async function cancel(m: ClubMember, now: boolean) {
    setEnding(undefined);
    setError(undefined);
    try {
      await api(`/businesses/${businessId}/memberships/${m.id}/cancel`, { method: "POST", body: JSON.stringify({ now }) });
      members.reload();
      plans.reload();
    } catch (e) {
      setError((e as Error).message);
    }
  }

  const summary = members.data;
  return (
    <div className="space-y-6">
      <div className="grid gap-4 sm:grid-cols-3">
        <Stat label="Active members" value={summary ? String(summary.active) : "…"} />
        <Stat label="Monthly recurring revenue" value={summary ? money(summary.monthly_revenue_cents) : "…"} />
        <Stat label="Plans on sale" value={String(plans.data.filter((p) => p.active).length)} />
      </div>

      <Card title="Membership plans" description="What members pay every month or year, and what they get." action={manager && <Button onClick={() => setEditing("new")}>Add plan</Button>}>
        {plans.data.length === 0 ? (
          <p className="rounded-lg bg-slate-50 px-4 py-10 text-center text-sm text-slate-500">No plans yet. Add one, like &quot;Unlimited classes&quot; or &quot;Wine club&quot;.</p>
        ) : (
          <ul className="divide-y divide-slate-100">
            {plans.data.map((p) => (
              <li key={p.id} className="flex flex-wrap items-center gap-4 py-3">
                <span className="min-w-0 flex-1">
                  <span className="block font-medium text-slate-900">{p.name}</span>
                  <span className="block text-sm text-slate-500">
                    {money(p.price_cents)}/{per(p.interval)} · {p.members} {p.members === 1 ? "member" : "members"}{p.max_members ? ` of ${p.max_members}` : ""}
                  </span>
                </span>
                {!p.active && <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs text-slate-500">Not on sale</span>}
                {manager && <button onClick={() => setEditing(p)} className="text-sm font-medium text-indigo-600">Edit</button>}
              </li>
            ))}
          </ul>
        )}
      </Card>

      <Card
        title="Members"
        action={
          <label className="flex items-center gap-1.5 text-sm text-slate-600">
            <input type="checkbox" checked={show === "all"} onChange={(e) => setShow(e.target.checked ? "all" : "current")} /> Include past members
          </label>
        }
      >
        <ErrorNote>{members.error ?? error}</ErrorNote>
        {!summary ? (
          <Loading />
        ) : summary.members.length === 0 ? (
          <p className="rounded-lg bg-slate-50 px-4 py-10 text-center text-sm text-slate-500">No members yet. Share your Memberships page to get your first.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="text-xs text-slate-500">
                <tr><th className="py-2 font-medium">Member</th><th className="font-medium">Plan</th><th className="font-medium">Status</th><th className="font-medium">Next payment</th><th /></tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {summary.members.map((m) => {
                  const [label, look] = memberStatus(m);
                  const live = ["active", "trialing", "past_due", "test"].includes(m.status);
                  return (
                    <tr key={m.id}>
                      <td className="py-2.5">
                        <span className="font-medium text-slate-900">#{m.number} {m.name}</span>
                        <span className="block text-xs text-slate-500">{m.email}</span>
                      </td>
                      <td>{m.plan_name}<span className="block text-xs text-slate-500">{money(m.price_cents)}/{per(m.interval)}</span></td>
                      <td><span className={`rounded-full px-2 py-0.5 text-xs font-medium ${look}`}>{label}</span></td>
                      <td className="text-slate-600">{live && !m.cancel_at_period_end ? day(m.renews_at) : "—"}</td>
                      <td className="text-right">
                        {manager && live && (ending === m.id ? (
                          <span className="flex justify-end gap-2 text-xs">
                            {!m.cancel_at_period_end && <button onClick={() => cancel(m, false)} className="rounded bg-slate-100 px-2 py-1 font-medium hover:bg-slate-200">End {day(m.renews_at)}</button>}
                            <button onClick={() => cancel(m, true)} className="rounded bg-red-50 px-2 py-1 font-medium text-red-700 hover:bg-red-100">End today</button>
                            <button onClick={() => setEnding(undefined)} className="text-slate-400">Keep</button>
                          </span>
                        ) : (
                          <button onClick={() => setEnding(m.id)} className="text-xs text-slate-400 hover:text-red-600">End membership</button>
                        ))}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </div>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-xl bg-white p-5 shadow-sm ring-1 ring-slate-200">
      <p className="text-sm text-slate-500">{label}</p>
      <p className="mt-1 text-2xl font-bold text-slate-900">{value}</p>
    </div>
  );
}

function PlanForm({ businessId, plan, onDone }: { businessId: string; plan?: MemberPlan; onDone: () => void }) {
  const [v, setV] = useState({
    name: plan?.name ?? "",
    description: plan?.description ?? "",
    perks: plan?.perks.join("\n") ?? "",
    price: plan ? toDollars(plan.price_cents) : "",
    interval: plan?.interval ?? "month",
    max_members: plan?.max_members?.toString() ?? "",
    active: plan?.active ?? true,
  });
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);
  const set = (key: keyof typeof v) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) =>
    setV({ ...v, [key]: e.target.type === "checkbox" ? (e.target as HTMLInputElement).checked : e.target.value });

  async function save(e: FormEvent) {
    e.preventDefault();
    const cents = toCents(v.price);
    if (!cents) return setError("Enter a price");
    setBusy(true);
    setError(undefined);
    const body = {
      name: v.name, description: v.description, perks: v.perks.split("\n").map((x) => x.trim()).filter(Boolean),
      price_cents: cents, interval: v.interval, max_members: v.max_members ? Number(v.max_members) : null, active: v.active, position: plan?.position ?? 0,
    };
    try {
      await api(`/businesses/${businessId}/member-plans${plan ? `/${plan.id}` : ""}`, { method: plan ? "PUT" : "POST", body: JSON.stringify(body) });
      onDone();
    } catch (err) {
      setError((err as Error).message);
      setBusy(false);
    }
  }

  async function remove() {
    if (!plan || !(await confirmAction(`Delete ${plan.name}?`))) return;
    try {
      await api(`/businesses/${businessId}/member-plans/${plan.id}`, { method: "DELETE" });
      onDone();
    } catch (err) {
      setError((err as Error).message);
    }
  }

  const label = "block text-sm font-medium text-slate-700";
  const input = `mt-1 ${inputClass}`;
  return (
    <form onSubmit={save} className="space-y-6">
      <button type="button" onClick={onDone} className="text-sm text-slate-500 hover:text-slate-800">← Memberships</button>
      <Card title={plan ? "Edit plan" : "New membership plan"}>
        <div className="space-y-4">
          <label className={label}>Name<input required maxLength={120} value={v.name} onChange={set("name")} placeholder="Unlimited classes" className={input} /></label>
          <label className={label}>Description<textarea rows={3} maxLength={2000} value={v.description} onChange={set("description")} className={input} /></label>
          <label className={label}>What members get (one per line)<textarea rows={4} value={v.perks} onChange={set("perks")} placeholder={"All group classes\n10% off retail\nFree guest pass every month"} className={input} /></label>
          <div className="grid gap-4 sm:grid-cols-3">
            <label className={label}>Price ($)<input required inputMode="decimal" value={v.price} onChange={set("price")} placeholder="49" className={input} /></label>
            <label className={label}>Billed
              <select value={v.interval} onChange={set("interval")} className={input}><option value="month">Monthly</option><option value="year">Yearly</option></select>
            </label>
            <label className={label}>Member limit<input type="number" min={1} value={v.max_members} onChange={set("max_members")} placeholder="No limit" className={input} /></label>
          </div>
          <label className="flex items-center gap-2 text-sm text-slate-700"><input type="checkbox" checked={v.active} onChange={set("active")} /> On sale on your site</label>
          {plan && <p className="text-xs text-slate-500">A new price applies to new members. Current members keep the price they joined at.</p>}
        </div>
      </Card>
      <ErrorNote>{error}</ErrorNote>
      <div className="flex gap-3">
        <Button type="submit" disabled={busy}>{busy ? "Saving…" : "Save plan"}</Button>
        <Button type="button" variant="secondary" onClick={onDone}>Cancel</Button>
        {plan && <button type="button" onClick={remove} className="ml-auto text-sm text-slate-400 hover:text-red-600">Delete plan</button>}
      </div>
    </form>
  );
}
