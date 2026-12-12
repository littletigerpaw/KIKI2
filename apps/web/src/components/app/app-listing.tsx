"use client";

import { useState, type FormEvent } from "react";
import { Button, Card, ErrorNote, Loading, inputClass } from "@/components/ui";
import { api } from "@/lib/api";
import { useApi } from "@/lib/use-api";

type Status = "draft" | "requested" | "building" | "in_review" | "needs_info" | "live";
interface Details { title: string; short_description: string; description: string; category: string; support_email: string | null; privacy_url: string | null }
export interface Listing {
  details: Details; android_account: "kiki" | "own"; android_package: string | null; android_status: Status; android_url: string | null;
  ios_status: Status; ios_team_id: string | null; ios_invited: boolean; ios_url: string | null; requested_at: string | null;
  apps_email: string; developer_name: string; categories: string[];
}

export const STATUS: Record<Status, [string, string]> = {
  draft: ["Not requested yet", "bg-slate-100 text-slate-600"],
  requested: ["Requested", "bg-amber-50 text-amber-800"],
  building: ["Being built", "bg-indigo-50 text-indigo-700"],
  in_review: ["In store review", "bg-violet-50 text-violet-700"],
  needs_info: ["Needs something from you", "bg-rose-50 text-rose-700"],
  live: ["Live ✓", "bg-emerald-50 text-emerald-700"],
};
const STEPS: Status[] = ["requested", "building", "in_review", "live"];

function Tracker({ status, url, store }: { status: Status; url: string | null; store: string }) {
  const at = STEPS.indexOf(status);
  return (
    <div>
      <div className="flex items-center gap-1.5">
        {STEPS.map((s, i) => <span key={s} className={`h-1.5 flex-1 rounded-full ${at >= i ? "bg-emerald-500" : "bg-slate-200"}`} />)}
      </div>
      <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
        <span className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${STATUS[status][1]}`}>{STATUS[status][0]}</span>
        {status === "live" && url && <a href={url} target="_blank" rel="noreferrer" className="text-sm font-semibold text-indigo-600">See it on {store} ↗</a>}
      </div>
    </div>
  );
}

/** Get listed in Google Play and the App Store: the listing, which accounts, and where each store is up to. */
export function AppListing({ businessId, manager }: { businessId: string; manager: boolean }) {
  const { data, setData } = useApi<Listing>(`/businesses/${businessId}/app-listing`);
  const [form, setForm] = useState<{ details: Details; android_account: "kiki" | "own"; ios_team_id: string; ios_invited: boolean }>();
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  if (!data) return <Card title="Google Play and the App Store"><Loading /></Card>;
  const f = form ?? { details: data.details, android_account: data.android_account, ios_team_id: data.ios_team_id ?? "", ios_invited: data.ios_invited };
  const set = (patch: Partial<typeof f>) => setForm({ ...f, ...patch });
  const setD = (patch: Partial<Details>) => set({ details: { ...f.details, ...patch } });
  const started = data.requested_at !== null;

  const body = () => JSON.stringify({
    details: { ...f.details, support_email: f.details.support_email || null, privacy_url: f.details.privacy_url || null },
    android_account: f.android_account, ios_team_id: f.ios_team_id.trim().toUpperCase() || null, ios_invited: f.ios_invited,
  });
  async function save(e?: FormEvent) {
    e?.preventDefault();
    setBusy("Saving…");
    setError(undefined);
    try {
      setData(await api<Listing>(`/businesses/${businessId}/app-listing`, { method: "PUT", body: body() }));
      setForm(undefined);
      return true;
    } catch (err) {
      setError((err as Error).message);
      return false;
    } finally {
      setBusy(null);
    }
  }
  async function request() {
    if (!(await save())) return;
    setBusy("Sending…");
    try {
      setData(await api<Listing>(`/businesses/${businessId}/app-listing/request`, { method: "POST" }));
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(null);
    }
  }

  const field = "block text-sm font-medium text-slate-700";
  const count = (s: string, max: number) => <span className={`float-right text-xs font-normal ${s.length > max * 0.9 ? "text-amber-600" : "text-slate-400"}`}>{s.length}/{max}</span>;
  return (
    <Card title="Google Play and the App Store" description="Your own app listing in both stores. You fill in the details here; KIKI builds the apps, submits them and keeps you posted.">
      {started && (
        <div className="mb-6 grid gap-4 sm:grid-cols-2">
          <div className="rounded-xl p-4 ring-1 ring-slate-200"><p className="mb-2 font-semibold text-slate-900">🤖 Google Play</p><Tracker status={data.android_status} url={data.android_url} store="Google Play" /></div>
          <div className="rounded-xl p-4 ring-1 ring-slate-200"><p className="mb-2 font-semibold text-slate-900">🍏 App Store</p><Tracker status={data.ios_status} url={data.ios_url} store="the App Store" /></div>
        </div>
      )}
      <form onSubmit={save} className="space-y-6">
        <fieldset disabled={!manager} className="space-y-4">
          <legend className="mb-2 text-sm font-semibold text-slate-900">1. Your listing</legend>
          <div className="grid gap-4 sm:grid-cols-2">
            <label className={field}>App name in the stores {count(f.details.title, 30)}
              <input required maxLength={30} value={f.details.title} onChange={(e) => setD({ title: e.target.value })} className={`mt-1 ${inputClass}`} />
            </label>
            <label className={field}>Category
              <select value={f.details.category} onChange={(e) => setD({ category: e.target.value })} className={`mt-1 ${inputClass}`}>
                {data.categories.map((c) => <option key={c}>{c}</option>)}
              </select>
            </label>
          </div>
          <label className={field}>Short description {count(f.details.short_description, 80)}
            <input maxLength={80} value={f.details.short_description} placeholder="Book hair, nails and makeup in seconds." onChange={(e) => setD({ short_description: e.target.value })} className={`mt-1 ${inputClass}`} />
          </label>
          <label className={field}>Full description {count(f.details.description, 4000)}
            <textarea rows={5} maxLength={4000} value={f.details.description} onChange={(e) => setD({ description: e.target.value })}
              placeholder="What customers can do in your app: book, buy, see prices, get reminders…" className={`mt-1 ${inputClass}`} />
          </label>
          <div className="grid gap-4 sm:grid-cols-2">
            <label className={field}>Support email
              <input type="email" value={f.details.support_email ?? ""} onChange={(e) => setD({ support_email: e.target.value })} className={`mt-1 ${inputClass}`} />
            </label>
            <label className={field}>Privacy policy link
              <input type="url" value={f.details.privacy_url ?? ""} placeholder="https://…" onChange={(e) => setD({ privacy_url: e.target.value })} className={`mt-1 ${inputClass}`} />
            </label>
          </div>
          <p className="text-xs text-slate-500">The app uses your app icon (above) and opens your site. Screenshots are taken by KIKI.</p>
        </fieldset>

        <fieldset disabled={!manager} className="space-y-3">
          <legend className="mb-2 text-sm font-semibold text-slate-900">2. 🤖 Google Play</legend>
          <label className="flex items-start gap-3 rounded-xl p-3 ring-1 ring-slate-200 has-[:checked]:ring-2 has-[:checked]:ring-indigo-500">
            <input type="radio" name="android" checked={f.android_account === "kiki"} onChange={() => set({ android_account: "kiki" })} className="mt-1" />
            <span><span className="font-medium text-slate-900">Publish it for me (recommended)</span>
              <span className="block text-sm text-slate-500">Under KIKI&apos;s Google Play account. Nothing to set up or pay. The store shows “{data.developer_name}” as the developer.</span></span>
          </label>
          <label className="flex items-start gap-3 rounded-xl p-3 ring-1 ring-slate-200 has-[:checked]:ring-2 has-[:checked]:ring-indigo-500">
            <input type="radio" name="android" checked={f.android_account === "own"} onChange={() => set({ android_account: "own" })} className="mt-1" />
            <span><span className="font-medium text-slate-900">Use my own Google Play account</span>
              <span className="block text-sm text-slate-500">Your business name shows as the developer. Open an account at play.google.com/console ($25 once), then add <b>{data.apps_email}</b> as a user with permission to manage apps.</span></span>
          </label>
        </fieldset>

        <fieldset disabled={!manager} className="space-y-3">
          <legend className="mb-2 text-sm font-semibold text-slate-900">3. 🍏 App Store</legend>
          <p className="text-sm text-slate-600">Apple only accepts your app from your own Apple account, so it takes three steps. Then KIKI does the rest.</p>
          <ol className="list-decimal space-y-2 pl-5 text-sm text-slate-700">
            <li>Join the Apple Developer Program as an organization at developer.apple.com/programs ($99 a year; Apple asks for your business&apos;s D-U-N-S number, which is free).</li>
            <li>
              In App Store Connect → Users and Access, invite <b>{data.apps_email}</b> with the <b>App Manager</b> role.{" "}
              <button type="button" onClick={() => navigator.clipboard.writeText(data.apps_email).then(() => { setCopied(true); setTimeout(() => setCopied(false), 1500); })}
                className="text-xs font-semibold text-indigo-600">{copied ? "Copied ✓" : "Copy email"}</button>
            </li>
            <li>Enter your Team ID (Membership details, 10 letters and numbers):</li>
          </ol>
          <div className="flex flex-wrap items-center gap-4 pl-5">
            <input value={f.ios_team_id} maxLength={10} placeholder="ABCDE12345" onChange={(e) => set({ ios_team_id: e.target.value.toUpperCase() })} className={`w-40 font-mono ${inputClass}`} />
            <label className="flex items-center gap-2 text-sm text-slate-700"><input type="checkbox" checked={f.ios_invited} onChange={(e) => set({ ios_invited: e.target.checked })} /> I&apos;ve invited KIKI</label>
          </div>
          <p className="pl-5 text-xs text-slate-500">You can request Google Play now and add Apple later.</p>
        </fieldset>

        <ErrorNote>{error}</ErrorNote>
        {manager ? (
          <div className="flex flex-wrap items-center gap-3">
            <Button type="button" onClick={request} disabled={!!busy}>{busy ?? (started ? "Update my request" : "Request my app listing")}</Button>
            <Button type="submit" variant="secondary" disabled={!!busy}>Save for later</Button>
          </div>
        ) : (
          <p className="text-sm text-slate-500">Owners and managers can request the app listing.</p>
        )}
      </form>
    </Card>
  );
}
