"use client";

import Link from "next/link";
import { useState } from "react";
import { useBusiness } from "@/components/business-context";
import { Button, Card, ErrorNote, Loading, inputClass } from "@/components/ui";
import { api } from "@/lib/api";
import { confirmAction } from "@/lib/dialog";
import { useApi } from "@/lib/use-api";

interface Rules { enabled: boolean; blocked_ips: string[]; countries_mode: "off" | "block" | "allow_only"; countries: string[]; strict_checkout: boolean }
interface Event { ip: string; rule: string; label: string; path: string; count: number; last_at: string }
interface Protection { available: boolean; rules: Rules; countries_work: boolean; your_ip: string; stopped_7d: number; events: Event[] }

const when = (iso: string) => new Date(iso).toLocaleString(undefined, { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });

/** Advanced protection (Pro and Premium): the owner's own firewall rules for their store. */
export default function SecurityPage() {
  const { business } = useBusiness();
  const url = `/businesses/${business.id}/protection`;
  const { data, error, setData } = useApi<Protection>(url);
  const [draft, setDraft] = useState<{ ips: string; countries: string; rules: Rules }>();
  const [busy, setBusy] = useState(false);
  const [saveError, setSaveError] = useState<string>();
  const [saved, setSaved] = useState(false);

  if (error) return <ErrorNote>{error}</ErrorNote>;
  if (!data) return <Loading />;
  const d = draft ?? { ips: data.rules.blocked_ips.join("\n"), countries: data.rules.countries.join(", "), rules: data.rules };
  const edit = (next: Partial<typeof d>) => { setDraft({ ...d, ...next }); setSaved(false); };
  const rules = d.rules;

  async function save(confirmSelf = false) {
    setBusy(true);
    setSaveError(undefined);
    try {
      const body = { ...rules, blocked_ips: d.ips.split(/[\s,]+/).filter(Boolean), countries: d.countries.split(/[\s,]+/).filter(Boolean), confirm_self: confirmSelf };
      setData(await api<Protection>(url, { method: "PUT", body: JSON.stringify(body) }));
      setDraft(undefined);
      setSaved(true);
    } catch (e) {
      const msg = (e as Error).message;
      if (msg.includes("your own IP") && (await confirmAction(`${msg}\n\nSave anyway?`, { danger: true, okLabel: "Save anyway" }))) {
        setBusy(false);
        return save(true);
      }
      setSaveError(msg);
    }
    setBusy(false);
  }

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight text-slate-900">Security</h1>
        <p className="text-sm text-slate-500">
          KIKI&apos;s firewall protects every store from attacks and card fraud. Advanced protection adds your own rules on top.
        </p>
      </div>

      {!data.available && (
        <div className="rounded-xl bg-indigo-50 p-5 ring-1 ring-indigo-200">
          <p className="font-semibold text-indigo-900">🛡️ Advanced protection comes with Pro and Premium</p>
          <p className="mt-1 text-sm text-indigo-900">Block countries and IP addresses from your store, and turn on stricter limits that stop card testing early.</p>
          <Link href={`/dashboard/${business.id}/billing`} className="mt-3 inline-block rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-500">See plans</Link>
          {(data.rules.blocked_ips.length > 0 || data.rules.countries_mode !== "off" || data.rules.strict_checkout) && (
            <p className="mt-3 text-xs text-indigo-800">Your earlier rules are saved and will apply again if you move back to Pro or Premium.</p>
          )}
        </div>
      )}

      <fieldset disabled={!data.available || busy} className="space-y-6 disabled:opacity-60">
        <Card title="Your rules">
          <div className="space-y-5 text-sm">
            <label className="flex items-center gap-2 font-medium text-slate-800">
              <input type="checkbox" checked={rules.enabled} onChange={(e) => edit({ rules: { ...rules, enabled: e.target.checked } })} />
              Advanced protection on
            </label>

            <div>
              <p className="font-medium text-slate-800">Countries</p>
              <div className="mt-1 flex flex-wrap gap-1.5">
                {([["off", "Everyone"], ["block", "Block these countries"], ["allow_only", "Only allow these countries"]] as const).map(([k, l]) => (
                  <button key={k} type="button" onClick={() => edit({ rules: { ...rules, countries_mode: k } })}
                    className={`rounded-full px-3 py-1 text-xs font-medium ring-1 ${rules.countries_mode === k ? "bg-slate-900 text-white ring-slate-900" : "bg-white text-slate-600 ring-slate-200"}`}>{l}</button>
                ))}
              </div>
              {rules.countries_mode !== "off" && (
                <input value={d.countries} onChange={(e) => edit({ countries: e.target.value })} placeholder="Two-letter codes, e.g. US, CA, MX"
                  aria-label="Countries" className={`mt-2 ${inputClass}`} />
              )}
              <p className="mt-1 text-xs text-slate-500">
                {rules.countries_mode === "allow_only" ? "Shoppers from anywhere else can't see your store or buy. Good if you only ship or serve locally. " : ""}
                {!data.countries_work && "Country rules start working once KIKI is live (they need its global network to tell where visitors are)."}
              </p>
            </div>

            <div>
              <p className="font-medium text-slate-800">Blocked IP addresses</p>
              <textarea value={d.ips} onChange={(e) => edit({ ips: e.target.value })} rows={3} aria-label="Blocked IPs"
                placeholder={"One per line, e.g.\n203.0.113.7\n198.51.100.0/24 (a range)"} className={`mt-1 font-mono ${inputClass}`} />
              <p className="mt-1 text-xs text-slate-500">Your IP is {data.your_ip}. Tip: use “Block” next to an address below.</p>
            </div>

            <label className="flex items-start gap-2">
              <input type="checkbox" className="mt-1" checked={rules.strict_checkout} onChange={(e) => edit({ rules: { ...rules, strict_checkout: e.target.checked } })} />
              <span><span className="font-medium text-slate-800">Strict checkout limits</span>
                <span className="block text-xs text-slate-500">Each visitor can try checkout, bookings and forms at most 10 times in 10 minutes. Stops people testing stolen cards on your store.</span></span>
            </label>

            <div className="flex items-center gap-3">
              <Button type="button" onClick={() => save()} disabled={!data.available || busy}>{busy ? "Saving…" : "Save rules"}</Button>
              {saved && <span className="text-xs text-emerald-700">Saved. They apply right away.</span>}
            </div>
            <ErrorNote>{saveError}</ErrorNote>
          </div>
        </Card>
      </fieldset>

      <Card title={`Stopped at your store · ${data.stopped_7d} in the last 7 days`}>
        {data.events.length === 0 ? <p className="text-sm text-slate-500">Nothing stopped yet.</p> : (
          <ul className="divide-y divide-slate-100 text-sm">
            {data.events.map((e, i) => (
              <li key={`${e.ip}${e.rule}${i}`} className="flex flex-wrap items-center gap-3 py-2">
                <code className="w-36 text-slate-900">{e.ip}</code>
                <span className="rounded bg-amber-50 px-1.5 py-0.5 text-xs font-semibold text-amber-800">{e.label}</span>
                <span className="flex-1 text-xs text-slate-500">×{e.count} · {when(e.last_at)}</span>
                {data.available && e.rule !== "store_ip" && !d.ips.split(/\s+/).includes(e.ip) && (
                  <button onClick={() => edit({ ips: `${d.ips}${d.ips.trim() ? "\n" : ""}${e.ip}` })} className="text-xs font-medium text-indigo-600 hover:underline">Block</button>
                )}
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  );
}
