"use client";

import { useState, type FormEvent } from "react";
import { Button, Card, ErrorNote, inputClass, Loading } from "@/components/ui";
import { api, uploadPhoto } from "@/lib/api";
import { useApi } from "@/lib/use-api";

type Network = "instagram" | "facebook" | "tiktok" | "x" | "youtube";
interface Address { line1: string; line2?: string | null; city: string; region?: string | null; postal_code: string; country: string }
export interface Profile {
  description: string; logo_url: string | null; phone: string | null; email: string | null;
  address: Address | null; show_address: boolean; socials: Record<Network, string | null>;
}

const NETWORKS: [Network, string, string][] = [
  ["instagram", "Instagram", "@yourname"], ["facebook", "Facebook", "facebook.com/yourpage"], ["tiktok", "TikTok", "@yourname"],
  ["x", "X", "@yourname"], ["youtube", "YouTube", "@yourchannel"],
];
const EMPTY_ADDRESS: Address = { line1: "", line2: "", city: "", region: "", postal_code: "", country: "US" };

/** Store settings › Store profile: logo, a line about the business, contact details, address, socials. */
export function ProfileCard({ businessId, canEdit }: { businessId: string; canEdit: boolean }) {
  const { data, error } = useApi<Profile>(`/businesses/${businessId}/profile`);
  if (error) return <ErrorNote>{error}</ErrorNote>;
  if (!data) return <Card title="Store profile"><Loading /></Card>;
  return <ProfileForm businessId={businessId} initial={data} canEdit={canEdit} />;
}

function ProfileForm({ businessId, initial, canEdit }: { businessId: string; initial: Profile; canEdit: boolean }) {
  const [p, setP] = useState(initial);
  const [address, setAddress] = useState<Address>(initial.address ?? EMPTY_ADDRESS);
  const [error, setError] = useState<string>();
  const [saved, setSaved] = useState(false);
  const [busy, setBusy] = useState(false);
  const [uploading, setUploading] = useState(false);
  const set = (change: Partial<Profile>) => { setP({ ...p, ...change }); setSaved(false); };
  const setAddr = (change: Partial<Address>) => { setAddress({ ...address, ...change }); setSaved(false); };
  const hasAddress = !!address.line1.trim();

  async function upload(file: File | undefined) {
    if (!file) return;
    setUploading(true);
    setError(undefined);
    try {
      set({ logo_url: await uploadPhoto(businessId, file) });
    } catch (err) {
      setError((err as Error).message);
    }
    setUploading(false);
  }

  async function save(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(undefined);
    try {
      const body = { ...p, address: hasAddress ? { ...address, line2: address.line2 || null, region: address.region || null } : null };
      const out = await api<Profile>(`/businesses/${businessId}/profile`, { method: "PUT", body: JSON.stringify(body) });
      setP(out);
      setSaved(true);
    } catch (err) {
      setError((err as Error).message);
    }
    setBusy(false);
  }

  const label = "block text-sm font-medium text-slate-700";
  return (
    <Card title="Store profile" description="Your logo, a line about your business, and how to reach you. Shown on your store, in Google results and when people share your links.">
      <form onSubmit={save}>
        <fieldset disabled={!canEdit} className="space-y-6">
          <div className="flex items-center gap-4">
            <div className="flex size-20 shrink-0 items-center justify-center overflow-hidden rounded-2xl bg-slate-50 ring-1 ring-slate-200">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              {p.logo_url ? <img src={p.logo_url} alt="Your logo" className="size-full object-contain" /> : <span className="text-xs text-slate-400">Logo</span>}
            </div>
            <div className="space-y-1">
              <label className="inline-flex cursor-pointer items-center rounded-lg px-3 py-1.5 text-sm font-semibold text-slate-700 ring-1 ring-slate-300 hover:bg-slate-50">
                {uploading ? "Uploading…" : p.logo_url ? "Change logo" : "Upload logo"}
                <input type="file" accept="image/png,image/jpeg,image/webp,image/svg+xml" className="sr-only" onChange={(e) => upload(e.target.files?.[0])} />
              </label>
              {p.logo_url && <button type="button" onClick={() => set({ logo_url: null })} className="ml-3 text-sm text-slate-500 hover:text-red-600">Remove</button>}
              <p className="text-xs text-slate-500">A square or wide PNG with a transparent background looks best.</p>
            </div>
          </div>

          <label className={label}>
            About your business
            <textarea rows={2} maxLength={300} value={p.description} onChange={(e) => set({ description: e.target.value })}
              placeholder="e.g. Vintage and new clothing in East Austin, open seven days a week." className={`mt-1 ${inputClass}`} />
            <span className="mt-1 block text-xs font-normal text-slate-500">One or two sentences. Google and link previews show this under your name.</span>
          </label>

          <div className="grid gap-4 sm:grid-cols-2">
            <label className={label}>Phone<input type="tel" maxLength={40} value={p.phone ?? ""} onChange={(e) => set({ phone: e.target.value })} className={`mt-1 ${inputClass}`} /></label>
            <label className={label}>Email for customers<input type="email" maxLength={320} value={p.email ?? ""} onChange={(e) => set({ email: e.target.value })} className={`mt-1 ${inputClass}`} /></label>
          </div>

          <div>
            <p className={label}>Address</p>
            <div className="mt-1 grid gap-3 sm:grid-cols-6">
              <input aria-label="Street address" placeholder="Street address" maxLength={200} value={address.line1} onChange={(e) => setAddr({ line1: e.target.value })} className={`sm:col-span-4 ${inputClass}`} />
              <input aria-label="Apartment, suite" placeholder="Suite (optional)" maxLength={200} value={address.line2 ?? ""} onChange={(e) => setAddr({ line2: e.target.value })} className={`sm:col-span-2 ${inputClass}`} />
              <input aria-label="City" placeholder="City" required={hasAddress} maxLength={100} value={address.city} onChange={(e) => setAddr({ city: e.target.value })} className={`sm:col-span-2 ${inputClass}`} />
              <input aria-label="State" placeholder="State" maxLength={100} value={address.region ?? ""} onChange={(e) => setAddr({ region: e.target.value })} className={`sm:col-span-1 ${inputClass}`} />
              <input aria-label="ZIP code" placeholder="ZIP" required={hasAddress} maxLength={20} value={address.postal_code} onChange={(e) => setAddr({ postal_code: e.target.value })} className={`sm:col-span-1 ${inputClass}`} />
              <input aria-label="Country" placeholder="Country" required={hasAddress} maxLength={60} value={address.country} onChange={(e) => setAddr({ country: e.target.value })} className={`sm:col-span-2 ${inputClass}`} />
            </div>
            <label className="mt-2 flex items-center gap-2 text-sm text-slate-700">
              <input type="checkbox" checked={p.show_address} onChange={(e) => set({ show_address: e.target.checked })} />
              Show my address on my store (untick if you work from home or visit customers)
            </label>
          </div>

          <div>
            <p className={label}>Social links</p>
            <div className="mt-1 grid gap-3 sm:grid-cols-2">
              {NETWORKS.map(([key, name, placeholder]) => (
                <label key={key} className="flex items-center gap-2 text-sm text-slate-600">
                  <span className="w-20 shrink-0">{name}</span>
                  <input maxLength={200} placeholder={placeholder} value={p.socials[key] ?? ""}
                    onChange={(e) => set({ socials: { ...p.socials, [key]: e.target.value } })} className={inputClass} />
                </label>
              ))}
            </div>
          </div>

          <ErrorNote>{error}</ErrorNote>
          {canEdit && (
            <div className="flex items-center gap-3">
              <Button type="submit" disabled={busy || uploading}>{busy ? "Saving…" : "Save profile"}</Button>
              {saved && <span className="text-sm text-green-700">Saved. It&apos;s on your store now.</span>}
            </div>
          )}
        </fieldset>
      </form>
    </Card>
  );
}
