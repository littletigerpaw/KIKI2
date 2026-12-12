"use client";

import { useState } from "react";
import { STATUS, type Listing } from "@/components/app/app-listing";
import { Button, ErrorNote, Loading, inputClass } from "@/components/ui";
import { api } from "@/lib/api";
import { useApi } from "@/lib/use-api";

interface AdminListing extends Listing {
  id: string; business_id: string; business_name: string; android_sha256: string | null; internal_notes: string | null;
  updated_at: string; site: string; icon: string | null;
  build: { status: string; version: string; error: string | null; log: string | null; at: string } | null;
}
type Status = Listing["android_status"];
const ORDER: Status[] = ["draft", "requested", "building", "in_review", "needs_info", "live"];

/** Businesses' Google Play and App Store apps: what's requested, the details to submit, and each store's status. */
export function AppsTab() {
  const { data, error, reload } = useApi<AdminListing[]>("/admin/app-listings");
  const [open, setOpen] = useState<string>();
  if (error) return <ErrorNote>{error}</ErrorNote>;
  if (!data) return <Loading />;
  return (
    <div className="space-y-4">
      <div>
        <h2 className="text-lg font-semibold text-slate-900">App listings</h2>
        <p className="text-sm text-slate-500">
          Businesses publish their own apps under their own Google Play and Apple accounts. This is an overview for support:
          where each one is up to and its details. You can correct a field if a business asks for help.
        </p>
      </div>
      {data.length === 0 ? (
        <p className="rounded-xl border-2 border-dashed border-slate-200 px-6 py-12 text-center text-sm text-slate-500">No businesses have asked for an app listing yet.</p>
      ) : (
        <div className="space-y-3">
          {data.map((l) => (
            <div key={l.id} className="rounded-xl bg-white shadow-sm ring-1 ring-slate-200">
              <button onClick={() => setOpen(open === l.id ? undefined : l.id)} className="flex w-full items-center gap-4 p-4 text-left">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                {l.icon ? <img src={l.icon} alt="" className="size-12 rounded-[22%] ring-1 ring-slate-200" /> : <span className="size-12 rounded-[22%] bg-slate-100" />}
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-semibold text-slate-900">{l.details.title || l.business_name}</span>
                  <span className="block truncate text-xs text-slate-500">{l.business_name} · {l.site}</span>
                </span>
                <span className="flex shrink-0 flex-col items-end gap-1 text-xs">
                  <span className={`rounded-full px-2 py-0.5 font-medium ${STATUS[l.android_status][1]}`}>🤖 {STATUS[l.android_status][0]}</span>
                  <span className={`rounded-full px-2 py-0.5 font-medium ${STATUS[l.ios_status][1]}`}>🍏 {STATUS[l.ios_status][0]}</span>
                </span>
              </button>
              {open === l.id && <ListingDetail listing={l} onSaved={reload} />}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function ListingDetail({ listing: l, onSaved }: { listing: AdminListing; onSaved: () => void }) {
  const [v, setV] = useState({
    android_status: l.android_status, android_url: l.android_url ?? "", android_package: l.android_package ?? "", android_sha256: l.android_sha256 ?? "",
    ios_status: l.ios_status, ios_url: l.ios_url ?? "", internal_notes: l.internal_notes ?? "",
  });
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);
  const [twa, setTwa] = useState<string>();
  const set = (k: keyof typeof v) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) => setV({ ...v, [k]: e.target.value });

  async function save() {
    setBusy(true);
    setError(undefined);
    try {
      await api(`/admin/app-listings/${l.id}`, { method: "PATCH", body: JSON.stringify({
        ...v, android_url: v.android_url || null, ios_url: v.ios_url || null, android_package: v.android_package || null,
        android_sha256: v.android_sha256 || null, internal_notes: v.internal_notes || null,
      }) });
      onSaved();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  async function showTwa() {
    try {
      setTwa(JSON.stringify(await api(`/admin/app-listings/${l.id}/twa-manifest`), null, 2));
    } catch (e) {
      setError((e as Error).message);
    }
  }
  const field = "block text-xs font-semibold text-slate-600";
  const select = (k: "android_status" | "ios_status") => (
    <select value={v[k]} onChange={set(k)} className={`mt-1 ${inputClass}`}>{ORDER.map((s) => <option key={s} value={s}>{STATUS[s][0]}</option>)}</select>
  );
  return (
    <div className="space-y-5 border-t border-slate-100 p-4 text-sm">
      <div className="grid gap-4 lg:grid-cols-2">
        <div className="space-y-1 text-slate-700">
          <p className="font-semibold text-slate-900">Listing</p>
          <p><b>Name:</b> {l.details.title} · <b>Category:</b> {l.details.category}</p>
          <p><b>Short:</b> {l.details.short_description}</p>
          <p className="whitespace-pre-line"><b>Description:</b> {l.details.description}</p>
          <p><b>Support:</b> {l.details.support_email} · <b>Privacy:</b> {l.details.privacy_url && <a href={l.details.privacy_url} target="_blank" rel="noreferrer" className="text-indigo-600">{l.details.privacy_url}</a>}</p>
          <p><b>Opens:</b> <a href={l.site} target="_blank" rel="noreferrer" className="text-indigo-600">{l.site}</a></p>
        </div>
        <div className="space-y-1 text-slate-700">
          <p className="font-semibold text-slate-900">Accounts</p>
          <p>🤖 Google Play and 🍏 Apple: their own accounts (they publish themselves)</p>
          <p>App ID: <span className="font-mono">{l.android_package}</span></p>
          {l.build && (
            <p>Latest Android build: <b>{l.build.status}</b> (v{l.build.version}, {new Date(l.build.at).toLocaleString()}){l.build.error && <span className="text-rose-700"> · {l.build.error}</span>}</p>
          )}
          {l.build?.log && <details><summary className="cursor-pointer text-xs text-slate-500">Build log</summary><pre className="mt-1 max-h-64 overflow-auto rounded bg-slate-900 p-2 text-[11px] text-slate-100">{l.build.log}</pre></details>}
          {l.icon && <p><a href={l.icon} target="_blank" rel="noreferrer" className="text-indigo-600">Download the icon</a> · <a href={`${l.site}/app-icon/512`} target="_blank" rel="noreferrer" className="text-indigo-600">512px</a></p>}
        </div>
      </div>
      <div className="grid gap-4 lg:grid-cols-2">
        <div className="space-y-3 rounded-lg bg-slate-50 p-3">
          <p className="font-semibold text-slate-900">🤖 Google Play</p>
          <label className={field}>Status{select("android_status")}</label>
          <label className={field}>Package name<input value={v.android_package} onChange={set("android_package")} className={`mt-1 font-mono ${inputClass}`} /></label>
          <label className={field}>Signing certificate SHA-256 (Play Console → App integrity; several separated by commas)
            <textarea rows={2} value={v.android_sha256} onChange={set("android_sha256")} className={`mt-1 font-mono text-xs ${inputClass}`} />
          </label>
          <label className={field}>Play Store link<input value={v.android_url} onChange={set("android_url")} placeholder="https://play.google.com/store/apps/details?id=…" className={`mt-1 ${inputClass}`} /></label>
          <button type="button" onClick={showTwa} className="text-xs font-semibold text-indigo-600">Show Android build settings (if they ask for help)</button>
          {twa && <pre className="max-h-64 overflow-auto rounded bg-slate-900 p-3 text-[11px] text-slate-100">{twa}</pre>}
        </div>
        <div className="space-y-3 rounded-lg bg-slate-50 p-3">
          <p className="font-semibold text-slate-900">🍏 App Store</p>
          <label className={field}>Status{select("ios_status")}</label>
          <label className={field}>App Store link<input value={v.ios_url} onChange={set("ios_url")} placeholder="https://apps.apple.com/app/…" className={`mt-1 ${inputClass}`} /></label>
          <label className={field}>Notes (KIKI only)<textarea rows={4} value={v.internal_notes} onChange={set("internal_notes")} className={`mt-1 ${inputClass}`} /></label>
        </div>
      </div>
      <ErrorNote>{error}</ErrorNote>
      <div className="flex items-center gap-3">
        <Button onClick={save} disabled={busy}>{busy ? "Saving…" : "Save"}</Button>
        <span className="text-xs text-slate-500">Businesses update this themselves; only change it if they ask you to.</span>
      </div>
    </div>
  );
}
