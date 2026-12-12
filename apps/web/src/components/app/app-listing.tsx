"use client";

import { useState, type FormEvent, type ReactNode } from "react";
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
  draft: ["Not started", "bg-slate-100 text-slate-600"],
  requested: ["Not started", "bg-slate-100 text-slate-600"],
  building: ["Making the app", "bg-indigo-50 text-indigo-700"],
  in_review: ["Submitted for review", "bg-violet-50 text-violet-700"],
  needs_info: ["Making the app", "bg-indigo-50 text-indigo-700"],
  live: ["Live ✓", "bg-emerald-50 text-emerald-700"],
};
const STEPS: Status[] = ["draft", "building", "in_review", "live"];

function Copy({ text }: { text: string }) {
  const [done, setDone] = useState(false);
  return (
    <button type="button" onClick={() => navigator.clipboard.writeText(text).then(() => { setDone(true); setTimeout(() => setDone(false), 1500); })}
      className="ml-2 shrink-0 rounded px-2 py-0.5 text-xs font-semibold text-indigo-600 ring-1 ring-indigo-200 hover:bg-indigo-50">{done ? "Copied ✓" : "Copy"}</button>
  );
}

function Step({ n, title, children }: { n: number; title: string; children: ReactNode }) {
  return (
    <li className="flex gap-3">
      <span className="flex size-7 shrink-0 items-center justify-center rounded-full bg-slate-900 text-xs font-bold text-white">{n}</span>
      <div className="min-w-0 flex-1 space-y-2 pb-2 text-sm text-slate-700"><p className="font-semibold text-slate-900">{title}</p>{children}</div>
    </li>
  );
}

function Progress({ value, onChange }: { value: Status; onChange: (s: Status) => void }) {
  const current = STEPS.includes(value) ? value : value === "requested" ? "draft" : "building";
  return (
    <div className="flex flex-wrap gap-1.5">
      {STEPS.map((s) => (
        <button key={s} type="button" onClick={() => onChange(s)}
          className={`rounded-full px-3 py-1 text-xs font-semibold ${current === s ? STATUS[s][1] + " ring-2 ring-offset-1 ring-slate-300" : "bg-white text-slate-500 ring-1 ring-slate-200 hover:bg-slate-50"}`}>
          {STATUS[s][0]}
        </button>
      ))}
    </div>
  );
}

/** Your own app in Google Play and the App Store: you publish it under your own developer accounts (so it's
 * yours); KIKI gives you the listing text, the app ID, the steps, and shows store badges on your site once live. */
export function AppListing({ businessId, manager, site }: { businessId: string; manager: boolean; site: string | null }) {
  const { data, setData } = useApi<Listing>(`/businesses/${businessId}/app-listing`);
  const [form, setForm] = useState<{ details: Details; android_package: string; android_sha256: string; android_status: Status; android_url: string; ios_status: Status; ios_url: string }>();
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState(false);
  if (!data) return <Card title="Google Play and the App Store"><Loading /></Card>;
  const f = form ?? {
    details: data.details, android_package: data.android_package ?? "", android_sha256: "", android_status: data.android_status,
    android_url: data.android_url ?? "", ios_status: data.ios_status, ios_url: data.ios_url ?? "",
  };
  const set = (patch: Partial<typeof f>) => { setForm({ ...f, ...patch }); setSaved(false); };
  const setD = (patch: Partial<Details>) => set({ details: { ...f.details, ...patch } });
  const builder = site ? `https://www.pwabuilder.com/reportcard?site=${encodeURIComponent(site)}` : "https://www.pwabuilder.com";

  async function save(e?: FormEvent) {
    e?.preventDefault();
    setBusy(true);
    setError(undefined);
    try {
      setData(await api<Listing>(`/businesses/${businessId}/app-listing`, { method: "PUT", body: JSON.stringify({
        details: { ...f.details, support_email: f.details.support_email || null, privacy_url: f.details.privacy_url || null },
        android_package: f.android_package.trim() || null, android_sha256: f.android_sha256.trim() || null,
        android_status: STEPS.includes(f.android_status) ? f.android_status : "draft", android_url: f.android_url.trim() || null,
        ios_status: STEPS.includes(f.ios_status) ? f.ios_status : "draft", ios_url: f.ios_url.trim() || null,
      }) }));
      setForm(undefined);
      setSaved(true);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  const field = "block text-sm font-medium text-slate-700";
  const count = (s: string, max: number) => <span className={`float-right text-xs font-normal ${s.length > max * 0.9 ? "text-amber-600" : "text-slate-400"}`}>{s.length}/{max}</span>;
  const copyRow = (label: string, text: string) => text && (
    <p className="flex items-center justify-between gap-2 rounded-lg bg-slate-50 px-3 py-2"><span className="min-w-0 truncate"><b>{label}:</b> {text}</span><Copy text={text} /></p>
  );
  return (
    <Card title="Google Play and the App Store"
      description="Put your app in the stores under your own developer accounts, so it's 100% yours. Follow the steps; once you're live, store badges appear on your “Get our app” page.">
      <form onSubmit={save} className="space-y-8">
        <fieldset disabled={!manager} className="space-y-4">
          <legend className="mb-2 font-semibold text-slate-900">Your store listing <span className="font-normal text-slate-500">(write it once, copy it into both stores)</span></legend>
          <div className="grid gap-4 sm:grid-cols-2">
            <label className={field}>App name {count(f.details.title, 30)}
              <input maxLength={30} value={f.details.title} onChange={(e) => setD({ title: e.target.value })} className={`mt-1 ${inputClass}`} />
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
            <textarea rows={4} maxLength={4000} value={f.details.description} onChange={(e) => setD({ description: e.target.value })}
              placeholder="What customers can do in your app: book, buy, see prices, get reminders…" className={`mt-1 ${inputClass}`} />
          </label>
          <div className="grid gap-4 sm:grid-cols-2">
            <label className={field}>Support email<input type="email" value={f.details.support_email ?? ""} onChange={(e) => setD({ support_email: e.target.value })} className={`mt-1 ${inputClass}`} /></label>
            <label className={field}>Privacy policy link<input type="url" value={f.details.privacy_url ?? ""} placeholder="https://…" onChange={(e) => setD({ privacy_url: e.target.value })} className={`mt-1 ${inputClass}`} /></label>
          </div>
          <div className="space-y-1.5 text-sm">
            {copyRow("Name", f.details.title)}{copyRow("Short description", f.details.short_description)}{copyRow("Full description", f.details.description)}
          </div>
        </fieldset>

        <fieldset disabled={!manager} className="space-y-4 rounded-2xl p-5 ring-1 ring-slate-200">
          <legend className="px-1 font-semibold text-slate-900">🤖 Google Play</legend>
          <ol className="space-y-3">
            <Step n={1} title="Open your Google Play developer account">
              <p>At <a href="https://play.google.com/console" target="_blank" rel="noreferrer" className="font-medium text-indigo-600">play.google.com/console ↗</a> ($25 once). Choose an <b>organization</b> account if you can (it needs your business&apos;s free D-U-N-S number) so you can publish without the long tester period.</p>
            </Step>
            <Step n={2} title="Make your Android app (free, a few minutes)">
              <p>Open <a href={builder} target="_blank" rel="noreferrer" className="font-medium text-indigo-600">PWABuilder with your site ↗</a> → <b>Package for stores</b> → <b>Android</b>. Use this app ID, then download the package:</p>
              <label className="flex items-center gap-2">
                <input value={f.android_package} onChange={(e) => set({ android_package: e.target.value })} className={`w-72 font-mono ${inputClass}`} aria-label="App ID" />
                <Copy text={f.android_package} />
              </label>
              <p className="text-xs text-slate-500">Keep the signing key file PWABuilder gives you somewhere safe: you need it for every update.</p>
            </Step>
            <Step n={3} title="Upload it and fill in the listing">
              <p>In Play Console: <b>Create app</b>, upload the <b>.aab</b> file, and paste your listing text from above. Use your app icon from this page (512 px).</p>
            </Step>
            <Step n={4} title="Let your app open your site full screen">
              <p>Paste the <b>SHA-256 fingerprint</b> from PWABuilder&apos;s <i>assetlinks.json</i> (or Play Console → <b>App integrity</b>). KIKI puts it on your site for you.</p>
              <textarea rows={2} value={f.android_sha256} placeholder={data.android_status === "draft" ? "AB:CD:EF:…" : "Leave empty to keep the one you saved"}
                onChange={(e) => set({ android_sha256: e.target.value })} className={`font-mono text-xs ${inputClass}`} aria-label="SHA-256 fingerprint" />
            </Step>
            <Step n={5} title="Where are you up to?">
              <Progress value={f.android_status} onChange={(android_status) => set({ android_status })} />
              {f.android_status === "live" && (
                <input value={f.android_url} placeholder="Your app's link: https://play.google.com/store/apps/details?id=…" onChange={(e) => set({ android_url: e.target.value })} className={inputClass} aria-label="Google Play link" />
              )}
            </Step>
          </ol>
        </fieldset>

        <fieldset disabled={!manager} className="space-y-4 rounded-2xl p-5 ring-1 ring-slate-200">
          <legend className="px-1 font-semibold text-slate-900">🍏 App Store (iPhone and iPad)</legend>
          <ol className="space-y-3">
            <Step n={1} title="Join the Apple Developer Program">
              <p>At <a href="https://developer.apple.com/programs/" target="_blank" rel="noreferrer" className="font-medium text-indigo-600">developer.apple.com/programs ↗</a> ($99 a year), as an <b>organization</b> (with your D-U-N-S number).</p>
            </Step>
            <Step n={2} title="Make your iPhone app">
              <p>In <a href={builder} target="_blank" rel="noreferrer" className="font-medium text-indigo-600">PWABuilder ↗</a> → <b>Package for stores</b> → <b>iOS</b>. You&apos;ll need a Mac with Xcode (free) to open it, pick your team, and choose <b>Product → Archive → Distribute</b>.</p>
            </Step>
            <Step n={3} title="Submit it in App Store Connect">
              <p>Create the app, paste your listing text, add screenshots from your phone, and submit for review. Apple likes to see what makes your app useful: booking, your account, offers.</p>
            </Step>
            <Step n={4} title="Where are you up to?">
              <Progress value={f.ios_status} onChange={(ios_status) => set({ ios_status })} />
              {f.ios_status === "live" && (
                <input value={f.ios_url} placeholder="Your app's link: https://apps.apple.com/…" onChange={(e) => set({ ios_url: e.target.value })} className={inputClass} aria-label="App Store link" />
              )}
            </Step>
          </ol>
        </fieldset>

        <ErrorNote>{error}</ErrorNote>
        {manager ? (
          <div className="flex items-center gap-3">
            <Button type="submit" disabled={busy}>{busy ? "Saving…" : "Save"}</Button>
            {saved && <span className="text-sm text-emerald-700">✓ Saved</span>}
          </div>
        ) : (
          <p className="text-sm text-slate-500">Owners and managers can update this.</p>
        )}
        <p className="text-xs text-slate-500">You&apos;re the publisher of your apps, under your own accounts. Store rules change from time to time; Google&apos;s and Apple&apos;s help pages have the latest.</p>
      </form>
    </Card>
  );
}
