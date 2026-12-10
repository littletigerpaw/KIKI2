"use client";

import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { BusinessMore } from "@/components/admin/business-more";
import { ErrorNote, Loading, inputClass } from "@/components/ui";
import { api } from "@/lib/api";
import { INDUSTRY_ICONS, siteUrl } from "@/lib/industries";
import { money } from "@/lib/money";
import { useApi } from "@/lib/use-api";
import { ask, confirmAction } from "@/lib/dialog";

interface AdminBusiness {
  id: string; name: string; slug: string; address: string; industry: string; plan: string;
  subscription_status: string; billing_interval: string | null; monthly_cents: number;
  design_choice: string; design_status: string; studio_access: boolean;
  status: "active" | "suspended"; suspended_reason: string | null; suspended_at: string | null;
  owner_email: string | null; team: number; modules: string[];
  sales_30d_cents: number; sales_30d_count: number; created_at: string;
}
interface Totals {
  businesses: number; active: number; suspended: number; paying: number; trialing: number; no_plan: number;
  mrr_cents: number; by_plan: Record<string, number>; by_industry: Record<string, number>; new_30d: number; sales_30d_cents: number;
}
interface Overview { totals: Totals; businesses: AdminBusiness[] }

const PLAN_STATUS: Record<string, [string, string]> = {
  active: ["Paying", "bg-emerald-50 text-emerald-800 ring-emerald-200"],
  trialing: ["Trial", "bg-sky-50 text-sky-800 ring-sky-200"],
  past_due: ["Past due", "bg-amber-50 text-amber-800 ring-amber-200"],
};
const FILTERS: [string, string][] = [["all", "All"], ["paying", "Paying"], ["trialing", "On trial"], ["no_plan", "No plan"], ["past_due", "Past due"], ["suspended", "Suspended"]];

/** Every business: what it pays, how it sells, and pausing one. */
export function BusinessesTab() {
  const { data, error, setData } = useApi<Overview>("/admin/businesses");
  const [q, setQ] = useState("");
  const [filter, setFilter] = useState("all");
  const [open, setOpen] = useState<string>();

  const shown = useMemo(() => (data?.businesses ?? []).filter((b) => {
    const text = `${b.name} ${b.slug} ${b.owner_email ?? ""} ${b.industry}`.toLowerCase();
    if (q && !text.includes(q.toLowerCase())) return false;
    switch (filter) {
      case "paying": return b.subscription_status === "active" || b.subscription_status === "past_due";
      case "trialing": return b.subscription_status === "trialing";
      case "no_plan": return !["active", "past_due", "trialing"].includes(b.subscription_status);
      case "past_due": return b.subscription_status === "past_due";
      case "suspended": return b.status === "suspended";
      default: return true;
    }
  }), [data, q, filter]);

  if (error) return <ErrorNote>{error}</ErrorNote>;
  if (!data) return <Loading />;
  const t = data.totals;

  function replace(row: AdminBusiness) {
    if (!data) return;
    const was = data.businesses.find((b) => b.id === row.id);
    const delta = was && was.status !== row.status ? (row.status === "suspended" ? 1 : -1) : 0;
    setData({
      totals: { ...data.totals, suspended: data.totals.suspended + delta, active: data.totals.active - delta },
      businesses: data.businesses.map((b) => (b.id === row.id ? row : b)),
    });
  }

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Stat label="Monthly plan revenue" value={money(t.mrr_cents)} note={`${t.paying} paying`} />
        <Stat label="Businesses" value={String(t.businesses)} note={`${t.new_30d} new in 30 days`} />
        <Stat label="On trial" value={String(t.trialing)} note={`${t.no_plan} with no plan`} />
        <Stat label="Store sales (30 days)" value={money(t.sales_30d_cents)} note={t.suspended ? `${t.suspended} suspended` : "None suspended"} />
      </div>

      {Object.keys(t.by_plan).length > 0 && (
        <p className="text-sm text-slate-600">
          <span className="font-medium text-slate-900">Plans: </span>
          {Object.entries(t.by_plan).sort((a, b) => b[1] - a[1]).map(([p, n]) => `${n} ${p}`).join(" · ")}
        </p>
      )}

      <div className="flex flex-wrap items-center gap-2">
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search name, address, owner…" aria-label="Search" className={`max-w-xs ${inputClass}`} />
        {FILTERS.map(([k, label]) => (
          <button key={k} onClick={() => setFilter(k)}
            className={`rounded-full px-3 py-1 text-sm font-medium ring-1 ${filter === k ? "bg-slate-900 text-white ring-slate-900" : "bg-white text-slate-600 ring-slate-200 hover:ring-slate-400"}`}>
            {label}
          </button>
        ))}
      </div>

      {shown.length === 0 ? <p className="rounded-xl bg-slate-50 px-4 py-10 text-center text-sm text-slate-500">No businesses match.</p> : (
        <ul className="divide-y divide-slate-100 rounded-xl bg-white ring-1 ring-slate-200">
          {shown.map((b) => (
            <li key={b.id}>
              <button onClick={() => setOpen(open === b.id ? undefined : b.id)} className="flex w-full flex-wrap items-center gap-3 px-4 py-3 text-left hover:bg-slate-50">
                <span className="text-xl" aria-hidden>{INDUSTRY_ICONS[b.industry] ?? "✨"}</span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-medium text-slate-900">{b.name}</span>
                  <span className="block truncate text-xs text-slate-500">{b.address} · {b.owner_email ?? "no owner"}</span>
                </span>
                <span className="text-sm capitalize text-slate-600">{b.plan}</span>
                <PlanBadge status={b.subscription_status} />
                {b.status === "suspended" && <span className="rounded-full bg-rose-50 px-2 py-0.5 text-xs font-semibold text-rose-800 ring-1 ring-rose-200">Suspended</span>}
                <span className="w-24 text-right text-sm tabular-nums text-slate-900">{money(b.sales_30d_cents)}</span>
              </button>
              {open === b.id && <Details b={b} onChange={replace} />}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export function Stat({ label, value, note }: { label: string; value: string; note: string }) {
  return (
    <div className="rounded-xl bg-white p-4 ring-1 ring-slate-200">
      <p className="text-xs font-medium text-slate-500">{label}</p>
      <p className="mt-1 text-2xl font-semibold tabular-nums text-slate-900">{value}</p>
      <p className="mt-0.5 text-xs text-slate-500">{note}</p>
    </div>
  );
}

function PlanBadge({ status }: { status: string }) {
  const [label, look] = PLAN_STATUS[status] ?? ["No plan", "bg-slate-50 text-slate-600 ring-slate-200"];
  return <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ring-1 ${look}`}>{label}</span>;
}

const day = (iso: string) => new Date(iso).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" });

function Details({ b, onChange }: { b: AdminBusiness; onChange: (b: AdminBusiness) => void }) {
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();

  async function act(path: string, body?: object) {
    setBusy(true);
    setError(undefined);
    try {
      onChange(await api<AdminBusiness>(`/admin/businesses/${b.id}/${path}`, { method: "POST", body: body ? JSON.stringify(body) : undefined }));
      setReason("");
    } catch (e) {
      setError((e as Error).message);
    }
    setBusy(false);
  }

  const router = useRouter();

  async function support() {
    const why = (await ask(`Why are you opening ${b.name}'s dashboard? (Saved in the activity log.)`, { value: "Looking into a problem the owner reported" }));
    if (!why || why.trim().length < 3) return;
    setBusy(true);
    try {
      await api(`/admin/businesses/${b.id}/support`, { method: "POST", body: JSON.stringify({ reason: why.trim() }) });
      router.push(`/dashboard/${b.id}`);
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  }

  const rows: [string, string][] = [
    ["Industry", b.industry],
    ["Joined", day(b.created_at)],
    ["Plan", `${b.plan}${b.billing_interval ? ` (${b.billing_interval}ly)` : ""}${b.monthly_cents ? ` · ${money(b.monthly_cents)}/mo` : ""}`],
    ["Design", `${b.design_choice} · ${b.design_status}${b.studio_access ? " · Studio access" : ""}`],
    ["Team", `${b.team} ${b.team === 1 ? "person" : "people"}`],
    ["Sales (30 days)", `${money(b.sales_30d_cents)} from ${b.sales_30d_count} ${b.sales_30d_count === 1 ? "sale" : "sales"}`],
    ["Tools", b.modules.join(", ").replaceAll("_", " ") || "none"],
  ];

  return (
    <div className="space-y-4 bg-slate-50 px-4 py-4 text-sm">
      <dl className="grid gap-x-6 gap-y-1.5 sm:grid-cols-2">
        {rows.map(([k, v]) => (
          <div key={k} className="flex gap-2"><dt className="w-28 shrink-0 text-slate-500">{k}</dt><dd className="capitalize text-slate-900">{v}</dd></div>
        ))}
      </dl>
      <div className="flex flex-wrap items-center gap-3">
        <button onClick={support} disabled={busy}
          className="rounded-lg bg-indigo-600 px-3 py-1.5 font-semibold text-white hover:bg-indigo-500 disabled:opacity-50">
          🔍 See their dashboard (support view)
        </button>
        <a href={siteUrl(b.address)} target="_blank" rel="noreferrer" className="rounded-lg bg-white px-3 py-1.5 font-medium text-slate-700 ring-1 ring-slate-300 hover:ring-slate-400">
          🛍️ See their store (what shoppers see) ↗
        </a>
      </div>
      <BusinessMore businessId={b.id} />
      {b.status === "suspended" ? (
        <div className="rounded-lg bg-rose-50 p-3 ring-1 ring-rose-200">
          <p className="text-rose-800">Suspended {b.suspended_at ? day(b.suspended_at) : ""}: {b.suspended_reason}</p>
          <button disabled={busy} onClick={() => act("restore")} className="mt-2 rounded-lg bg-white px-3 py-1.5 font-semibold text-slate-900 ring-1 ring-slate-300 hover:ring-slate-400 disabled:opacity-50">
            Put it back online
          </button>
        </div>
      ) : (
        <div className="flex flex-wrap gap-2">
          <input value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Why (the owners are emailed this)" aria-label="Reason" className={`min-w-0 flex-1 ${inputClass}`} />
          <button disabled={busy || reason.trim().length < 3}
            onClick={async () => { if ((await confirmAction(`Suspend ${b.name}? Their store goes offline right away (their dashboard and data stay).`))) act("suspend", { reason: reason.trim() }); }}
            className="rounded-lg px-3 py-1.5 font-semibold text-rose-700 ring-1 ring-rose-300 hover:bg-rose-50 disabled:opacity-50">
            Suspend
          </button>
        </div>
      )}
      <ErrorNote>{error}</ErrorNote>
    </div>
  );
}
