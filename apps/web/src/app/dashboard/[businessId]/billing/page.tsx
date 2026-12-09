"use client";

import { useEffect, useState } from "react";
import { useBusiness } from "@/components/business-context";
import { Button, Card, ErrorNote, Loading } from "@/components/ui";
import { api } from "@/lib/api";
import { money } from "@/lib/money";
import type { Billing, DesignKey, PlanCatalog, PlanKey } from "@/lib/types";

const ACTIVE = ["trialing", "active", "past_due"];
const day = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString(undefined, { month: "long", day: "numeric", year: "numeric" }) : "");

export default function BillingPage() {
  const { business } = useBusiness();
  const [billing, setBilling] = useState<Billing>();
  const [catalog, setCatalog] = useState<PlanCatalog>();
  const [error, setError] = useState<string>();

  useEffect(() => {
    // Coming back from Stripe Checkout: record what was bought, then tidy the address bar.
    const checkout = new URLSearchParams(window.location.search).get("checkout");
    if (checkout) window.history.replaceState(null, "", window.location.pathname);
    const q = checkout ? `?checkout=${encodeURIComponent(checkout)}` : "";
    Promise.all([api<Billing>(`/businesses/${business.id}/billing${q}`), api<PlanCatalog>("/billing/plans")]).then(
      ([b, c]) => {
        setBilling(b);
        setCatalog(c);
      },
      (e: Error) => setError(e.message),
    );
  }, [business.id]);

  if (error) return <ErrorNote>{error}</ErrorNote>;
  if (!billing || !catalog) return <Loading />;
  if (!billing.available) {
    return <Card title="Plan & billing"><p className="text-sm text-slate-500">Billing isn&apos;t switched on for this KIKI server yet.</p></Card>;
  }
  return ACTIVE.includes(billing.status) ? (
    <CurrentPlan billing={billing} catalog={catalog} businessId={business.id} />
  ) : (
    <ChoosePlan billing={billing} catalog={catalog} businessId={business.id} />
  );
}

/** A design's one-time price, always shown: crossed out with a note when it's included. */
function PriceTag({ cents, note, included = false }: { cents: number; note?: string; included?: boolean }) {
  return (
    <span className="shrink-0 text-right text-sm leading-tight">
      <span className={included ? "text-slate-400 line-through" : "font-semibold text-slate-900"}>{money(cents)}</span>
      {!included && <span className="text-slate-500"> once</span>}
      {note && <span className={`block text-xs font-semibold ${included ? "text-emerald-700" : "text-slate-500"}`}>{note}</span>}
    </span>
  );
}

async function go(path: string, body?: object) {
  const { url } = await api<{ url: string }>(path, { method: "POST", body: body ? JSON.stringify(body) : undefined });
  window.location.assign(url); // Stripe's secure pages; they send you back here
}

function ChoosePlan({ billing, catalog, businessId }: { billing: Billing; catalog: PlanCatalog; businessId: string }) {
  const [interval, setBilledEvery] = useState<"month" | "year">("month");
  const [plan, setPlan] = useState<PlanKey>("growth");
  const [design, setDesign] = useState<DesignKey>("studio");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const chosen = catalog.plans.find((p) => p.key === plan)!;
  // What's charged today: Premium includes every design; Studio's fee waits until Studio launches.
  const designCost = (key: DesignKey) =>
    plan === "premium" || (key === "studio" && (!billing.studio_live || billing.studio_access)) ? 0 : catalog.designs.find((d) => d.key === key)!.price_cents;
  const priceTag = (key: DesignKey) => {
    const listed = catalog.designs.find((d) => d.key === key)!.price_cents;
    if (plan === "premium") return <PriceTag cents={listed} included note="Included in Premium" />;
    if (key === "studio" && billing.studio_access) return <PriceTag cents={listed} included note="You have it" />;
    if (key === "studio" && !billing.studio_live) return <PriceTag cents={listed} note="Not charged until Studio launches" />;
    return <PriceTag cents={listed} note={key === "studio" ? undefined : "Includes KIKI Studio"} />;
  };
  const planCost = interval === "year" ? chosen.yearly_cents : chosen.monthly_cents;

  async function start() {
    setBusy(true);
    setError(undefined);
    try {
      await go(`/businesses/${businessId}/billing/checkout`, { plan, interval, design });
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  }

  return (
    <div className="space-y-8">
      {billing.status === "canceled" && <p className="rounded-lg bg-amber-50 px-4 py-3 text-sm text-amber-800 ring-1 ring-amber-200">Your plan has ended. Choose a plan to keep your store running.</p>}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h2 className="text-xl font-semibold text-slate-900">Choose your plan</h2>
          <p className="text-sm text-slate-500">
            {billing.trial_available ? `Free for ${catalog.trial_days} days, then billed ${interval === "year" ? "yearly" : "monthly"}. Cancel anytime.` : "Cancel anytime."}
          </p>
        </div>
        <div className="flex rounded-lg bg-slate-100 p-1 text-sm font-semibold">
          {(["month", "year"] as const).map((i) => (
            <button key={i} type="button" onClick={() => setBilledEvery(i)} className={`rounded-md px-4 py-1.5 ${interval === i ? "bg-white shadow-sm" : "text-slate-500"}`}>
              {i === "month" ? "Monthly" : "Yearly · save 20%"}
            </button>
          ))}
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {catalog.plans.map((p) => {
          const on = p.key === plan;
          return (
            <button
              key={p.key}
              type="button"
              onClick={() => setPlan(p.key)}
              aria-pressed={on}
              className={`relative flex flex-col rounded-xl bg-white p-5 text-left shadow-sm ring-2 transition ${on ? "ring-indigo-600" : "ring-transparent hover:ring-slate-300"}`}
            >
              {p.key === "growth" && <span className="absolute -top-2.5 right-4 rounded-full bg-indigo-600 px-2 py-0.5 text-xs font-semibold text-white">Most popular</span>}
              <span className="font-semibold text-slate-900">{p.name}</span>
              <span className="text-xs text-slate-500">{p.tagline}</span>
              <span className="mt-3 text-3xl font-bold text-slate-900">
                {money(interval === "year" ? Math.round(p.yearly_cents / 12) : p.monthly_cents)}
                <span className="text-sm font-normal text-slate-500">/mo</span>
              </span>
              <span className="text-xs text-slate-500">{interval === "year" ? `${money(p.yearly_cents)} billed yearly` : "billed monthly"}</span>
              <ul className="mt-4 space-y-1.5 text-sm text-slate-600">
                {p.features.map((f) => (
                  <li key={f} className="flex gap-2"><span className="text-indigo-600">✓</span>{f}</li>
                ))}
              </ul>
            </button>
          );
        })}
      </div>

      <div>
        <h2 className="text-xl font-semibold text-slate-900">How should your site be designed?</h2>
        <p className="text-sm text-slate-500">One-time fees. Both KIKI designs include KIKI Studio, so you can keep editing your site yourself.</p>
        <div className="mt-4 grid gap-3 md:grid-cols-3">
          {catalog.designs.map((d) => {
            const on = d.key === design;
            return (
              <button key={d.key} type="button" onClick={() => setDesign(d.key)} aria-pressed={on}
                className={`rounded-xl bg-white p-4 text-left shadow-sm ring-2 ${on ? "ring-indigo-600" : "ring-transparent hover:ring-slate-300"}`}>
                <span className="flex items-start justify-between gap-2">
                  <span className="font-semibold text-slate-900">{d.name}</span>
                  <span className="max-w-[10rem]">{priceTag(d.key)}</span>
                </span>
                <span className="mt-1 block text-sm text-slate-500">{d.description}</span>
              </button>
            );
          })}
        </div>
      </div>

      <Card>
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="text-sm">
            <p className="font-semibold text-slate-900">
              KIKI {chosen.name} · {money(planCost)}/{interval === "year" ? "year" : "month"}
              {designCost(design) > 0 && ` + ${catalog.designs.find((d) => d.key === design)!.name} ${money(designCost(design))} once`}
            </p>
            <p className="text-slate-500">
              {billing.trial_available
                ? `Today: ${money(designCost(design))}. Your plan starts after the ${catalog.trial_days}-day free trial.`
                : `Today: ${money(planCost + designCost(design))}.`}{" "}
              KIKI fee on your online sales: {chosen.fee_percent}%.
            </p>
          </div>
          {billing.can_manage ? (
            <Button onClick={start} disabled={busy}>
              {busy ? "Opening Stripe…" : billing.trial_available ? "Start free trial" : "Continue to payment"}
            </Button>
          ) : (
            <p className="text-sm text-slate-500">Only the owner can choose a plan.</p>
          )}
        </div>
        <div className="mt-2"><ErrorNote>{error}</ErrorNote></div>
      </Card>
    </div>
  );
}

function CurrentPlan({ billing, catalog, businessId }: { billing: Billing; catalog: PlanCatalog; businessId: string }) {
  const plan = catalog.plans.find((p) => p.key === billing.plan)!;
  const [busy, setBusy] = useState<string>();
  const [error, setError] = useState<string>();

  async function open(what: string, path: string, body?: object) {
    setBusy(what);
    setError(undefined);
    try {
      await go(path, body);
    } catch (e) {
      setError((e as Error).message);
      setBusy(undefined);
    }
  }

  const badge =
    billing.status === "past_due"
      ? ["Payment problem", "bg-red-50 text-red-700 ring-red-200"]
      : billing.cancel_at_period_end
        ? [`Ends ${day(billing.renews_at)}`, "bg-amber-50 text-amber-800 ring-amber-200"]
        : billing.status === "trialing"
          ? [`Free trial until ${day(billing.trial_ends_at)}`, "bg-indigo-50 text-indigo-700 ring-indigo-200"]
          : ["Active", "bg-green-50 text-green-700 ring-green-200"];
  const price = billing.interval === "year" ? `${money(plan.yearly_cents)}/year` : `${money(plan.monthly_cents)}/month`;

  return (
    <div className="space-y-6">
      <Card
        title={`KIKI ${plan.name}`}
        description={plan.tagline}
        action={<span className={`rounded-full px-2.5 py-1 text-xs font-semibold ring-1 ${badge[1]}`}>{badge[0]}</span>}
      >
        <dl className="grid gap-4 text-sm sm:grid-cols-3">
          <div><dt className="text-slate-500">Price</dt><dd className="font-semibold text-slate-900">{price}</dd></div>
          <div>
            <dt className="text-slate-500">{billing.cancel_at_period_end ? "Ends on" : billing.status === "trialing" ? "First payment" : "Renews on"}</dt>
            <dd className="font-semibold text-slate-900">{day(billing.renews_at)}</dd>
          </div>
          <div><dt className="text-slate-500">KIKI fee on online sales</dt><dd className="font-semibold text-slate-900">{billing.fee_percent}%</dd></div>
        </dl>
        {billing.status === "past_due" && (
          <p className="mt-4 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">Your last payment didn&apos;t go through. Update your card to keep your store running.</p>
        )}
        {billing.can_manage ? (
          <div className="mt-5 flex flex-wrap gap-3">
            <Button onClick={() => open("portal", `/businesses/${businessId}/billing/portal`)} disabled={!!busy}>
              {busy === "portal" ? "Opening Stripe…" : "Change plan or card"}
            </Button>
            <p className="self-center text-xs text-slate-500">Switch plans, update your card, download invoices or cancel, on Stripe&apos;s secure page.</p>
          </div>
        ) : (
          <p className="mt-4 text-sm text-slate-500">Only the owner can change the plan.</p>
        )}
      </Card>

      <Card title="Your site's design">
        {billing.design_status === "none" ? (
          <div className="space-y-4">
            <p className="text-sm text-slate-600">
              {billing.studio_access
                ? "You have KIKI Studio, so you can design your site yourself. Want our designers to do it for you?"
                : billing.studio_live
                  ? "Get KIKI Studio to design your site yourself ($100 once), or have our designers do it for you."
                  : "KIKI Studio is coming soon: access will be $100 once. Or have our designers design your site for you (includes Studio)."}
            </p>
            <div className="grid gap-3 md:grid-cols-2">
              {catalog.designs.filter((d) => d.key !== "studio" || (billing.studio_live && !billing.studio_access)).map((d) => {
                const cost = billing.plan === "premium" ? 0 : d.price_cents;
                const tag = billing.plan === "premium"
                  ? <PriceTag cents={d.price_cents} included note="Included in Premium" />
                  : <PriceTag cents={d.price_cents} note={d.key === "studio" ? undefined : "Includes KIKI Studio"} />;
                return (
                  <div key={d.key} className="rounded-lg p-4 ring-1 ring-slate-200">
                    <p className="flex justify-between gap-2 font-semibold text-slate-900"><span>{d.name}</span>{tag}</p>
                    <p className="mt-1 text-sm text-slate-500">{d.description}</p>
                    {billing.can_manage && cost > 0 && (
                      <Button variant="secondary" className="mt-3" disabled={!!busy} onClick={() => open(d.key, `/businesses/${businessId}/billing/checkout`, { plan: billing.plan, design: d.key })}>
                        {busy === d.key ? "Opening Stripe…" : "Get this design"}
                      </Button>
                    )}
                    {cost === 0 && <p className="mt-3 text-sm text-indigo-700">Included in Premium. We&apos;ll be in touch to get started.</p>}
                  </div>
                );
              })}
            </div>
          </div>
        ) : (
          <p className="text-sm text-slate-600">
            {billing.design_status === "paid" && `Your ${catalog.designs.find((d) => d.key === billing.design_choice)?.name.toLowerCase()} is paid for. Our design team will email you within one business day to collect your logo, photos and ideas.`}
            {billing.design_status === "in_progress" && "Our designers are working on your site. You'll get a preview to review before anything goes live."}
            {billing.design_status === "delivered" && "Your new design is live. You can keep adjusting it in KIKI Studio anytime."}
          </p>
        )}
      </Card>
      <ErrorNote>{error}</ErrorNote>
    </div>
  );
}
