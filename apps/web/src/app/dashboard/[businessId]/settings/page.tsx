"use client";

import { useState, type FormEvent } from "react";
import { useBusiness } from "@/components/business-context";
import { Button, Card, ErrorNote, Loading, inputClass } from "@/components/ui";
import { api } from "@/lib/api";
import type { BusinessDetail, Design, Site } from "@/lib/types";
import { useApi } from "@/lib/use-api";

const SWATCHES = ["#4f46e5", "#0f172a", "#db2777", "#dc2626", "#ea580c", "#16a34a", "#0891b2", "#7c3aed"];

// The homepage's main headline and intro: the first heading and text blocks on the home page.
function homeBlocks(design: Design) {
  const home = design.pages.find((p) => p.path === "/") ?? design.pages[0];
  const seen = new Set<string>();
  const order: string[] = [];
  const walk = (id: string) => {
    if (seen.has(id) || !design.nodes[id]) return;
    seen.add(id);
    order.push(id);
    design.nodes[id].children?.forEach(walk);
  };
  if (home) walk(home.rootId);
  return {
    heading: order.find((id) => design.nodes[id].type === "heading"),
    text: order.find((id) => design.nodes[id].type === "text"),
  };
}

export default function SettingsPage() {
  const { business, setBusiness } = useBusiness();
  const readOnly = business.role === "staff";

  return (
    <fieldset disabled={readOnly} className="space-y-6">
      {readOnly && <p className="text-sm text-slate-500">Only owners and admins can change store settings.</p>}
      <NameCard business={business} onSaved={setBusiness} />
      <LookCard businessId={business.id} />
    </fieldset>
  );
}

function NameCard({ business, onSaved }: { business: BusinessDetail; onSaved: (b: BusinessDetail) => void }) {
  const [name, setName] = useState(business.name);
  const [error, setError] = useState<string>();
  const [saved, setSaved] = useState(false);

  async function save(e: FormEvent) {
    e.preventDefault();
    setError(undefined);
    setSaved(false);
    try {
      onSaved(await api<BusinessDetail>(`/businesses/${business.id}`, { method: "PATCH", body: JSON.stringify({ name }) }));
      setSaved(true);
    } catch (err) {
      setError((err as Error).message);
    }
  }

  return (
    <Card title="Store name" description="Shown on your store, your customers' accounts and the dashboard. Your web address stays the same.">
      <form onSubmit={save} className="flex flex-wrap gap-3">
        <input required minLength={2} maxLength={120} value={name} onChange={(e) => setName(e.target.value)} className={`max-w-md flex-1 ${inputClass}`} />
        <Button type="submit" disabled={name.trim() === business.name}>
          Save
        </Button>
      </form>
      {saved && <p className="mt-2 text-sm text-green-700">Saved.</p>}
      <div className="mt-2">
        <ErrorNote>{error}</ErrorNote>
      </div>
    </Card>
  );
}

function LookCard({ businessId }: { businessId: string }) {
  const { data: sites, error: loadError } = useApi<Site[]>(`/businesses/${businessId}/sites`);
  const site = sites?.[0];
  if (loadError) return <ErrorNote>{loadError}</ErrorNote>;
  if (!sites) return <Loading />;
  if (!site) return null;
  return <LookForm key={site.id} businessId={businessId} site={site} />;
}

function LookForm({ businessId, site }: { businessId: string; site: Site }) {
  const blocks = homeBlocks(site.design);
  const [color, setColor] = useState(site.design.theme?.primaryColor ?? "#4f46e5");
  const [headline, setHeadline] = useState(String(blocks.heading ? site.design.nodes[blocks.heading].props?.text ?? "" : ""));
  const [intro, setIntro] = useState(String(blocks.text ? site.design.nodes[blocks.text].props?.text ?? "" : ""));
  const [error, setError] = useState<string>();
  const [status, setStatus] = useState<string>();
  const [busy, setBusy] = useState(false);

  async function save(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(undefined);
    setStatus(undefined);
    const design: Design = structuredClone(site.design);
    design.theme = { ...design.theme, primaryColor: color };
    const setText = (id: string | undefined, text: string) => {
      if (id) design.nodes[id] = { ...design.nodes[id], props: { ...design.nodes[id].props, text } };
    };
    setText(blocks.heading, headline);
    setText(blocks.text, intro);
    try {
      await api(`/businesses/${businessId}/sites/${site.id}/design`, { method: "PUT", body: JSON.stringify({ design }) });
      await api(`/businesses/${businessId}/sites/${site.id}/publish`, { method: "POST" });
      setStatus("Saved and live on your store.");
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card title="Look and homepage" description="Full design editing arrives with KIKI Studio. For now, set your color and homepage text.">
      <form onSubmit={save} className="space-y-5">
        <div>
          <p className="text-sm font-medium text-slate-700">Brand color</p>
          <div className="mt-2 flex flex-wrap items-center gap-2">
            {SWATCHES.map((c) => (
              <button
                key={c}
                type="button"
                aria-label={`Use ${c}`}
                onClick={() => setColor(c)}
                style={{ background: c }}
                className={`size-8 rounded-full ring-offset-2 ${color.toLowerCase() === c ? "ring-2 ring-slate-900" : ""}`}
              />
            ))}
            <input type="color" aria-label="Custom color" value={color} onChange={(e) => setColor(e.target.value)} className="size-8 cursor-pointer rounded" />
          </div>
        </div>
        {blocks.heading && (
          <label className="block text-sm font-medium text-slate-700">
            Homepage headline
            <input required maxLength={120} value={headline} onChange={(e) => setHeadline(e.target.value)} className={`mt-1 ${inputClass}`} />
          </label>
        )}
        {blocks.text && (
          <label className="block text-sm font-medium text-slate-700">
            Homepage text
            <textarea rows={3} maxLength={500} value={intro} onChange={(e) => setIntro(e.target.value)} className={`mt-1 ${inputClass}`} />
          </label>
        )}
        <div className="rounded-xl p-8 text-center ring-1 ring-slate-200">
          <p className="text-xs font-semibold tracking-wide text-slate-400 uppercase">Preview</p>
          <p className="mt-3 text-2xl font-extrabold text-slate-900">{headline}</p>
          <p className="mt-2 text-slate-500">{intro}</p>
          <span style={{ background: color }} className="mt-4 inline-block rounded-lg px-4 py-2 text-sm font-semibold text-white">
            Buttons look like this
          </span>
        </div>
        <ErrorNote>{error}</ErrorNote>
        {status && <p className="text-sm text-green-700">{status}</p>}
        <div className="flex justify-end">
          <Button type="submit" disabled={busy}>
            {busy ? "Publishing…" : "Save and publish"}
          </Button>
        </div>
      </form>
    </Card>
  );
}
