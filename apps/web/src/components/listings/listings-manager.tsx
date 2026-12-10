"use client";

import { useRef, useState, type FormEvent } from "react";
import { ProductImage } from "@/components/shop/price";
import { Button, Card, ErrorNote, Loading, inputClass } from "@/components/ui";
import { api, uploadPhoto } from "@/lib/api";
import type { Member, Property, PropertyType } from "@/lib/types";
import { useApi } from "@/lib/use-api";
import { TYPE_LABEL, facts, price } from "./format";
import { confirmAction } from "@/lib/dialog";

const STATUS: Record<Property["status"], [string, string]> = {
  draft: ["Draft", "bg-slate-100 text-slate-600"],
  active: ["Active", "bg-green-50 text-green-700"],
  pending: ["Pending", "bg-amber-50 text-amber-700"],
  sold: ["Sold", "bg-blue-50 text-blue-700"],
  rented: ["Rented", "bg-blue-50 text-blue-700"],
  off_market: ["Off market", "bg-slate-100 text-slate-500"],
};

export function ListingsManager({ businessId, canDelete }: { businessId: string; canDelete: boolean }) {
  const path = `/businesses/${businessId}/properties`;
  const { data: properties, error, reload } = useApi<Property[]>(path);
  const { data: team } = useApi<Member[]>(`/businesses/${businessId}/members`);
  const [editing, setEditing] = useState<Property | "new" | null>(null);

  if (error) return <ErrorNote>{error}</ErrorNote>;
  if (!properties || !team) return <Loading />;

  if (editing) {
    return (
      <ListingForm
        businessId={businessId}
        path={path}
        property={editing === "new" ? undefined : editing}
        team={team}
        canDelete={canDelete}
        onDone={() => {
          setEditing(null);
          reload();
        }}
      />
    );
  }

  return (
    <Card title="Listings" description="Active and pending listings show on your site. Any agent can list; only owners and admins delete." action={<Button onClick={() => setEditing("new")}>Add listing</Button>}>
      {properties.length === 0 ? (
        <p className="rounded-lg bg-slate-50 px-4 py-10 text-center text-sm text-slate-500">No listings yet. Add your first property.</p>
      ) : (
        <ul className="divide-y divide-slate-100">
          {properties.map((p) => {
            const [label, look] = STATUS[p.status];
            return (
              <li key={p.id}>
                <button onClick={() => setEditing(p)} className="flex w-full items-center gap-4 py-3 text-left hover:bg-slate-50">
                  <ProductImage src={p.images[0] ?? null} name={p.title} className="h-14 w-20 shrink-0 rounded-lg text-base" />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-medium text-slate-900">{p.title}</span>
                    <span className="block truncate text-sm text-slate-500">
                      {price(p)} · {facts(p) || TYPE_LABEL[p.property_type]} · {p.address.city}
                    </span>
                    <span className="block text-xs text-slate-400">
                      {p.agent_name ?? "No agent"} · {p.leads} {p.leads === 1 ? "lead" : "leads"}
                    </span>
                  </span>
                  <span className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${look}`}>{label}</span>
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </Card>
  );
}

const toInput = (iso: string) => {
  const d = new Date(iso);
  return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
};

function ListingForm({
  businessId,
  path,
  property,
  team,
  canDelete,
  onDone,
}: {
  businessId: string;
  path: string;
  property?: Property;
  team: Member[];
  canDelete: boolean;
  onDone: () => void;
}) {
  const p = property;
  const [v, setV] = useState({
    title: p?.title ?? "",
    listing_type: p?.listing_type ?? "sale",
    status: p?.status ?? "active",
    property_type: p?.property_type ?? ("house" as PropertyType),
    price: p ? String(p.price_cents / 100) : "",
    line1: p?.address.line1 ?? "",
    line2: p?.address.line2 ?? "",
    city: p?.address.city ?? "",
    region: p?.address.region ?? "",
    postal_code: p?.address.postal_code ?? "",
    country: p?.address.country ?? "US",
    show_address: p?.show_address ?? true,
    bedrooms: p?.bedrooms?.toString() ?? "",
    bathrooms: p?.bathrooms != null ? String(Number(p.bathrooms)) : "",
    area_sqft: p?.area_sqft?.toString() ?? "",
    lot_sqft: p?.lot_sqft?.toString() ?? "",
    year_built: p?.year_built?.toString() ?? "",
    parking: p?.parking?.toString() ?? "",
    features: p?.features.join(", ") ?? "",
    description: p?.description ?? "",
    tour_url: p?.tour_url ?? "",
    agent_id: p?.agent_id ?? "",
  });
  const [images, setImages] = useState<string[]>(p?.images ?? []);
  const [openHouses, setOpenHouses] = useState(p?.open_houses.map((o) => ({ starts: toInput(o.starts_at), ends: toInput(o.ends_at) })) ?? []);
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);
  const [uploading, setUploading] = useState(0);
  const file = useRef<HTMLInputElement>(null);
  const set = (key: keyof typeof v) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) =>
    setV({ ...v, [key]: e.target.type === "checkbox" ? (e.target as HTMLInputElement).checked : e.target.value });
  const num = (s: string) => (s.trim() === "" ? null : Number(s));

  async function save(e: FormEvent) {
    e.preventDefault();
    const cents = Math.round(Number(v.price.replace(/[$,\s]/g, "")) * 100);
    if (!Number.isFinite(cents) || cents < 0) return setError("Enter a price like 450000");
    setBusy(true);
    setError(undefined);
    const body = {
      title: v.title,
      listing_type: v.listing_type,
      status: v.status,
      property_type: v.property_type,
      price_cents: cents,
      address: { line1: v.line1, line2: v.line2 || null, city: v.city, region: v.region || null, postal_code: v.postal_code, country: v.country },
      show_address: v.show_address,
      bedrooms: num(v.bedrooms),
      bathrooms: num(v.bathrooms),
      area_sqft: num(v.area_sqft),
      lot_sqft: num(v.lot_sqft),
      year_built: num(v.year_built),
      parking: num(v.parking),
      features: v.features.split(",").map((f) => f.trim()).filter(Boolean),
      description: v.description,
      images,
      tour_url: v.tour_url.trim() || null,
      open_houses: openHouses.filter((o) => o.starts && o.ends).map((o) => ({ starts_at: new Date(o.starts).toISOString(), ends_at: new Date(o.ends).toISOString() })),
      agent_id: v.agent_id || null,
    };
    try {
      await api(p ? `${path}/${p.id}` : path, { method: p ? "PUT" : "POST", body: JSON.stringify(body) });
      onDone();
    } catch (err) {
      setError((err as Error).message);
      setBusy(false);
    }
  }

  async function remove() {
    if (!p || !(await confirmAction(`Delete "${p.title}"? Its leads are kept.`))) return;
    await api(`${path}/${p.id}`, { method: "DELETE" });
    onDone();
  }

  async function upload(files: FileList) {
    setUploading(files.length);
    const added: string[] = [];
    for (const f of [...files].slice(0, 40 - images.length)) {
      try {
        added.push(await uploadPhoto(businessId, f));
      } catch (err) {
        setError(`${f.name}: ${(err as Error).message}`);
      }
      setUploading((n) => n - 1);
    }
    setImages((current) => [...current, ...added]);
  }

  const label = "block text-sm font-medium text-slate-700";
  const input = `mt-1 ${inputClass}`;
  return (
    <form onSubmit={save} className="space-y-6">
      <button type="button" onClick={onDone} className="text-sm text-slate-500 hover:text-slate-800">← All listings</button>
      <div className="grid gap-6 lg:grid-cols-[1fr_320px]">
        <div className="space-y-6">
          <Card title={p ? "Edit listing" : "New listing"}>
            <div className="space-y-4">
              <label className={label}>Headline<input required maxLength={160} value={v.title} onChange={set("title")} placeholder="Sunny 3-bed bungalow with pool" className={input} /></label>
              <div className="grid gap-4 sm:grid-cols-4">
                <label className={label}>For<select value={v.listing_type} onChange={set("listing_type")} className={input}><option value="sale">Sale</option><option value="rent">Rent</option></select></label>
                <label className={label}>Type<select value={v.property_type} onChange={set("property_type")} className={input}>{Object.entries(TYPE_LABEL).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></label>
                <label className={label}>{v.listing_type === "rent" ? "Rent per month ($)" : "Price ($)"}<input required inputMode="numeric" value={v.price} onChange={set("price")} className={input} /></label>
                <label className={label}>Status
                  <select value={v.status} onChange={set("status")} className={input}>
                    <option value="draft">Draft (hidden)</option>
                    <option value="active">Active</option>
                    <option value="pending">Pending</option>
                    <option value={v.listing_type === "rent" ? "rented" : "sold"}>{v.listing_type === "rent" ? "Rented" : "Sold"}</option>
                    <option value="off_market">Off market</option>
                  </select>
                </label>
              </div>
              <label className={label}>Description<textarea rows={5} maxLength={8000} value={v.description} onChange={set("description")} className={input} /></label>
            </div>
          </Card>
          <Card title="Address">
            <div className="grid gap-4 sm:grid-cols-2">
              <label className={`${label} sm:col-span-2`}>Street<input required value={v.line1} onChange={set("line1")} className={input} /></label>
              <label className={label}>Unit (optional)<input value={v.line2} onChange={set("line2")} className={input} /></label>
              <label className={label}>City<input required value={v.city} onChange={set("city")} className={input} /></label>
              <label className={label}>State / region<input value={v.region} onChange={set("region")} className={input} /></label>
              <label className={label}>ZIP / postal code<input required value={v.postal_code} onChange={set("postal_code")} className={input} /></label>
            </div>
            <label className="mt-4 flex items-center gap-2 text-sm text-slate-700">
              <input type="checkbox" checked={v.show_address} onChange={set("show_address")} /> Show the street address on the site (otherwise only the city)
            </label>
          </Card>
          <Card title="Details">
            <div className="grid gap-4 sm:grid-cols-3">
              <label className={label}>Bedrooms<input type="number" min={0} value={v.bedrooms} onChange={set("bedrooms")} className={input} /></label>
              <label className={label}>Bathrooms<input type="number" min={0} step={0.5} value={v.bathrooms} onChange={set("bathrooms")} className={input} /></label>
              <label className={label}>Living area (sq ft)<input type="number" min={0} value={v.area_sqft} onChange={set("area_sqft")} className={input} /></label>
              <label className={label}>Lot (sq ft)<input type="number" min={0} value={v.lot_sqft} onChange={set("lot_sqft")} className={input} /></label>
              <label className={label}>Year built<input type="number" min={1600} max={2100} value={v.year_built} onChange={set("year_built")} className={input} /></label>
              <label className={label}>Parking spaces<input type="number" min={0} value={v.parking} onChange={set("parking")} className={input} /></label>
            </div>
            <label className={`mt-4 ${label}`}>Features (separate with commas)<input value={v.features} onChange={set("features")} placeholder="Pool, Garage, Hardwood floors" className={input} /></label>
            <label className={`mt-4 ${label}`}>Virtual tour link<input type="url" value={v.tour_url} onChange={set("tour_url")} placeholder="https://…" className={input} /></label>
          </Card>
          <Card title="Open houses">
            {openHouses.map((o, i) => (
              <div key={i} className="mb-2 flex flex-wrap items-center gap-2 text-sm">
                <input type="datetime-local" required aria-label="Starts" value={o.starts} onChange={(e) => setOpenHouses(openHouses.map((x, j) => (j === i ? { ...x, starts: e.target.value } : x)))} className="rounded-md border-0 px-2 py-1 ring-1 ring-slate-300" />
                to
                <input type="datetime-local" required aria-label="Ends" value={o.ends} onChange={(e) => setOpenHouses(openHouses.map((x, j) => (j === i ? { ...x, ends: e.target.value } : x)))} className="rounded-md border-0 px-2 py-1 ring-1 ring-slate-300" />
                <button type="button" onClick={() => setOpenHouses(openHouses.filter((_, j) => j !== i))} className="text-slate-400 hover:text-red-600" aria-label="Remove open house">✕</button>
              </div>
            ))}
            <button type="button" onClick={() => setOpenHouses([...openHouses, { starts: "", ends: "" }])} className="text-sm font-semibold text-indigo-600">+ Add open house</button>
          </Card>
        </div>
        <div className="space-y-6">
          <Card title="Photos" description="The first photo is the cover.">
            {images.length > 0 && (
              <ul className="mb-3 grid grid-cols-3 gap-2">
                {images.map((src, i) => (
                  <li key={src + i} className={`group relative ${i === 0 ? "col-span-3" : ""}`}>
                    <ProductImage src={src} name={v.title || "?"} className="aspect-[4/3] w-full rounded-lg" />
                    <div className="absolute inset-x-1 bottom-1 hidden justify-between gap-1 group-hover:flex">
                      {i > 0 ? <button type="button" onClick={() => setImages([src, ...images.filter((_, j) => j !== i)])} className="rounded bg-white/90 px-1.5 text-xs shadow">Cover</button> : <span />}
                      <button type="button" onClick={() => setImages(images.filter((_, j) => j !== i))} className="rounded bg-white/90 px-1.5 text-xs text-red-600 shadow">Remove</button>
                    </div>
                  </li>
                ))}
              </ul>
            )}
            <button type="button" disabled={uploading > 0} onClick={() => file.current?.click()} className="w-full rounded-lg border-2 border-dashed border-slate-300 py-4 text-sm font-semibold text-indigo-600">
              {uploading > 0 ? `Uploading ${uploading}…` : "Upload photos"}
            </button>
            <input ref={file} type="file" multiple accept="image/jpeg,image/png,image/webp" hidden onChange={(e) => { if (e.target.files) upload(e.target.files); e.target.value = ""; }} />
          </Card>
          <Card title="Listing agent">
            <select value={v.agent_id} onChange={set("agent_id")} className={inputClass}>
              <option value="">No agent shown</option>
              {team.map((m) => <option key={m.user_id} value={m.user_id}>{m.display_name ?? m.email}</option>)}
            </select>
            <p className="mt-2 text-xs text-slate-500">Leads for this home go to this agent and the owners. Customers see their profile from Bookings → Team, or their first name.</p>
          </Card>
        </div>
      </div>
      <ErrorNote>{error}</ErrorNote>
      <div className="flex gap-3">
        <Button type="submit" disabled={busy || uploading > 0}>{busy ? "Saving…" : "Save listing"}</Button>
        <Button type="button" variant="secondary" onClick={onDone}>Cancel</Button>
        {p && canDelete && <button type="button" onClick={remove} className="ml-auto text-sm text-slate-400 hover:text-red-600">Delete listing</button>}
      </div>
    </form>
  );
}
