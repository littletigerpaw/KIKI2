"use client";

import { useState, type FormEvent } from "react";
import { Button, Card, ErrorNote, Loading, inputClass } from "@/components/ui";
import { api } from "@/lib/api";
import { money, toCents } from "@/lib/money";
import { useApi } from "@/lib/use-api";
import { ask, confirmAction } from "@/lib/dialog";

type Kind = "service" | "event" | "tour";
interface Rule { kind: Kind; id: string | null }
interface Plan {
  id: string; name: string; description: string; credits: number; price_cents: number; expires_days: number | null;
  applies_to: Rule[]; active: boolean; position: number; sold: number;
}
interface Pack {
  id: string; name: string; holder_name: string; holder_email: string; credits_total: number; credits_left: number;
  expires_at: string | null; price_cents: number; source: "sold" | "issued"; status: "active" | "disabled";
  card_label: string | null; created_at: string; usable: boolean; covers: string[];
}
interface Detail extends Pack {
  history: { credits: number; kind: string; label: string | null; credits_after: number; by_email: string | null; created_at: string }[];
}
interface Target { kind: Kind; id: string; name: string }

const day = (iso: string) => new Date(iso).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" });
const KIND: Record<string, string> = { issue: "Added", use: "Used", return: "Given back", adjust: "Adjusted" };
const ALL: Record<Kind, string> = { service: "All classes & appointments", event: "All events", tour: "All tours" };
const credits = (n: number) => `${n} ${Math.abs(n) === 1 ? "credit" : "credits"}`;

function expiry(p: Pack) {
  if (p.status === "disabled") return "Switched off";
  if (!p.expires_at) return "Never expires";
  return new Date(p.expires_at) < new Date() ? `Expired ${day(p.expires_at)}` : `Expires ${day(p.expires_at)}`;
}

export function PacksManager({ businessId, manager }: { businessId: string; manager: boolean }) {
  const [tab, setTab] = useState<"customers" | "plans">("customers");
  return (
    <div className="space-y-6">
      <div className="flex gap-1 rounded-lg bg-slate-100 p-1 text-sm font-medium sm:w-fit">
        {(["customers", "plans"] as const).map((t) => (
          <button key={t} onClick={() => setTab(t)} className={`flex-1 rounded-md px-4 py-1.5 sm:flex-none ${tab === t ? "bg-white shadow-sm" : "text-slate-600"}`}>
            {t === "customers" ? "Customers' packs" : "Packs you sell"}
          </button>
        ))}
      </div>
      {tab === "customers" ? <CustomerPacks businessId={businessId} manager={manager} /> : <Plans businessId={businessId} manager={manager} />}
    </div>
  );
}

// ---------- Customers' packs ----------

function CustomerPacks({ businessId, manager }: { businessId: string; manager: boolean }) {
  const [q, setQ] = useState("");
  const [search, setSearch] = useState("");
  const { data, error, reload } = useApi<{ packs: Pack[]; credits_outstanding: number; sold_cents: number; active: number }>(
    `/businesses/${businessId}/packs${search ? `?q=${encodeURIComponent(search)}` : ""}`,
  );
  const [open, setOpen] = useState<string>();
  const [adding, setAdding] = useState(false);

  if (open) return <PackDetail businessId={businessId} packId={open} manager={manager} onBack={() => { setOpen(undefined); reload(); }} />;
  if (adding) return <AddPack businessId={businessId} onDone={(id) => { setAdding(false); if (id) setOpen(id); else reload(); }} />;

  return (
    <div className="space-y-6">
      <div className="grid gap-4 sm:grid-cols-3">
        <Stat label="Packs sold (all time)" value={data ? money(data.sold_cents) : "…"} />
        <Stat label="Credits not used yet" value={data ? String(data.credits_outstanding) : "…"} hint="Classes you still owe customers" />
        <Stat label="Packs in use" value={data ? String(data.active) : "…"} />
      </div>
      <Card
        title="Customers' packs"
        description="Customers buy packs on your site and use a credit each time they book. Look someone up to use a credit for a walk-in."
        action={manager && <Button onClick={() => setAdding(true)}>Add a pack</Button>}
      >
        <form onSubmit={(e) => { e.preventDefault(); setSearch(q); }} className="mb-4 flex gap-2">
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Name or email" aria-label="Search packs" className={`max-w-sm ${inputClass}`} />
          <Button type="submit" variant="secondary">Search</Button>
          {search && <button type="button" onClick={() => { setQ(""); setSearch(""); }} className="text-sm text-slate-500">Clear</button>}
        </form>
        <ErrorNote>{error}</ErrorNote>
        {!data ? <Loading /> : data.packs.length === 0 ? (
          <p className="rounded-lg bg-slate-50 px-4 py-10 text-center text-sm text-slate-500">{search ? "No packs match." : "No packs sold yet."}</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="text-xs text-slate-500"><tr><th className="py-2 font-medium">Customer</th><th className="font-medium">Pack</th><th className="font-medium">Credits left</th><th className="font-medium">Expiry</th></tr></thead>
              <tbody className="divide-y divide-slate-100">
                {data.packs.map((p) => (
                  <tr key={p.id} onClick={() => setOpen(p.id)} className={`cursor-pointer hover:bg-slate-50 ${p.usable ? "" : "text-slate-400"}`}>
                    <td className="py-2.5">{p.holder_name}<span className="block text-xs text-slate-500">{p.holder_email}</span></td>
                    <td>{p.name}<span className="block text-xs text-slate-500">{p.source === "issued" ? "Given by the team" : `${money(p.price_cents)} · ${day(p.created_at)}`}</span></td>
                    <td className="font-semibold">{p.credits_left}<span className="font-normal text-slate-500"> / {p.credits_total}</span></td>
                    <td className="text-slate-500">{expiry(p)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </div>
  );
}

function Stat({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <div className="rounded-xl bg-white p-5 shadow-sm ring-1 ring-slate-200">
      <p className="text-sm text-slate-500">{label}</p>
      <p className="mt-1 text-2xl font-bold text-slate-900">{value}</p>
      {hint && <p className="text-xs text-slate-400">{hint}</p>}
    </div>
  );
}

function PackDetail({ businessId, packId, manager, onBack }: { businessId: string; packId: string; manager: boolean; onBack: () => void }) {
  const path = `/businesses/${businessId}/packs/${packId}`;
  const { data: p, error, reload } = useApi<Detail>(path);
  const [count, setCount] = useState("1");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState<string>();

  async function run(action: string, body: object) {
    setBusy(true);
    setActionError(undefined);
    try {
      await api(`${path}/${action}`, { method: "POST", body: JSON.stringify(body) });
      setCount("1");
      setNote("");
      reload();
    } catch (e) {
      setActionError((e as Error).message);
    }
    setBusy(false);
  }

  function useCredits(e: FormEvent) {
    e.preventDefault();
    const n = parseInt(count, 10);
    if (!n || n < 1) return setActionError("Enter how many credits to use");
    run("use", { credits: n, note: note || null });
  }

  if (error) return <ErrorNote>{error}</ErrorNote>;
  if (!p) return <Loading />;
  return (
    <div className="space-y-6">
      <button onClick={onBack} className="text-sm text-slate-500 hover:text-slate-800">← All packs</button>
      <div className="grid gap-6 lg:grid-cols-[1fr_340px]">
        <Card title={`${p.holder_name} · ${p.name}`} description={`${p.holder_email} · ${p.source === "issued" ? "Given by the team" : `Bought for ${money(p.price_cents)}${p.card_label ? ` (${p.card_label})` : ""}`} on ${day(p.created_at)}`}>
          <p className="text-3xl font-bold text-slate-900">{p.credits_left} <span className="text-base font-normal text-slate-500">of {credits(p.credits_total)} left</span></p>
          <p className="mt-1 text-sm text-slate-600">{expiry(p)} · For {p.covers.join(", ")}</p>
          <h3 className="mt-6 text-sm font-semibold text-slate-900">History</h3>
          <ul className="mt-2 divide-y divide-slate-100 text-sm">
            {p.history.map((h, i) => (
              <li key={i} className="flex justify-between gap-3 py-2">
                <span>{KIND[h.kind] ?? h.kind}{h.label ? ` · ${h.label}` : ""}<span className="block text-xs text-slate-500">{day(h.created_at)}{h.by_email ? ` · ${h.by_email}` : ""}</span></span>
                <span className="text-right"><span className={h.credits < 0 ? "text-slate-900" : "text-green-700"}>{h.credits < 0 ? "−" : "+"}{Math.abs(h.credits)}</span><span className="block text-xs text-slate-500">{h.credits_after} left</span></span>
              </li>
            ))}
          </ul>
        </Card>
        <div className="space-y-6">
          <Card title="Use for a walk-in">
            {!p.usable ? <p className="text-sm text-slate-500">{p.credits_left === 0 ? "No credits left." : "This pack has expired or is switched off."}</p> : (
              <form onSubmit={useCredits} className="space-y-3">
                <input inputMode="numeric" value={count} onChange={(e) => setCount(e.target.value)} placeholder="Credits" aria-label="Credits to use" className={inputClass} />
                <input maxLength={200} value={note} onChange={(e) => setNote(e.target.value)} placeholder="Which class (optional)" aria-label="Note" className={inputClass} />
                <Button type="submit" disabled={busy}>Use {credits(parseInt(count, 10) || 0)}</Button>
              </form>
            )}
          </Card>
          {manager && (
            <Card title="Manage">
              <div className="space-y-3 text-sm">
                <button disabled={busy} onClick={async () => {
                  const raw = (await ask("Add or remove how many credits? Use a minus to remove (e.g. -1 or 2)"));
                  const n = raw ? parseInt(raw, 10) : NaN;
                  const why = n ? (await ask("Reason (shown in the history)")) : null;
                  if (n && why) run("adjust", { credits: n, note: why });
                }} className="block font-medium text-indigo-600">Add or remove credits</button>
                <button disabled={busy} onClick={async () => {
                  const raw = (await ask("New expiry date (YYYY-MM-DD), or leave empty for no expiry", { value: p.expires_at ? p.expires_at.slice(0, 10) : "" }));
                  if (raw === null) return;
                  if (raw.trim() && Number.isNaN(Date.parse(raw))) return setActionError("Use a date like 2027-03-31");
                  run("expiry", { expires_at: raw.trim() ? new Date(`${raw.trim()}T23:59:59`).toISOString() : null });
                }} className="block font-medium text-indigo-600">Change the expiry date</button>
                <button disabled={busy} onClick={() => run("status", { status: p.status === "active" ? "disabled" : "active" })} className={`block font-medium ${p.status === "active" ? "text-red-600" : "text-indigo-600"}`}>
                  {p.status === "active" ? "Switch off" : "Switch back on"}
                </button>
              </div>
            </Card>
          )}
          <ErrorNote>{actionError}</ErrorNote>
        </div>
      </div>
    </div>
  );
}

function AddPack({ businessId, onDone }: { businessId: string; onDone: (id?: string) => void }) {
  const { data: plans } = useApi<Plan[]>(`/businesses/${businessId}/pack-plans`);
  const [v, setV] = useState({ plan_id: "", name: "", email: "", paid: "yes" });
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);
  const set = (k: keyof typeof v) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setV({ ...v, [k]: e.target.value });

  async function save(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      const pack = await api<Pack>(`/businesses/${businessId}/packs`, { method: "POST", body: JSON.stringify({
        plan_id: v.plan_id || plans?.[0]?.id, name: v.name, email: v.email, paid_in_person: v.paid === "yes",
      }) });
      onDone(pack.id);
    } catch (err) {
      setError((err as Error).message);
      setBusy(false);
    }
  }

  const label = "block text-sm font-medium text-slate-700";
  if (!plans) return <Loading />;
  if (plans.length === 0) return <Card title="Add a pack"><p className="text-sm text-slate-500">Create a pack under “Packs you sell” first.</p><Button className="mt-4" variant="secondary" onClick={() => onDone()}>Back</Button></Card>;
  return (
    <form onSubmit={save} className="space-y-6">
      <button type="button" onClick={() => onDone()} className="text-sm text-slate-500 hover:text-slate-800">← All packs</button>
      <Card title="Add a pack to a customer" description="For packs paid at the counter (cash or another card machine), or given as a gift or make-good. The customer can then use it online too.">
        <div className="grid gap-4 sm:grid-cols-2">
          <label className={label}>Pack
            <select value={v.plan_id || plans[0].id} onChange={set("plan_id")} className={`mt-1 ${inputClass}`}>
              {plans.map((p) => <option key={p.id} value={p.id}>{p.name} · {credits(p.credits)} · {money(p.price_cents)}</option>)}
            </select>
          </label>
          <label className={label}>Paid?
            <select value={v.paid} onChange={set("paid")} className={`mt-1 ${inputClass}`}>
              <option value="yes">Yes, paid in person</option>
              <option value="no">No, it&apos;s a gift from us</option>
            </select>
          </label>
          <label className={label}>Customer&apos;s name<input required maxLength={120} value={v.name} onChange={set("name")} className={`mt-1 ${inputClass}`} /></label>
          <label className={label}>Customer&apos;s email<input required type="email" value={v.email} onChange={set("email")} className={`mt-1 ${inputClass}`} /></label>
        </div>
      </Card>
      <ErrorNote>{error}</ErrorNote>
      <div className="flex gap-3">
        <Button type="submit" disabled={busy}>{busy ? "Adding…" : "Add pack"}</Button>
        <Button type="button" variant="secondary" onClick={() => onDone()}>Cancel</Button>
      </div>
    </form>
  );
}

// ---------- Packs you sell ----------

function Plans({ businessId, manager }: { businessId: string; manager: boolean }) {
  const { data, error, reload } = useApi<Plan[]>(`/businesses/${businessId}/pack-plans`);
  const { data: targets } = useApi<Target[]>(`/businesses/${businessId}/pack-plans/targets`);
  const [editing, setEditing] = useState<Plan | "new">();
  const names = Object.fromEntries((targets ?? []).map((t) => [t.id, t.name]));

  if (editing) return <PlanForm businessId={businessId} plan={editing === "new" ? undefined : editing} targets={targets ?? []} onDone={() => { setEditing(undefined); reload(); }} />;
  return (
    <Card
      title="Packs you sell"
      description="Shown on your site's Class packs page. Customers pay once, then use a credit per person each time they book."
      action={manager && <Button onClick={() => setEditing("new")}>New pack</Button>}
    >
      <ErrorNote>{error}</ErrorNote>
      {!data ? <Loading /> : data.length === 0 ? (
        <p className="rounded-lg bg-slate-50 px-4 py-10 text-center text-sm text-slate-500">No packs yet. Try “10 classes for $150, use within 6 months”.</p>
      ) : (
        <ul className="divide-y divide-slate-100">
          {data.map((p) => (
            <li key={p.id} className="flex items-center justify-between gap-4 py-3">
              <div>
                <p className="font-medium text-slate-900">{p.name}{!p.active && <span className="ml-2 rounded bg-slate-100 px-1.5 text-xs text-slate-500">Hidden</span>}</p>
                <p className="text-sm text-slate-500">
                  {credits(p.credits)} · {money(p.price_cents)} ({money(Math.round(p.price_cents / p.credits))} each) · {p.expires_days ? `use within ${p.expires_days} days` : "never expires"}
                </p>
                <p className="text-xs text-slate-400">For {p.applies_to.map((r) => (r.id ? names[r.id] ?? "…" : ALL[r.kind])).join(", ")} · {p.sold} sold</p>
              </div>
              {manager && <Button variant="secondary" onClick={() => setEditing(p)}>Edit</Button>}
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

function PlanForm({ businessId, plan, targets, onDone }: { businessId: string; plan?: Plan; targets: Target[]; onDone: () => void }) {
  const [v, setV] = useState({
    name: plan?.name ?? "", description: plan?.description ?? "", credits: String(plan?.credits ?? 10),
    price: plan ? (plan.price_cents / 100).toFixed(2) : "", expires: plan?.expires_days ? String(plan.expires_days) : "", active: plan?.active ?? true,
  });
  const [rules, setRules] = useState<Rule[]>(plan?.applies_to ?? [{ kind: "service", id: null }]);
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);
  const set = (k: keyof typeof v) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setV({ ...v, [k]: e.target.value });
  const has = (r: Rule) => rules.some((x) => x.kind === r.kind && x.id === r.id);
  const toggle = (r: Rule) => {
    if (has(r)) return setRules(rules.filter((x) => !(x.kind === r.kind && x.id === r.id)));
    // "All classes" replaces single picks of that kind; a single pick replaces "all".
    setRules([...rules.filter((x) => x.kind !== r.kind || (r.id !== null && x.id !== null)), r]);
  };
  const kinds = (["service", "event", "tour"] as Kind[]).filter((k) => k === "service" || targets.some((t) => t.kind === k));

  async function save(e: FormEvent) {
    e.preventDefault();
    const price = toCents(v.price || "0");
    if (price === null) return setError("Enter a price");
    if (!rules.length) return setError("Choose what the pack can be used for");
    setBusy(true);
    try {
      const body = JSON.stringify({ name: v.name, description: v.description, credits: parseInt(v.credits, 10), price_cents: price,
        expires_days: v.expires ? parseInt(v.expires, 10) : null, applies_to: rules, active: v.active, position: plan?.position ?? 0 });
      await api(`/businesses/${businessId}/pack-plans${plan ? `/${plan.id}` : ""}`, { method: plan ? "PUT" : "POST", body });
      onDone();
    } catch (err) {
      setError((err as Error).message);
      setBusy(false);
    }
  }

  async function remove() {
    if (!plan || !(await confirmAction(`Stop selling “${plan.name}”? Customers who already bought it keep their credits.`))) return;
    await api(`/businesses/${businessId}/pack-plans/${plan.id}`, { method: "DELETE" }).then(onDone, (e: Error) => setError(e.message));
  }

  const label = "block text-sm font-medium text-slate-700";
  return (
    <form onSubmit={save} className="space-y-6">
      <button type="button" onClick={onDone} className="text-sm text-slate-500 hover:text-slate-800">← Packs you sell</button>
      <Card title={plan ? `Edit ${plan.name}` : "New class pack"} description={plan ? "Changes apply to packs bought from now on." : undefined}>
        <div className="grid gap-4 sm:grid-cols-2">
          <label className={`${label} sm:col-span-2`}>Name<input required maxLength={120} value={v.name} onChange={set("name")} placeholder="10-class pack" className={`mt-1 ${inputClass}`} /></label>
          <label className={label}>Credits (classes)<input required inputMode="numeric" value={v.credits} onChange={set("credits")} className={`mt-1 ${inputClass}`} /></label>
          <label className={label}>Price ($)<input required inputMode="decimal" value={v.price} onChange={set("price")} className={`mt-1 ${inputClass}`} /></label>
          <label className={label}>Use within (days)<input inputMode="numeric" value={v.expires} onChange={set("expires")} placeholder="Empty = never expires" className={`mt-1 ${inputClass}`} /></label>
          <label className="flex items-center gap-2 self-end pb-2 text-sm text-slate-700"><input type="checkbox" checked={v.active} onChange={(e) => setV({ ...v, active: e.target.checked })} /> Show on my site</label>
          <label className={`${label} sm:col-span-2`}>Description (optional)<textarea rows={2} maxLength={1000} value={v.description} onChange={set("description")} className={`mt-1 ${inputClass}`} /></label>
        </div>
        <h3 className="mt-6 text-sm font-semibold text-slate-900">Can be used for</h3>
        <div className="mt-2 space-y-4 text-sm">
          {kinds.map((k) => (
            <div key={k}>
              <label className="flex items-center gap-2 font-medium"><input type="checkbox" checked={has({ kind: k, id: null })} onChange={() => toggle({ kind: k, id: null })} /> {ALL[k]}</label>
              {!has({ kind: k, id: null }) && (
                <div className="mt-1 ml-6 flex flex-wrap gap-x-4 gap-y-1">
                  {targets.filter((t) => t.kind === k).map((t) => (
                    <label key={t.id} className="flex items-center gap-2 text-slate-600"><input type="checkbox" checked={has({ kind: k, id: t.id })} onChange={() => toggle({ kind: k, id: t.id })} /> {t.name}</label>
                  ))}
                </div>
              )}
            </div>
          ))}
        </div>
      </Card>
      <ErrorNote>{error}</ErrorNote>
      <div className="flex gap-3">
        <Button type="submit" disabled={busy}>{busy ? "Saving…" : "Save"}</Button>
        <Button type="button" variant="secondary" onClick={onDone}>Cancel</Button>
        {plan && <button type="button" onClick={remove} className="ml-auto text-sm font-medium text-red-600">Stop selling</button>}
      </div>
    </form>
  );
}
