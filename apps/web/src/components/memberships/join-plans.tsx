"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState, type FormEvent } from "react";
import { ErrorNote, inputClass } from "@/components/ui";
import { money } from "@/lib/money";
import { useCustomerEmail } from "@/lib/session";
import { shopApi } from "@/lib/shop-api";
import type { Customer, PublicMemberPlan } from "@/lib/types";
import { per } from "./status";

/** The plans side by side; choosing one asks for a name and email, then payment on Stripe. */
export function JoinPlans({ plans, host, base }: { plans: PublicMemberPlan[]; host: string; base: string }) {
  const router = useRouter();
  const customer = useCustomerEmail(host);
  const [chosen, setChosen] = useState<PublicMemberPlan>();
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!customer) return;
    shopApi<Customer>(host, "/account", { customer }).then((c) => {
      setName((n) => n || c.display_name);
      setEmail((e) => e || c.email);
    }, () => {});
  }, [customer, host]);

  async function join(e: FormEvent) {
    e.preventDefault();
    if (!chosen) return;
    setBusy(true);
    setError(undefined);
    try {
      const r = await shopApi<{ checkout_url: string | null; member_id: string; access_key: string }>(host, `/member-plans/${chosen.id}/join`, {
        method: "POST", customer, body: JSON.stringify({ name, email }),
      });
      if (r.checkout_url) window.location.assign(r.checkout_url); // Stripe's secure payment page; it sends them back to their membership
      else router.push(`${base}/member/${r.member_id}?key=${encodeURIComponent(r.access_key)}`);
    } catch (err) {
      setError((err as Error).message);
      setBusy(false);
    }
  }

  return (
    <div className="space-y-8">
      <ul className={`grid gap-6 ${plans.length > 2 ? "md:grid-cols-3" : "md:grid-cols-2"}`}>
        {plans.map((p) => (
          <li key={p.id} className={`flex flex-col rounded-2xl p-6 ring-2 ${chosen?.id === p.id ? "ring-[var(--store)]" : "ring-slate-200"}`}>
            <p className="text-lg font-semibold text-slate-900">{p.name}</p>
            <p className="mt-2 text-3xl font-bold text-slate-900">{money(p.price_cents)}<span className="text-base font-normal text-slate-500">/{per(p.interval)}</span></p>
            {p.description && <p className="mt-3 text-sm text-slate-600">{p.description}</p>}
            {p.perks.length > 0 && (
              <ul className="mt-4 flex-1 space-y-2 text-sm text-slate-700">
                {p.perks.map((perk) => <li key={perk} className="flex gap-2"><span className="text-[var(--store)]">✓</span>{perk}</li>)}
              </ul>
            )}
            <button type="button" disabled={p.full} onClick={() => { setChosen(p); setError(undefined); }}
              className="mt-6 w-full rounded-lg bg-[var(--store)] py-2.5 font-semibold text-white hover:opacity-90 disabled:bg-slate-300">
              {p.full ? "Full right now" : chosen?.id === p.id ? "Selected" : "Join"}
            </button>
          </li>
        ))}
      </ul>
      {chosen && (
        <form onSubmit={join} className="mx-auto max-w-md space-y-3 rounded-2xl p-6 ring-1 ring-slate-200">
          <p className="font-semibold text-slate-900">Join {chosen.name} · {money(chosen.price_cents)}/{per(chosen.interval)}</p>
          <input required maxLength={120} autoComplete="name" placeholder="Your name" aria-label="Name" value={name} onChange={(e) => setName(e.target.value)} className={inputClass} />
          <input required type="email" autoComplete="email" placeholder="Email" aria-label="Email" value={email} onChange={(e) => setEmail(e.target.value)} className={inputClass} />
          <ErrorNote>{error}</ErrorNote>
          <button type="submit" disabled={busy} className="w-full rounded-lg bg-[var(--store)] py-3 font-semibold text-white hover:opacity-90 disabled:opacity-50">
            {busy ? "One moment…" : "Continue to payment"}
          </button>
          <p className="text-center text-xs text-slate-500">Renews every {per(chosen.interval)} until you cancel. Cancel anytime from your membership page.</p>
        </form>
      )}
    </div>
  );
}
