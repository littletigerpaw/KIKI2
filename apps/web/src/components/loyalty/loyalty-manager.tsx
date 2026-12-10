"use client";

import { useState, type FormEvent } from "react";
import { Button, Card, ErrorNote, Loading, inputClass } from "@/components/ui";
import { api } from "@/lib/api";
import { money, toCents, toDollars } from "@/lib/money";
import { useApi } from "@/lib/use-api";

interface Settings { earn: "visit" | "dollar"; reward_at: number; reward_cents: number; since: string | null }
interface Member { email: string; name: string; balance: number; rewards: number }
interface Program { settings: Settings; members: Member[]; rewards_issued: number; rewards_cents: number }

/** Loyalty & rewards: set the program up, see members' cards, add stamps by hand. */
export function LoyaltyManager({ businessId, manager }: { businessId: string; manager: boolean }) {
  const path = `/businesses/${businessId}/loyalty`;
  const { data, error, setData } = useApi<Program>(path);
  if (error) return <ErrorNote>{error}</ErrorNote>;
  if (!data) return <Loading />;
  const s = data.settings;
  const unit = s.earn === "visit" ? "stamp" : "point";

  return (
    <div className="space-y-6">
      <SettingsCard path={path} program={data} manager={manager} onSaved={setData} />
      {s.since && (
        <>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
            <Stat label="Members earning" value={String(data.members.length)} />
            <Stat label="Rewards earned" value={String(data.rewards_issued)} />
            <Stat label="Store credit given" value={money(data.rewards_cents)} />
          </div>
          <Card title="Members" description={`Customers with an account earn automatically. Anyone on the team can add or remove ${unit}s by hand.`}>
            <GiveStamps path={path} unit={unit} onSaved={setData} />
            {data.members.length === 0 ? <p className="mt-4 text-sm text-slate-500">Nobody has earned yet. {unit === "stamp" ? "Stamps" : "Points"} appear here as customers with an account buy and book.</p> : (
              <ul className="mt-4 divide-y divide-slate-100">
                {data.members.map((m) => (
                  <li key={m.email} className="flex flex-wrap items-center gap-3 py-2.5 text-sm">
                    <span className="min-w-0 flex-1"><span className="font-medium text-slate-900">{m.name}</span> <span className="text-slate-500">{m.email}</span></span>
                    <Progress balance={m.balance} goal={s.reward_at} />
                    <span className="w-24 text-right text-xs text-slate-500">{m.rewards} {m.rewards === 1 ? "reward" : "rewards"}</span>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </>
      )}
    </div>
  );
}

function Progress({ balance, goal }: { balance: number; goal: number }) {
  if (goal <= 12) {
    return (
      <span className="flex gap-1" aria-label={`${balance} of ${goal}`}>
        {Array.from({ length: goal }, (_, i) => <span key={i} className={`size-3 rounded-full ${i < balance ? "bg-indigo-600" : "bg-slate-200"}`} />)}
      </span>
    );
  }
  return (
    <span className="flex items-center gap-2">
      <span className="h-2 w-32 overflow-hidden rounded-full bg-slate-200"><span className="block h-full bg-indigo-600" style={{ width: `${Math.min((balance / goal) * 100, 100)}%` }} /></span>
      <span className="text-xs tabular-nums text-slate-600">{balance}/{goal}</span>
    </span>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-xl bg-white p-4 shadow-sm ring-1 ring-slate-200">
      <p className="text-xs font-medium text-slate-500">{label}</p>
      <p className="mt-1 text-2xl font-semibold text-slate-900 tabular-nums">{value}</p>
    </div>
  );
}

function SettingsCard({ path, program, manager, onSaved }: { path: string; program: Program; manager: boolean; onSaved: (p: Program) => void }) {
  const s = program.settings;
  const [earn, setEarn] = useState(s.earn);
  const [goal, setGoal] = useState(String(s.reward_at));
  const [reward, setReward] = useState(toDollars(s.reward_cents));
  const [error, setError] = useState<string>();
  const [done, setDone] = useState(false);
  const [busy, setBusy] = useState(false);

  async function save(e: FormEvent) {
    e.preventDefault();
    const cents = toCents(reward);
    if (!cents || cents < 100) return setError("Set a reward of at least $1");
    setBusy(true);
    setError(undefined);
    try {
      onSaved(await api<Program>(path, { method: "PUT", body: JSON.stringify({ earn, reward_at: Number(goal), reward_cents: cents }) }));
      setDone(true);
    } catch (err) {
      setError((err as Error).message);
    }
    setBusy(false);
  }

  const unit = earn === "visit" ? "stamps" : "points";
  return (
    <Card title="Your loyalty program" description={s.since
      ? `Running since ${new Date(s.since).toLocaleDateString(undefined, { dateStyle: "medium" })}. Purchases and visits from then on count.`
      : "Reward your regulars. Customers with an account earn automatically on what they buy and book, from when you start."}>
      <form onSubmit={save}>
        <fieldset disabled={!manager} className="space-y-4">
          <div className="flex flex-col gap-2 text-sm text-slate-700 sm:flex-row sm:gap-6">
            <label className="flex items-center gap-2"><input type="radio" checked={earn === "visit"} onChange={() => setEarn("visit")} /> A stamp per visit or purchase</label>
            <label className="flex items-center gap-2"><input type="radio" checked={earn === "dollar"} onChange={() => setEarn("dollar")} /> A point per $1 spent</label>
          </div>
          <div className="flex flex-wrap items-center gap-2 text-sm text-slate-700">
            At
            <input type="number" min={1} max={1000} required value={goal} onChange={(e) => setGoal(e.target.value)} className={`w-24 ${inputClass}`} />
            {unit}, they get
            <span className="relative w-28">
              <span className="pointer-events-none absolute inset-y-0 left-3 flex items-center text-slate-400">$</span>
              <input inputMode="decimal" required value={reward} onChange={(e) => setReward(e.target.value)} className={`pl-6 ${inputClass}`} />
            </span>
            of store credit.
          </div>
          <p className="text-xs text-slate-500">
            e.g. {earn === "visit" ? `buy ${Number(goal) - 1 || 9}, get the next ${money(toCents(reward) ?? 0)} free` : `spend $${goal}, get ${money(toCents(reward) ?? 0)} back`}. The reward is emailed as a code
            that works like a gift card at every checkout, online and at the Register.
          </p>
          <ErrorNote>{error}</ErrorNote>
          {manager && (
            <div className="flex items-center gap-3">
              <Button type="submit" disabled={busy}>{busy ? "Saving…" : s.since ? "Save" : "Start the program"}</Button>
              {done && <span className="text-sm text-green-700">Saved.</span>}
            </div>
          )}
        </fieldset>
      </form>
    </Card>
  );
}

function GiveStamps({ path, unit, onSaved }: { path: string; unit: string; onSaved: (p: Program) => void }) {
  const [email, setEmail] = useState("");
  const [points, setPoints] = useState("1");
  const [reason, setReason] = useState("");
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);

  async function give(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(undefined);
    try {
      onSaved(await api<Program>(`${path}/adjust`, { method: "POST", body: JSON.stringify({ email, points: Number(points), reason }) }));
      setEmail("");
      setReason("");
    } catch (err) {
      setError((err as Error).message);
    }
    setBusy(false);
  }

  return (
    <form onSubmit={give} className="flex flex-wrap items-center gap-2 rounded-lg bg-slate-50 p-3 text-sm">
      <input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} placeholder="customer@email.com" className={`w-56 ${inputClass}`} />
      <input type="number" required min={-1000} max={1000} value={points} onChange={(e) => setPoints(e.target.value)} aria-label={`${unit}s to add (negative to remove)`} className={`w-20 ${inputClass}`} />
      <input maxLength={200} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Why (optional)" className={`w-48 ${inputClass}`} />
      <Button type="submit" variant="secondary" disabled={busy}>{busy ? "…" : `Give ${unit}s`}</Button>
      <span className="w-full"><ErrorNote>{error}</ErrorNote></span>
    </form>
  );
}
