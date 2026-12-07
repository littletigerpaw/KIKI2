"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { CardStep, resumedPayment, type PaymentStart } from "@/components/payments/card-step";
import { ErrorNote, Loading } from "@/components/ui";
import { money } from "@/lib/money";
import { useCustomerEmail } from "@/lib/session";
import { shopApi } from "@/lib/shop-api";

export interface PublicPackPlan { id: string; name: string; description: string; credits: number; price_cents: number; expires_days: number | null; covers: string[] }
export interface MyPack {
  id: string; name: string; credits_total: number; credits_left: number; expires_at: string | null; status: string; usable: boolean; covers: string[];
  history: { credits: number; kind: string; label: string | null; created_at: string }[];
}

const day = (iso: string) => new Date(iso).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" });
const credits = (n: number) => `${n} ${n === 1 ? "credit" : "credits"}`;

function within(days: number | null) {
  if (!days) return "Never expires";
  if (days % 30 === 0) return `Use within ${days / 30} ${days === 30 ? "month" : "months"}`;
  return `Use within ${days} days`;
}

/** The store's Class packs page: the packs for sale, and the signed-in customer's own. */
export function PacksStore({ host, base, plans }: { host: string; base: string; plans: PublicPackPlan[] }) {
  const customer = useCustomerEmail(host);
  const [mine, setMine] = useState<MyPack[]>();
  const [buying, setBuying] = useState<PublicPackPlan>();
  const [payment, setPayment] = useState<PaymentStart>();
  const [done, setDone] = useState<string>();
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);

  const load = useCallback(() => {
    if (customer) shopApi<MyPack[]>(host, "/packs/mine", { customer }).then(setMine, () => setMine([]));
  }, [customer, host]);
  useEffect(load, [load]);

  const body = (planId: string, intent: string | null = null) => JSON.stringify({ plan_id: planId, payment_intent_id: intent });

  function bought(pack: { name: string }) {
    setDone(pack.name);
    setBuying(undefined);
    setPayment(undefined);
    load();
  }

  const place = async (json: string) => bought(await shopApi<{ name: string }>(host, "/packs", { method: "POST", customer, body: json }));

  // Back from a payment method that left the page: finish the purchase (once signed in is known).
  useEffect(() => {
    const back = customer ? resumedPayment() : null;
    if (!back) return;
    const json = JSON.stringify({ ...JSON.parse(back.saved), payment_intent_id: back.intentId });
    shopApi<{ name: string }>(host, "/packs", { method: "POST", customer, body: json }).then(bought, (e: Error) => setError(e.message));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [customer]);

  async function buy(plan: PublicPackPlan) {
    setBuying(plan);
    setDone(undefined);
    setError(undefined);
    setBusy(true);
    try {
      const p = await shopApi<PaymentStart>(host, "/packs/pay", { method: "POST", customer, body: body(plan.id) });
      if (p.required) setPayment(p);
      else await place(body(plan.id));
    } catch (err) {
      setError((err as Error).message);
    }
    setBusy(false);
  }

  if (customer === undefined) return <Loading />;
  return (
    <div className="space-y-12">
      {done && (
        <p className="rounded-xl bg-green-50 px-5 py-4 text-center font-semibold text-green-800">
          Your {done} is ready! Choose <em>Use my class pack</em> when you book.
        </p>
      )}
      {customer && mine && mine.length > 0 && <MyPacksList packs={mine} />}

      <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
        {plans.map((p) => (
          <div key={p.id} className={`flex flex-col rounded-2xl p-6 ring-1 ${buying?.id === p.id ? "ring-2 ring-[var(--store)]" : "ring-slate-200"}`}>
            <h2 className="text-lg font-semibold text-slate-900">{p.name}</h2>
            <p className="mt-2 text-3xl font-bold text-slate-900">{money(p.price_cents)}</p>
            <p className="text-sm text-slate-500">
              {credits(p.credits)}
              {p.credits > 1 && ` · ${money(Math.round(p.price_cents / p.credits))} per class`}
            </p>
            {p.description && <p className="mt-3 text-sm text-slate-600">{p.description}</p>}
            <ul className="mt-4 flex-1 space-y-1 text-sm text-slate-600">
              <li>✓ {within(p.expires_days)}</li>
              <li>✓ For {p.covers.join(", ").toLowerCase()}</li>
              <li>✓ Cancel in time and the credit comes back</li>
            </ul>
            {customer ? (
              <button onClick={() => buy(p)} disabled={busy || !!payment}
                className="mt-6 w-full rounded-lg bg-[var(--store)] py-2.5 font-semibold text-white hover:opacity-90 disabled:opacity-50">
                {busy && buying?.id === p.id ? "One moment…" : "Buy"}
              </button>
            ) : (
              <Link href={`${base}/account`} className="mt-6 block w-full rounded-lg bg-[var(--store)] py-2.5 text-center font-semibold text-white hover:opacity-90">
                Sign in to buy
              </Link>
            )}
          </div>
        ))}
      </div>

      {buying && payment && (
        <div className="mx-auto max-w-md space-y-3">
          <p className="text-center font-semibold text-slate-900">{buying.name} · {money(buying.price_cents)}</p>
          <CardStep start={payment} label="Pay" onAuthorized={(id) => place(body(buying.id, id))} onBack={() => { setPayment(undefined); setBuying(undefined); }} resume={body(buying.id)} />
        </div>
      )}
      <ErrorNote>{error}</ErrorNote>
      {!customer && (
        <p className="text-center text-sm text-slate-500">
          Packs are kept on your account, so you can book with them from any device.{" "}
          <Link href={`${base}/account`} className="font-semibold text-[var(--store)]">Sign in or create an account</Link>
        </p>
      )}
    </div>
  );
}

export function MyPacksList({ packs }: { packs: MyPack[] }) {
  return (
    <section>
      <h2 className="text-lg font-semibold text-slate-900">Your class packs</h2>
      <ul className="mt-3 space-y-3">
        {packs.map((p) => (
          <li key={p.id} className={`rounded-xl px-5 py-4 ring-1 ring-slate-200 ${p.usable ? "" : "opacity-60"}`}>
            <div className="flex items-baseline justify-between gap-4">
              <span className="font-semibold text-slate-900">{p.name}</span>
              <span className="text-lg font-bold text-slate-900">{p.credits_left}<span className="text-sm font-normal text-slate-500"> of {p.credits_total} left</span></span>
            </div>
            <p className="text-sm text-slate-500">
              {p.status !== "active" ? "Not in use. Please contact us." : p.expires_at ? `${new Date(p.expires_at) < new Date() ? "Expired" : "Use by"} ${day(p.expires_at)}` : "Never expires"}
              {" · "}For {p.covers.join(", ").toLowerCase()}
            </p>
            {p.history.some((h) => h.kind === "use") && (
              <details className="mt-2 text-sm">
                <summary className="cursor-pointer text-slate-500">History</summary>
                <ul className="mt-1 space-y-0.5 text-slate-600">
                  {p.history.filter((h) => h.kind !== "issue").map((h, i) => (
                    <li key={i}>{h.credits < 0 ? `Used ${-h.credits}` : `${h.credits} back`}{h.label ? ` · ${h.label}` : ""} <span className="text-slate-400">({day(h.created_at)})</span></li>
                  ))}
                </ul>
              </details>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}

/** For the account page. */
export function MyPacks({ host, base, email }: { host: string; base: string; email: string }) {
  const [packs, setPacks] = useState<MyPack[]>();
  useEffect(() => {
    shopApi<MyPack[]>(host, "/packs/mine", { customer: email }).then(setPacks, () => setPacks([]));
  }, [host, email]);
  if (!packs) return null;
  return (
    <div className="mt-10">
      {packs.length ? <MyPacksList packs={packs} /> : (
        <section>
          <h2 className="text-lg font-semibold text-slate-900">Your class packs</h2>
          <p className="mt-3 rounded-xl bg-slate-50 px-5 py-6 text-center text-sm text-slate-500">
            No class packs yet. <Link href={`${base}/packs`} className="font-semibold text-[var(--store)]">See packs</Link>
          </p>
        </section>
      )}
    </div>
  );
}

export interface UsablePack { id: string; name: string; credits_left: number; expires_at: string | null }

/** At checkout: the customer's packs that can pay for this (empty for guests). */
export function useUsablePacks(host: string, kind: "service" | "event" | "tour", id: string | undefined, enabled: boolean) {
  const customer = useCustomerEmail(host);
  const [packs, setPacks] = useState<UsablePack[]>([]);
  useEffect(() => {
    if (!enabled || !customer || !id) return;
    shopApi<UsablePack[]>(host, `/packs/usable?kind=${kind}&id=${id}`, { customer }).then(setPacks, () => setPacks([]));
  }, [enabled, customer, host, kind, id]);
  return enabled && customer ? packs : [];
}

/** "Use my class pack (7 left)": a choice between paying and using credits. */
export function PackChoice({ packs, value, onChange, needed, disabled }: {
  packs: UsablePack[]; value: string | null; onChange: (id: string | null) => void; needed: number; disabled?: boolean;
}) {
  if (!packs.length) return null;
  return (
    <fieldset disabled={disabled} className="space-y-2 rounded-lg bg-slate-50 p-3 text-sm">
      <label className="flex items-center gap-2">
        <input type="radio" checked={value === null} onChange={() => onChange(null)} /> Pay as usual
      </label>
      {packs.map((p) => (
        <label key={p.id} className={`flex items-center gap-2 ${p.credits_left < needed ? "text-slate-400" : ""}`}>
          <input type="radio" checked={value === p.id} disabled={p.credits_left < needed} onChange={() => onChange(p.id)} />
          <span>
            Use my {p.name} <span className="text-slate-500">({p.credits_left} left{needed > 1 ? `, uses ${needed}` : ""})</span>
          </span>
        </label>
      ))}
    </fieldset>
  );
}
