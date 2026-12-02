"use client";

import { useState, type FormEvent } from "react";
import { Button, Card, ErrorNote, inputClass } from "@/components/ui";
import { api } from "@/lib/api";
import type { Tracking } from "./types";

const FIELDS: { key: keyof Tracking; label: string; placeholder: string; where: string }[] = [
  { key: "meta_pixel_id", label: "Meta Pixel ID (Instagram & Facebook)", placeholder: "123456789012345", where: "Meta Events Manager → Data sources → your pixel → Settings" },
  { key: "google_tag_id", label: "Google tag ID", placeholder: "G-ABC123XYZ or AW-123456789", where: "Google Analytics or Google Ads → Admin → Data streams / Tag setup" },
  { key: "tiktok_pixel_id", label: "TikTok Pixel ID", placeholder: "C4ABCDEFGHIJ12345", where: "TikTok Ads Manager → Assets → Events → Web events" },
];

export function TrackingIds({ businessId, tracking, onSaved }: { businessId: string; tracking: Tracking; onSaved: (t: Tracking) => void }) {
  const [values, setValues] = useState<Tracking>(tracking);
  const [error, setError] = useState<string>();
  const [saved, setSaved] = useState(false);
  const [busy, setBusy] = useState(false);

  async function save(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(undefined);
    setSaved(false);
    try {
      onSaved(await api<Tracking>(`/businesses/${businessId}/marketing/tracking`, { method: "PUT", body: JSON.stringify(values) }));
      setSaved(true);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card
      title="Ad tracking"
      description="Lets Meta, Google and TikTok see which ads lead to sales, and show your ads to likely buyers. Your store reports page views, products viewed, add to cart, checkout and purchases."
    >
      <form onSubmit={save} className="space-y-4">
        {FIELDS.map((f) => (
          <label key={f.key} className="block text-sm font-medium text-slate-700">
            {f.label}
            <input
              value={values[f.key] ?? ""}
              onChange={(e) => setValues({ ...values, [f.key]: e.target.value })}
              placeholder={f.placeholder}
              className={`mt-1 font-mono ${inputClass}`}
            />
            <span className="mt-1 block text-xs font-normal text-slate-500">Find it in {f.where}.</span>
          </label>
        ))}
        <p className="rounded-lg bg-slate-50 px-3 py-2 text-xs text-slate-600">
          Shoppers see a cookie notice and tracking only starts if they accept, as privacy laws in many places require.
        </p>
        <ErrorNote>{error}</ErrorNote>
        {saved && <p className="text-sm text-green-700">Saved. Your store uses these right away.</p>}
        <Button type="submit" disabled={busy}>
          {busy ? "Saving…" : "Save tracking"}
        </Button>
      </form>
    </Card>
  );
}
