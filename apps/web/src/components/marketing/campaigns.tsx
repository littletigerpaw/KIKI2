"use client";

import { useState, type FormEvent } from "react";
import { Button, Card, ErrorNote, Loading, inputClass } from "@/components/ui";
import { api } from "@/lib/api";
import { money, toCents, toDollars } from "@/lib/money";
import { useApi } from "@/lib/use-api";
import { CopyButton } from "./copy-button";
import type { Campaign, CampaignReport, Platform } from "./types";
import { confirmAction } from "@/lib/dialog";

const PLATFORMS: [Platform, string][] = [
  ["instagram", "Instagram"],
  ["facebook", "Facebook"],
  ["tiktok", "TikTok"],
  ["google", "Google"],
  ["pinterest", "Pinterest"],
  ["snapchat", "Snapchat"],
  ["youtube", "YouTube"],
  ["email", "Email / newsletter"],
  ["other", "Other"],
];

const percent = (rate: number | null) => (rate === null ? "—" : `${(rate * 100).toFixed(1)}%`);
const roas = (value: number | null) => (value === null ? "—" : `${value.toFixed(2)}×`);

export function Campaigns({ businessId }: { businessId: string }) {
  const path = `/businesses/${businessId}/marketing/campaigns`;
  const { data: report, error, reload } = useApi<CampaignReport>(path);
  const [editing, setEditing] = useState<Campaign | "new" | null>(null);

  async function remove(c: Campaign) {
    if (!(await confirmAction(`Delete "${c.name}"? Its link keeps counting under "Other sources".`))) return;
    await api(`${path}/${c.id}`, { method: "DELETE" });
    reload();
  }

  return (
    <Card
      title="Campaigns"
      description="Make a tracked link for each ad, post or email. Use it in the ad (or your bio) and see the visits, orders and sales it brings."
      action={!editing && <Button onClick={() => setEditing("new")}>New campaign</Button>}
    >
      {editing && (
        <CampaignForm
          key={editing === "new" ? "new" : editing.id}
          path={path}
          campaign={editing === "new" ? undefined : editing}
          onDone={() => {
            setEditing(null);
            reload();
          }}
        />
      )}
      {error ? (
        <ErrorNote>{error}</ErrorNote>
      ) : !report ? (
        <Loading />
      ) : (
        <>
          {report.campaigns.length === 0 && !editing ? (
            <div className="rounded-lg bg-slate-50 px-6 py-10 text-center">
              <p className="text-3xl">📣</p>
              <p className="mt-3 font-semibold text-slate-900">No campaigns yet</p>
              <p className="mt-1 text-sm text-slate-500">Create one for your next Instagram ad or post to see what it earns.</p>
            </div>
          ) : (
            <ul className="space-y-3">
              {report.campaigns.map((c) => (
                <li key={c.id} className="rounded-lg p-4 ring-1 ring-slate-200">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <p className="font-semibold text-slate-900">{c.name}</p>
                      <p className="text-sm text-slate-500">
                        {c.platform_name}
                        {c.starts_on && ` · ${c.starts_on}${c.ends_on ? ` to ${c.ends_on}` : ""}`}
                        {c.spend_cents !== null && ` · spent ${money(c.spend_cents)}`}
                      </p>
                    </div>
                    <div className="flex gap-3 text-sm font-medium">
                      <button onClick={() => setEditing(c)} className="text-indigo-600 hover:text-indigo-500">
                        Edit
                      </button>
                      <button onClick={() => remove(c)} className="text-slate-400 hover:text-red-600">
                        Delete
                      </button>
                    </div>
                  </div>
                  <dl className="mt-3 grid grid-cols-3 gap-3 text-sm sm:grid-cols-5">
                    {[
                      ["Visits", c.visits.toLocaleString()],
                      ["Orders", c.orders.toLocaleString()],
                      ["Sales", money(c.revenue_cents)],
                      ["Conversion", percent(c.conversion_rate)],
                      ["Return on spend", roas(c.roas)],
                    ].map(([label, value]) => (
                      <div key={label}>
                        <dt className="text-xs text-slate-500">{label}</dt>
                        <dd className="font-semibold text-slate-900 tabular-nums">{value}</dd>
                      </div>
                    ))}
                  </dl>
                  <div className="mt-3 flex items-center gap-2">
                    <code className="min-w-0 flex-1 truncate rounded-lg bg-slate-50 px-3 py-1.5 text-xs text-slate-700 ring-1 ring-slate-200">{c.link}</code>
                    <CopyButton text={c.link} label="Copy link" />
                  </div>
                </li>
              ))}
            </ul>
          )}

          {report.other_sources.length > 0 && (
            <div className="mt-6">
              <h3 className="text-sm font-semibold text-slate-900">Other sources</h3>
              <p className="text-xs text-slate-500">Tracked visits and orders from links not made here (for example Instagram Shopping or old campaigns).</p>
              <table className="mt-2 w-full text-sm">
                <thead className="text-left text-xs text-slate-500">
                  <tr>
                    <th className="py-1.5 font-medium">Source</th>
                    <th className="py-1.5 text-right font-medium">Visits</th>
                    <th className="py-1.5 text-right font-medium">Orders</th>
                    <th className="py-1.5 text-right font-medium">Sales</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {report.other_sources.map((s) => (
                    <tr key={`${s.source}:${s.campaign}`}>
                      <td className="py-1.5">
                        {s.source}
                        {s.campaign && <span className="text-slate-500"> / {s.campaign}</span>}
                      </td>
                      <td className="py-1.5 text-right tabular-nums">{s.visits}</td>
                      <td className="py-1.5 text-right tabular-nums">{s.orders}</td>
                      <td className="py-1.5 text-right tabular-nums">{money(s.revenue_cents)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </>
      )}
    </Card>
  );
}

function CampaignForm({ path, campaign, onDone }: { path: string; campaign?: Campaign; onDone: () => void }) {
  const [name, setName] = useState(campaign?.name ?? "");
  const [platform, setPlatform] = useState<Platform>(campaign?.platform ?? "instagram");
  const [landing, setLanding] = useState(campaign?.landing_path ?? "/");
  const [spend, setSpend] = useState(campaign?.spend_cents == null ? "" : toDollars(campaign.spend_cents));
  const [startsOn, setStartsOn] = useState(campaign?.starts_on ?? "");
  const [endsOn, setEndsOn] = useState(campaign?.ends_on ?? "");
  const [notes, setNotes] = useState(campaign?.notes ?? "");
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);

  async function save(e: FormEvent) {
    e.preventDefault();
    const spendCents = spend.trim() ? toCents(spend) : null;
    if (spend.trim() && spendCents === null) return setError("Enter the amount spent like 50 or 49.99");
    setBusy(true);
    setError(undefined);
    const body = {
      name,
      platform,
      landing_path: landing.trim() || "/",
      spend_cents: spendCents,
      starts_on: startsOn || null,
      ends_on: endsOn || null,
      notes: notes.trim() || null,
    };
    try {
      await api(campaign ? `${path}/${campaign.id}` : path, { method: campaign ? "PUT" : "POST", body: JSON.stringify(body) });
      onDone();
    } catch (err) {
      setError((err as Error).message);
      setBusy(false);
    }
  }

  const label = "block text-sm font-medium text-slate-700";
  return (
    <form onSubmit={save} className="mb-5 space-y-4 rounded-lg bg-slate-50 p-4 ring-1 ring-slate-200">
      <p className="font-semibold text-slate-900">{campaign ? "Edit campaign" : "New campaign"}</p>
      <div className="grid gap-4 sm:grid-cols-2">
        <label className={label}>
          Name
          <input required maxLength={120} value={name} onChange={(e) => setName(e.target.value)} placeholder="Summer sale – Instagram story" className={`mt-1 ${inputClass}`} />
        </label>
        <label className={label}>
          Where it runs
          <select value={platform} onChange={(e) => setPlatform(e.target.value as Platform)} className={`mt-1 ${inputClass}`}>
            {PLATFORMS.map(([value, text]) => (
              <option key={value} value={value}>
                {text}
              </option>
            ))}
          </select>
        </label>
        <label className={label}>
          Page it opens
          <select
            value={["/", "/products"].includes(landing) ? landing : "custom"}
            onChange={(e) => setLanding(e.target.value === "custom" ? "/products/" : e.target.value)}
            className={`mt-1 ${inputClass}`}
          >
            <option value="/">Homepage</option>
            <option value="/products">Shop (all products)</option>
            <option value="custom">A specific page…</option>
          </select>
          {!["/", "/products"].includes(landing) && (
            <input
              required
              pattern="/[A-Za-z0-9/_?=&.\-]*"
              title="A page on your store, starting with /"
              value={landing}
              onChange={(e) => setLanding(e.target.value)}
              placeholder="/products/…"
              className={`mt-2 font-mono ${inputClass}`}
            />
          )}
        </label>
        <label className={label}>
          Amount spent (optional)
          <div className="relative mt-1">
            <span className="pointer-events-none absolute inset-y-0 left-3 flex items-center text-sm text-slate-400">$</span>
            <input inputMode="decimal" value={spend} onChange={(e) => setSpend(e.target.value)} placeholder="0.00" className={`pl-7 ${inputClass}`} />
          </div>
          <span className="mt-1 block text-xs font-normal text-slate-500">Used to work out your return on ad spend.</span>
        </label>
        <label className={label}>
          Starts (optional)
          <input type="date" value={startsOn} onChange={(e) => setStartsOn(e.target.value)} className={`mt-1 ${inputClass}`} />
        </label>
        <label className={label}>
          Ends (optional)
          <input type="date" value={endsOn} onChange={(e) => setEndsOn(e.target.value)} className={`mt-1 ${inputClass}`} />
        </label>
      </div>
      <label className={label}>
        Notes
        <input maxLength={1000} value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Audience, creative, anything to remember" className={`mt-1 ${inputClass}`} />
      </label>
      {campaign && <p className="text-xs text-slate-500">The tracked link stays the same, so links you already posted keep counting.</p>}
      <ErrorNote>{error}</ErrorNote>
      <div className="flex gap-3">
        <Button type="submit" disabled={busy}>
          {busy ? "Saving…" : campaign ? "Save campaign" : "Create campaign"}
        </Button>
        <Button type="button" variant="secondary" onClick={onDone}>
          Cancel
        </Button>
      </div>
    </form>
  );
}
