"use client";

import { useRef, useState } from "react";
import { Button, Card, ErrorNote, inputClass } from "@/components/ui";
import { api, uploadPhoto } from "@/lib/api";
import { useApi } from "@/lib/use-api";

interface Area { zips: string[]; note: string }
export interface JobPhoto { url: string; caption: string; at: string }

/** Settings: the ZIP codes a home-services business goes to. */
export function ServiceAreaCard({ businessId }: { businessId: string }) {
  const { data, setData } = useApi<Area>(`/businesses/${businessId}/service-area`);
  const [zips, setZips] = useState<string>();
  const [note, setNote] = useState<string>();
  const [error, setError] = useState<string>();
  const [saved, setSaved] = useState(false);
  if (!data) return null;
  async function save() {
    setError(undefined);
    setSaved(false);
    try {
      setData(await api<Area>(`/businesses/${businessId}/service-area`, { method: "PUT", body: JSON.stringify({
        zips: (zips ?? data!.zips.join(", ")).split(/[\s,]+/).filter(Boolean), note: (note ?? data!.note).trim() }) }));
      setZips(undefined);
      setNote(undefined);
      setSaved(true);
    } catch (e) {
      setError((e as Error).message);
    }
  }
  return (
    <Card title="Service area" description="For services you do at the customer's address: the ZIP codes you go to. Leave empty to go anywhere.">
      <div className="space-y-2 text-sm">
        <textarea rows={2} value={zips ?? data.zips.join(", ")} onChange={(e) => setZips(e.target.value)} placeholder="78701, 78702, 78703" aria-label="ZIP codes" className={inputClass} />
        <input value={note ?? data.note} onChange={(e) => setNote(e.target.value)} placeholder="How you'd describe it, e.g. central Austin" aria-label="Area description" maxLength={300} className={inputClass} />
        <div className="flex items-center gap-3">
          <Button variant="secondary" onClick={save}>Save</Button>
          {saved && <span className="text-xs text-emerald-700">Saved{data.zips.length ? ` · ${data.zips.length} ZIP codes` : " · anywhere"}.</span>}
        </div>
        <ErrorNote>{error}</ErrorNote>
      </div>
    </Card>
  );
}

/** On a booking: where the visit is (with a map link) and the team's photos of the work. */
export function VisitDetails({ businessId, bookingId, address, zip, photos: start }: { businessId: string; bookingId: string; address?: string | null; zip?: string | null; photos?: JobPhoto[] }) {
  const [photos, setPhotos] = useState<JobPhoto[]>(start ?? []);
  const [caption, setCaption] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const file = useRef<HTMLInputElement>(null);

  async function add(f: File | undefined) {
    if (!f) return;
    setBusy(true);
    setError(undefined);
    try {
      const url = await uploadPhoto(businessId, f);
      setPhotos(await api<JobPhoto[]>(`/businesses/${businessId}/bookings/${bookingId}/photos`, { method: "POST", body: JSON.stringify({ url, caption: caption.trim() }) }));
      setCaption("");
    } catch (e) {
      setError((e as Error).message);
    }
    setBusy(false);
    if (file.current) file.current.value = "";
  }
  async function remove(i: number) {
    setPhotos(await api<JobPhoto[]>(`/businesses/${businessId}/bookings/${bookingId}/photos/${i}`, { method: "DELETE" }));
  }

  const full = [address, zip].filter(Boolean).join(" ");
  return (
    <div className="mt-1 space-y-1 text-xs">
      {address && (
        <p className="text-slate-700">📍 {full} <a href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(full)}`} target="_blank" rel="noreferrer" className="font-medium text-indigo-600">Map ↗</a></p>
      )}
      {photos.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {photos.map((p, i) => (
            <figure key={p.url + i} className="relative">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <a href={p.url} target="_blank" rel="noreferrer"><img src={p.url} alt={p.caption || "Job photo"} className="size-16 rounded-md object-cover ring-1 ring-slate-200" /></a>
              {p.caption && <figcaption className="max-w-16 truncate text-[10px] text-slate-500">{p.caption}</figcaption>}
              <button onClick={() => remove(i)} className="absolute -top-1 -right-1 rounded-full bg-white px-1 text-slate-400 ring-1 ring-slate-200 hover:text-rose-600" aria-label="Remove photo">×</button>
            </figure>
          ))}
        </div>
      )}
      <div className="flex items-center gap-2">
        <input value={caption} onChange={(e) => setCaption(e.target.value)} placeholder="Caption (Before, After…)" aria-label="Photo caption" maxLength={120} className="w-40 rounded-md border-0 px-2 py-1 ring-1 ring-slate-300" />
        <button disabled={busy} onClick={() => file.current?.click()} className="font-medium text-indigo-600 disabled:opacity-50">{busy ? "Uploading…" : "📷 Add photo"}</button>
        <input ref={file} type="file" accept="image/*" capture="environment" className="hidden" onChange={(e) => add(e.target.files?.[0])} />
      </div>
      <ErrorNote>{error}</ErrorNote>
    </div>
  );
}
