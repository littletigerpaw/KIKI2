"use client";

import { useEffect, useState, type FormEvent } from "react";
import { Button, Card, ErrorNote, Loading, inputClass } from "@/components/ui";
import { api } from "@/lib/api";
import { money } from "@/lib/money";
import { useApi } from "@/lib/use-api";

interface DomainInfo {
  hostname: string;
  kind: "subdomain" | "custom";
  source: "own" | "kiki";
  purchase_status: "pending" | "active" | "failed" | "test" | null;
  verified: boolean;
  is_primary: boolean;
  problem: string | null;
  checked_at: string | null;
  url: string;
  records: { type: string; name: string; value: string; purpose: string }[];
}

/** The store's web addresses: the free KIKI one, a domain KIKI gets for them, or one they already own. */
export function DomainsCard({ businessId, isOwner }: { businessId: string; isOwner: boolean }) {
  const { data, error: loadError, reload } = useApi<DomainInfo[]>(`/businesses/${businessId}/domains`);
  const [hostname, setHostname] = useState("");
  const [ownOpen, setOwnOpen] = useState(false);
  const registering = data?.some((d) => d.purchase_status === "pending");

  // While a domain is being registered, check every 10 seconds until it's live.
  useEffect(() => {
    if (!registering) return;
    const again = setInterval(reload, 10_000);
    return () => clearInterval(again);
  }, [registering, reload]);
  const [busy, setBusy] = useState<string>();
  const [error, setError] = useState<string>();

  async function run(what: string, fn: () => Promise<unknown>) {
    setBusy(what);
    setError(undefined);
    try {
      await fn();
      reload();
    } catch (e) {
      setError((e as Error).message);
    }
    setBusy(undefined);
  }

  function add(e: FormEvent) {
    e.preventDefault();
    run("add", async () => {
      await api(`/businesses/${businessId}/domains`, { method: "POST", body: JSON.stringify({ hostname }) });
      setHostname("");
    });
  }

  const path = (d: DomainInfo, action = "") => `/businesses/${businessId}/domains/${encodeURIComponent(d.hostname)}${action}`;
  return (
    <Card title="Web addresses" description="Where customers find your store. Your KIKI address is free, and one real domain (like yourbusiness.com) is included with your plan.">
      {isOwner && <GetDomain businessId={businessId} onDone={reload} />}
      {loadError ? <ErrorNote>{loadError}</ErrorNote> : !data ? <Loading /> : (
        <ul className="space-y-3">
          {data.map((d) => (
            <li key={d.hostname} className="rounded-lg p-4 ring-1 ring-slate-200">
              <div className="flex flex-wrap items-center gap-3">
                <a href={d.verified ? d.url : undefined} target="_blank" rel="noreferrer" className={`font-medium ${d.verified ? "text-indigo-600 hover:underline" : "text-slate-900"}`}>{d.hostname}</a>
                {d.is_primary && <span className="rounded-full bg-indigo-50 px-2 py-0.5 text-xs font-semibold text-indigo-700">Main address</span>}
                {d.kind === "subdomain" && <span className="text-xs text-slate-500">Free with KIKI</span>}
                {d.purchase_status === "pending" && <span className="rounded-full bg-indigo-50 px-2 py-0.5 text-xs font-semibold text-indigo-700">Registering… usually a few minutes</span>}
                {d.purchase_status === "failed" && <span className="rounded-full bg-red-50 px-2 py-0.5 text-xs font-semibold text-red-700">Registration failed</span>}
                {d.purchase_status === "test" && <span className="text-xs text-slate-500">Test mode: not really registered</span>}
                {d.kind === "custom" && d.purchase_status !== "pending" && d.purchase_status !== "failed" && (d.verified
                  ? <span className="rounded-full bg-green-50 px-2 py-0.5 text-xs font-semibold text-green-700">Connected · secure (https)</span>
                  : <span className="rounded-full bg-amber-50 px-2 py-0.5 text-xs font-semibold text-amber-800">Waiting for DNS</span>)}
                <span className="ml-auto flex gap-3 text-sm">
                  {d.verified && !d.is_primary && <button onClick={() => run(d.hostname, () => api(path(d, "/primary"), { method: "POST" }))} disabled={!!busy} className="font-medium text-indigo-600">Make main address</button>}
                  {d.kind === "custom" && <button onClick={() => confirm(d.source === "kiki" ? `Disconnect ${d.hostname} from your store? It stays registered to you.` : `Disconnect ${d.hostname}?`) && run(d.hostname, () => api(path(d), { method: "DELETE" }))} disabled={!!busy} className="text-slate-400 hover:text-red-600">Remove</button>}
                </span>
              </div>
              {d.records.length > 0 && (
                <div className="mt-3 space-y-3">
                  <p className="text-sm text-slate-600">Add these two records where you bought the domain (GoDaddy, Namecheap, Squarespace, Cloudflare…), in its DNS settings:</p>
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-sm">
                      <thead className="text-xs text-slate-500"><tr><th className="py-1 font-medium">Type</th><th className="font-medium">Name / Host</th><th className="font-medium">Value / Points to</th><th className="font-medium">Why</th></tr></thead>
                      <tbody>
                        {d.records.map((r) => (
                          <tr key={r.type} className="border-t border-slate-100">
                            <td className="py-2 font-mono font-semibold">{r.type}</td>
                            <td className="font-mono">{r.name}</td>
                            <td className="font-mono">
                              <span className="mr-2 break-all">{r.value}</span>
                              <button type="button" onClick={() => navigator.clipboard.writeText(r.value)} className="text-xs font-sans text-indigo-600">Copy</button>
                            </td>
                            <td className="text-slate-500">{r.purpose}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                  {d.problem && <p className="rounded-md bg-amber-50 px-3 py-2 text-sm text-amber-800">{d.problem}</p>}
                  <Button variant="secondary" onClick={() => run(d.hostname, () => api(path(d, "/check"), { method: "POST" }))} disabled={!!busy}>
                    {busy === d.hostname ? "Checking…" : "Check now"}
                  </Button>
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
      {data?.some((d) => d.problem && d.purchase_status === "failed") && <p className="mt-2 text-sm text-red-700">{data.find((d) => d.purchase_status === "failed")?.problem}</p>}
      <div className="mt-4">
        {ownOpen ? (
          <form onSubmit={add} className="flex flex-wrap gap-3">
            <input value={hostname} onChange={(e) => setHostname(e.target.value)} placeholder="www.yourbusiness.com" aria-label="Your domain" className={`max-w-sm flex-1 ${inputClass}`} />
            <Button type="submit" disabled={busy === "add" || hostname.trim().length < 4}>{busy === "add" ? "Adding…" : "Connect domain"}</Button>
            <p className="w-full text-xs text-slate-500">You&apos;ll add two records where you bought it, once. HTTPS (the padlock) is set up automatically.</p>
          </form>
        ) : (
          <button onClick={() => setOwnOpen(true)} className="text-sm font-medium text-slate-500 hover:text-slate-800">Already own a domain? Connect it →</button>
        )}
      </div>
      <div className="mt-2"><ErrorNote>{error}</ErrorNote></div>
    </Card>
  );
}

interface Offer { domain: string; available: boolean; price_cents: number | null; renewal_cents: number | null; included: boolean }

const EMPTY = { first_name: "", last_name: "", email: "", phone: "", address1: "", city: "", state: "", zip: "", country: "US" };

/** Search for a domain and get the one included with the plan: KIKI registers it in the business's name. */
function GetDomain({ businessId, onDone }: { businessId: string; onDone: () => void }) {
  const [q, setQ] = useState("");
  const [found, setFound] = useState<{ included_left: boolean; results: Offer[] }>();
  const [picked, setPicked] = useState<Offer>();
  const [contact, setContact] = useState(EMPTY);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();

  async function search(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(undefined);
    setPicked(undefined);
    try {
      setFound(await api(`/businesses/${businessId}/domains/search?q=${encodeURIComponent(q)}`));
    } catch (err) {
      setError((err as Error).message);
    }
    setBusy(false);
  }

  async function claim(e: FormEvent) {
    e.preventDefault();
    if (!picked) return;
    setBusy(true);
    setError(undefined);
    const phone = contact.phone.trim().startsWith("+") ? contact.phone.replace(/[^+\d]/g, "").replace(/^(\+1)(\d)/, "$1.$2") : `+1.${contact.phone.replace(/\D/g, "")}`;
    try {
      await api(`/businesses/${businessId}/domains/get`, { method: "POST", body: JSON.stringify({ domain: picked.domain, contact: { ...contact, phone } }) });
      setFound(undefined);
      setPicked(undefined);
      setQ("");
      onDone();
    } catch (err) {
      setError((err as Error).message);
    }
    setBusy(false);
  }

  const field = (key: keyof typeof EMPTY, label: string, opts: { type?: string; auto?: string; span?: boolean } = {}) => (
    <label className={`block text-sm font-medium text-slate-700 ${opts.span ? "sm:col-span-2" : ""}`}>
      {label}
      <input required type={opts.type ?? "text"} autoComplete={opts.auto} value={contact[key]} onChange={(e) => setContact({ ...contact, [key]: e.target.value })} className={`mt-1 ${inputClass}`} />
    </label>
  );

  return (
    <div className="mb-5 rounded-lg bg-indigo-50/50 p-4 ring-1 ring-indigo-100">
      <p className="font-semibold text-slate-900">Get your domain</p>
      <form onSubmit={search} className="mt-2 flex flex-wrap gap-3">
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Your business name, or a domain you want" aria-label="Search domains" className={`max-w-md flex-1 ${inputClass}`} />
        <Button type="submit" disabled={busy || q.trim().length < 2}>{busy && !picked ? "Searching…" : "Search"}</Button>
      </form>
      {found && !found.included_left && <p className="mt-3 text-sm text-slate-600">You&apos;ve used the domain included with your plan.</p>}
      {found && (
        <ul className="mt-3 divide-y divide-slate-100 rounded-lg bg-white ring-1 ring-slate-200">
          {found.results.map((o) => (
            <li key={o.domain} className="flex items-center gap-3 px-4 py-2.5 text-sm">
              <span className={`flex-1 font-medium ${o.available ? "text-slate-900" : "text-slate-400 line-through"}`}>{o.domain}</span>
              {!o.available ? <span className="text-xs text-slate-400">Taken</span>
                : o.included ? <span className="rounded-full bg-green-50 px-2 py-0.5 text-xs font-semibold text-green-700">Included</span>
                : <span className="text-xs text-slate-500">{o.renewal_cents != null ? `${money(o.renewal_cents)}/yr · not included` : "Not included"}</span>}
              {o.included && <Button onClick={() => setPicked(o)} disabled={busy}>{picked?.domain === o.domain ? "Selected" : "Get it"}</Button>}
            </li>
          ))}
        </ul>
      )}
      {picked && (
        <form onSubmit={claim} className="mt-4 space-y-3 rounded-lg bg-white p-4 ring-1 ring-slate-200">
          <p className="text-sm text-slate-700">
            <span className="font-semibold">{picked.domain}</span> will be registered in your name (you own it), and KIKI pays for it while you&apos;re on a plan. Registries need the owner&apos;s contact details; they&apos;re kept private.
          </p>
          <div className="grid gap-3 sm:grid-cols-2">
            {field("first_name", "First name", { auto: "given-name" })}
            {field("last_name", "Last name", { auto: "family-name" })}
            {field("email", "Email", { type: "email", auto: "email" })}
            {field("phone", "Phone", { type: "tel", auto: "tel" })}
            {field("address1", "Street address", { auto: "address-line1", span: true })}
            {field("city", "City", { auto: "address-level2" })}
            {field("state", "State", { auto: "address-level1" })}
            {field("zip", "ZIP", { auto: "postal-code" })}
            {field("country", "Country (2 letters)", { auto: "country" })}
          </div>
          <Button type="submit" disabled={busy}>{busy ? "Registering…" : `Get ${picked.domain}`}</Button>
        </form>
      )}
      <div className="mt-2"><ErrorNote>{error}</ErrorNote></div>
    </div>
  );
}
