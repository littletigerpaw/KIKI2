"use client";

import { useState, type FormEvent } from "react";
import { Button, Card, ErrorNote, Loading, inputClass } from "@/components/ui";
import { api } from "@/lib/api";
import { useApi } from "@/lib/use-api";
import { confirmAction } from "@/lib/dialog";

interface DomainInfo {
  hostname: string;
  kind: "subdomain" | "custom";
  verified: boolean;
  is_primary: boolean;
  problem: string | null;
  checked_at: string | null;
  url: string;
  records: { type: string; name: string; value: string; purpose: string }[];
}

/** The store's web addresses: the free KIKI one (its main address), and a domain it already owns. */
export function DomainsCard({ businessId }: { businessId: string }) {
  const { data, error: loadError, reload } = useApi<DomainInfo[]>(`/businesses/${businessId}/domains`);
  const [hostname, setHostname] = useState("");
  const [ownOpen, setOwnOpen] = useState(false);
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
    <Card title="Web addresses" description="Where customers find your store. Your KIKI address is free and always works.">
      {loadError ? <ErrorNote>{loadError}</ErrorNote> : !data ? <Loading /> : (
        <ul className="space-y-3">
          {data.map((d) => (
            <li key={d.hostname} className="rounded-lg p-4 ring-1 ring-slate-200">
              <div className="flex flex-wrap items-center gap-3">
                <a href={d.verified ? d.url : undefined} target="_blank" rel="noreferrer" className={`font-medium ${d.verified ? "text-indigo-600 hover:underline" : "text-slate-900"}`}>{d.hostname}</a>
                {d.is_primary && <span className="rounded-full bg-indigo-50 px-2 py-0.5 text-xs font-semibold text-indigo-700">Main address</span>}
                {d.kind === "subdomain" && <span className="text-xs text-slate-500">Free with KIKI</span>}
                {d.kind === "custom" && (d.verified
                  ? <span className="rounded-full bg-green-50 px-2 py-0.5 text-xs font-semibold text-green-700">Connected · secure (https)</span>
                  : <span className="rounded-full bg-amber-50 px-2 py-0.5 text-xs font-semibold text-amber-800">Waiting for DNS</span>)}
                <span className="ml-auto flex gap-3 text-sm">
                  {d.verified && !d.is_primary && <button onClick={() => run(d.hostname, () => api(path(d, "/primary"), { method: "POST" }))} disabled={!!busy} className="font-medium text-indigo-600">Make main address</button>}
                  {d.kind === "custom" && <button onClick={async () => (await confirmAction(`Disconnect ${d.hostname} from your store?`)) && run(d.hostname, () => api(path(d), { method: "DELETE" }))} disabled={!!busy} className="text-slate-400 hover:text-red-600">Remove</button>}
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

