"use client";

import { useState, type FormEvent } from "react";
import { useBusiness } from "@/components/business-context";
import { DomainsCard } from "@/components/domains-card";
import { ProfileCard } from "@/components/profile-card";
import { TaxCard } from "@/components/tax-card";
import { SearchCard } from "@/components/search-card";
import { Button, Card, ErrorNote, Loading, inputClass } from "@/components/ui";
import { api } from "@/lib/api";
import { money } from "@/lib/money";
import type { BusinessDetail, Design, PaymentSetup, Site } from "@/lib/types";
import { useApi } from "@/lib/use-api";

const SWATCHES = ["#4f46e5", "#0f172a", "#db2777", "#dc2626", "#ea580c", "#16a34a", "#0891b2", "#7c3aed"];

// The homepage's main headline and intro: the first heading and text blocks on the home page.
function homeBlocks(design: Design) {
  const home = design.pages.find((p) => p.path === "/") ?? design.pages[0];
  const seen = new Set<string>();
  const order: string[] = [];
  const walk = (id: string) => {
    if (seen.has(id) || !design.nodes[id]) return;
    seen.add(id);
    order.push(id);
    design.nodes[id].children?.forEach(walk);
  };
  if (home) walk(home.rootId);
  return {
    heading: order.find((id) => design.nodes[id].type === "heading"),
    text: order.find((id) => design.nodes[id].type === "text"),
  };
}

export default function SettingsPage() {
  const { business, setBusiness } = useBusiness();
  const readOnly = business.role === "staff";

  return (
    <fieldset disabled={readOnly} className="space-y-6">
      {readOnly && <p className="text-sm text-slate-500">Only owners and admins can change store settings.</p>}
      {business.role !== "staff" && <PaymentsCard businessId={business.id} isOwner={business.role === "owner"} />}
      {business.role !== "staff" && <TaxCard businessId={business.id} canEdit />}
      {business.role !== "staff" && <DomainsCard businessId={business.id} />}
      {business.role !== "staff" && <SearchCard businessId={business.id} address={business.domains.find((d) => d.is_primary)?.hostname} />}
      <NameCard business={business} onSaved={setBusiness} />
      <ProfileCard businessId={business.id} canEdit={business.role !== "staff"} />
      <LookCard businessId={business.id} />
    </fieldset>
  );
}

function PaymentsCard({ businessId, isOwner }: { businessId: string; isOwner: boolean }) {
  const { data, error: loadError } = useApi<PaymentSetup>(`/businesses/${businessId}/payments`);
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);

  async function setup() {
    setBusy(true);
    setError(undefined);
    try {
      const { url } = await api<{ url: string }>(`/businesses/${businessId}/payments/setup`, { method: "POST" });
      window.location.assign(url); // Stripe's secure sign-up; it sends you back here when done
    } catch (err) {
      setError((err as Error).message);
      setBusy(false);
    }
  }

  const description = "Customers pay you directly by card, Apple Pay and Google Pay. Money goes to your own Stripe account, then to your bank.";
  if (loadError) return <Card title="Get paid" description={description}><ErrorNote>{loadError}</ErrorNote></Card>;
  if (!data) return <Card title="Get paid" description={description}><Loading /></Card>;
  if (!data.available) {
    return <Card title="Get paid" description={description}><p className="text-sm text-slate-500">Card payments aren&apos;t switched on for this KIKI server yet. Checkout runs in test mode.</p></Card>;
  }
  return (
    <Card
      title="Get paid"
      description={description}
      action={data.ready ? <span className="rounded-full bg-green-50 px-2.5 py-1 text-xs font-semibold text-green-700 ring-1 ring-green-200">Taking payments</span> : undefined}
    >
      {data.ready ? (
        <div className="space-y-4">
          <dl className="grid grid-cols-2 gap-4 sm:max-w-md">
            <div><dt className="text-xs text-slate-500">Ready to pay out</dt><dd className="text-2xl font-semibold text-slate-900">{money(data.balance_available_cents)}</dd></div>
            <div><dt className="text-xs text-slate-500">On the way</dt><dd className="text-2xl font-semibold text-slate-900">{money(data.balance_pending_cents)}</dd></div>
          </dl>
          {data.payouts && data.payouts.length > 0 && (
            <div>
              <p className="text-xs font-medium text-slate-500">Payouts to your bank</p>
              <ul className="mt-1 divide-y divide-slate-100 text-sm">
                {data.payouts.map((p, i) => (
                  <li key={i} className="flex justify-between py-1.5">
                    <span>{new Date(`${p.arrival_date}T12:00:00`).toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric" })}</span>
                    <span className="font-medium">{money(p.amount_cents)}</span>
                    <span className={`text-xs ${p.status === "paid" ? "text-green-700" : p.status === "failed" ? "text-red-600" : "text-slate-500"}`}>
                      {{ paid: "Arrived", pending: "Scheduled", in_transit: "On the way", canceled: "Cancelled", failed: "Failed" }[p.status] ?? p.status}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          )}
          <p className="text-xs text-slate-500">
            Stripe pays out to your bank automatically. KIKI&apos;s fee is {data.fee_percent}% per online sale, plus Stripe&apos;s card fees. Manage payouts, refunds and disputes in your Stripe dashboard.
          </p>
          <div className="flex flex-wrap gap-3">
            <a href="https://dashboard.stripe.com" target="_blank" rel="noreferrer" className="rounded-lg px-3 py-2 text-sm font-semibold ring-1 ring-slate-300 hover:bg-slate-50">Open Stripe dashboard ↗</a>
            {data.needs_info > 0 && isOwner && <Button variant="secondary" onClick={setup} disabled={busy}>Update details</Button>}
          </div>
        </div>
      ) : (
        <div className="space-y-3">
          {data.connected && (
            <div className="rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-800">
              {data.needs_info > 0 ? "Stripe still needs a few details from you before you can take payments." : "Stripe is reviewing your details. This usually takes a few minutes."}
            </div>
          )}
          {isOwner ? (
            <Button onClick={setup} disabled={busy}>{busy ? "Opening Stripe…" : data.connected ? "Finish setting up" : "Set up payments"}</Button>
          ) : (
            <p className="text-sm text-slate-500">Ask the store owner to set up payments.</p>
          )}
          <p className="text-xs text-slate-500">Takes about 5 minutes. Have your business details and bank account ready.</p>
        </div>
      )}
      <div className="mt-2"><ErrorNote>{error}</ErrorNote></div>
    </Card>
  );
}

function NameCard({ business, onSaved }: { business: BusinessDetail; onSaved: (b: BusinessDetail) => void }) {
  const [name, setName] = useState(business.name);
  const [error, setError] = useState<string>();
  const [saved, setSaved] = useState(false);

  async function save(e: FormEvent) {
    e.preventDefault();
    setError(undefined);
    setSaved(false);
    try {
      onSaved(await api<BusinessDetail>(`/businesses/${business.id}`, { method: "PATCH", body: JSON.stringify({ name }) }));
      setSaved(true);
    } catch (err) {
      setError((err as Error).message);
    }
  }

  return (
    <Card title="Store name" description="Shown on your store, your customers' accounts and the dashboard. Your web address stays the same.">
      <form onSubmit={save} className="flex flex-wrap gap-3">
        <input required minLength={2} maxLength={120} value={name} onChange={(e) => setName(e.target.value)} className={`max-w-md flex-1 ${inputClass}`} />
        <Button type="submit" disabled={name.trim() === business.name}>
          Save
        </Button>
      </form>
      {saved && <p className="mt-2 text-sm text-green-700">Saved.</p>}
      <div className="mt-2">
        <ErrorNote>{error}</ErrorNote>
      </div>
    </Card>
  );
}

function LookCard({ businessId }: { businessId: string }) {
  const { data: sites, error: loadError } = useApi<Site[]>(`/businesses/${businessId}/sites`);
  const site = sites?.[0];
  if (loadError) return <ErrorNote>{loadError}</ErrorNote>;
  if (!sites) return <Loading />;
  if (!site) return null;
  return <LookForm key={site.id} businessId={businessId} site={site} />;
}

function LookForm({ businessId, site }: { businessId: string; site: Site }) {
  const blocks = homeBlocks(site.design);
  const [color, setColor] = useState(site.design.theme?.primaryColor ?? "#4f46e5");
  const [headline, setHeadline] = useState(String(blocks.heading ? site.design.nodes[blocks.heading].props?.text ?? "" : ""));
  const [intro, setIntro] = useState(String(blocks.text ? site.design.nodes[blocks.text].props?.text ?? "" : ""));
  const [error, setError] = useState<string>();
  const [status, setStatus] = useState<string>();
  const [busy, setBusy] = useState(false);

  async function save(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(undefined);
    setStatus(undefined);
    const design: Design = structuredClone(site.design);
    design.theme = { ...design.theme, primaryColor: color };
    const setText = (id: string | undefined, text: string) => {
      if (id) design.nodes[id] = { ...design.nodes[id], props: { ...design.nodes[id].props, text } };
    };
    setText(blocks.heading, headline);
    setText(blocks.text, intro);
    try {
      await api(`/businesses/${businessId}/sites/${site.id}/design`, { method: "PUT", body: JSON.stringify({ design }) });
      await api(`/businesses/${businessId}/sites/${site.id}/publish`, { method: "POST" });
      setStatus("Saved and live on your store.");
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card title="Look and homepage" description="Your brand color and homepage text. To design every page of your site, open KIKI Studio from the menu (Design your site).">
      <form onSubmit={save} className="space-y-5">
        <div>
          <p className="text-sm font-medium text-slate-700">Brand color</p>
          <div className="mt-2 flex flex-wrap items-center gap-2">
            {SWATCHES.map((c) => (
              <button
                key={c}
                type="button"
                aria-label={`Use ${c}`}
                onClick={() => setColor(c)}
                style={{ background: c }}
                className={`size-8 rounded-full ring-offset-2 ${color.toLowerCase() === c ? "ring-2 ring-slate-900" : ""}`}
              />
            ))}
            <input type="color" aria-label="Custom color" value={color} onChange={(e) => setColor(e.target.value)} className="size-8 cursor-pointer rounded" />
          </div>
        </div>
        {blocks.heading && (
          <label className="block text-sm font-medium text-slate-700">
            Homepage headline
            <input required maxLength={120} value={headline} onChange={(e) => setHeadline(e.target.value)} className={`mt-1 ${inputClass}`} />
          </label>
        )}
        {blocks.text && (
          <label className="block text-sm font-medium text-slate-700">
            Homepage text
            <textarea rows={3} maxLength={500} value={intro} onChange={(e) => setIntro(e.target.value)} className={`mt-1 ${inputClass}`} />
          </label>
        )}
        <div className="rounded-xl p-8 text-center ring-1 ring-slate-200">
          <p className="text-xs font-semibold tracking-wide text-slate-400 uppercase">Preview</p>
          <p className="mt-3 text-2xl font-extrabold text-slate-900">{headline}</p>
          <p className="mt-2 text-slate-500">{intro}</p>
          <span style={{ background: color }} className="mt-4 inline-block rounded-lg px-4 py-2 text-sm font-semibold text-white">
            Buttons look like this
          </span>
        </div>
        <ErrorNote>{error}</ErrorNote>
        {status && <p className="text-sm text-green-700">{status}</p>}
        <div className="flex justify-end">
          <Button type="submit" disabled={busy}>
            {busy ? "Publishing…" : "Save and publish"}
          </Button>
        </div>
      </form>
    </Card>
  );
}
