"use client";

import { useState, type FormEvent } from "react";
import { useBusiness } from "@/components/business-context";
import { Button, Card, ErrorNote, Loading, inputClass } from "@/components/ui";
import { api } from "@/lib/api";
import type { Product, Sale } from "@/lib/types";
import { useApi } from "@/lib/use-api";
import { confirmAction } from "@/lib/dialog";

// <input type="datetime-local"> works in local time without a zone; the API wants ISO times.
const toInput = (iso: string | null) => {
  if (!iso) return "";
  const d = new Date(iso);
  return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
};
const fromInput = (value: string) => (value ? new Date(value).toISOString() : null);
const fmt = (iso: string) => new Date(iso).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });

function state(sale: Sale): [string, string] {
  const now = Date.now();
  if (!sale.active) return ["Off", "bg-slate-100 text-slate-600"];
  if (sale.starts_at && new Date(sale.starts_at).getTime() > now) return ["Scheduled", "bg-blue-50 text-blue-700"];
  if (sale.ends_at && new Date(sale.ends_at).getTime() <= now) return ["Ended", "bg-slate-100 text-slate-600"];
  return ["Running", "bg-green-50 text-green-700"];
}

export default function SalesPage() {
  const { business } = useBusiness();
  const path = `/businesses/${business.id}/sales`;
  const { data: sales, error, setData } = useApi<Sale[]>(path);
  const { data: products } = useApi<Product[]>(`/businesses/${business.id}/products`);
  const [editing, setEditing] = useState<Sale | "new" | null>(null);
  const [actionError, setActionError] = useState<string>();
  const canEdit = business.role !== "staff";

  if (error) return <ErrorNote>{error}</ErrorNote>;
  if (!sales) return <Loading />;

  const names = new Map(products?.map((p) => [p.id, p.name]));

  async function toggle(sale: Sale) {
    setActionError(undefined);
    try {
      const updated = await api<Sale>(`${path}/${sale.id}`, { method: "PUT", body: JSON.stringify({ ...sale, active: !sale.active }) });
      setData(sales!.map((s) => (s.id === sale.id ? updated : s)));
    } catch (e) {
      setActionError((e as Error).message);
    }
  }

  async function remove(sale: Sale) {
    if (!(await confirmAction(`Delete "${sale.name}"?`))) return;
    try {
      await api(`${path}/${sale.id}`, { method: "DELETE" });
      setData(sales!.filter((s) => s.id !== sale.id));
    } catch (e) {
      setActionError((e as Error).message);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between gap-4">
        <p className="text-sm text-slate-500">
          Automatic sales show their price on your store. Discount codes are typed in at checkout.
        </p>
        {canEdit && !editing && <Button onClick={() => setEditing("new")}>Create sale</Button>}
      </div>

      {editing && (
        <SaleForm
          key={editing === "new" ? "new" : editing.id}
          sale={editing === "new" ? undefined : editing}
          products={products ?? []}
          path={path}
          onCancel={() => setEditing(null)}
          onSaved={(saved) => {
            setData(editing === "new" ? [saved, ...sales] : sales.map((s) => (s.id === saved.id ? saved : s)));
            setEditing(null);
          }}
        />
      )}

      <ErrorNote>{actionError}</ErrorNote>

      {sales.length === 0 ? (
        !editing && (
          <div className="rounded-xl bg-white px-6 py-16 text-center shadow-sm ring-1 ring-slate-200">
            <p className="text-4xl">🏷️</p>
            <p className="mt-4 font-semibold text-slate-900">No sales yet</p>
            <p className="mt-1 text-sm text-slate-500">Run a store-wide sale, discount a few products, or make a code.</p>
          </div>
        )
      ) : (
        <ul className="space-y-3">
          {sales.map((sale) => {
            const [label, look] = state(sale);
            return (
              <li key={sale.id} className="flex flex-wrap items-center gap-4 rounded-xl bg-white p-5 shadow-sm ring-1 ring-slate-200">
                <span className="flex size-14 shrink-0 items-center justify-center rounded-lg bg-red-50 text-lg font-bold text-red-600">
                  {sale.percent_off}%
                </span>
                <div className="min-w-0 flex-1">
                  <p className="font-semibold text-slate-900">
                    {sale.name}
                    {sale.code && (
                      <span className="ml-2 rounded bg-slate-100 px-1.5 py-0.5 font-mono text-xs text-slate-700">{sale.code}</span>
                    )}
                  </p>
                  <p className="mt-0.5 text-sm text-slate-500">
                    {sale.code ? `Code at checkout${(sale.applies_to ?? ["products"]).join(",") !== "products" ? ` for ${(sale.applies_to ?? []).map((k) => ({ products: "products", bookings: "bookings", tickets: "tickets", rentals: "rentals" })[k]).join(", ")}` : ""}` : "Automatic"} ·{" "}
                    {sale.product_ids
                      ? sale.product_ids.map((id) => names.get(id) ?? "Removed product").join(", ")
                      : "Every product"}
                    {sale.starts_at && ` · from ${fmt(sale.starts_at)}`}
                    {sale.ends_at && ` · until ${fmt(sale.ends_at)}`}
                  </p>
                </div>
                <span className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${look}`}>{label}</span>
                {canEdit && (
                  <div className="flex gap-3 text-sm font-medium">
                    <button onClick={() => toggle(sale)} className="text-slate-600 hover:text-slate-900">
                      {sale.active ? "Turn off" : "Turn on"}
                    </button>
                    <button onClick={() => setEditing(sale)} className="text-indigo-600 hover:text-indigo-500">
                      Edit
                    </button>
                    <button onClick={() => remove(sale)} className="text-slate-400 hover:text-red-600">
                      Delete
                    </button>
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

function SaleForm({
  sale,
  products,
  path,
  onCancel,
  onSaved,
}: {
  sale?: Sale;
  products: Product[];
  path: string;
  onCancel: () => void;
  onSaved: (s: Sale) => void;
}) {
  const [name, setName] = useState(sale?.name ?? "");
  const [percent, setPercent] = useState(String(sale?.percent_off ?? 20));
  const [useCode, setUseCode] = useState(!!sale?.code);
  const [code, setCode] = useState(sale?.code ?? "");
  const [everything, setEverything] = useState(!sale?.product_ids);
  const [chosen, setChosen] = useState<string[]>(sale?.product_ids ?? []);
  const { business } = useBusiness();
  const on = (m: string) => business.modules.some((x) => x.module === m && x.enabled);
  const KINDS: [Sale["applies_to"][number], string, boolean][] = [
    ["products", "Products", on("products")],
    ["bookings", "Appointments & classes", on("bookings")],
    ["tickets", "Event & tour tickets", on("events") || on("tours")],
    ["rentals", "Rentals", on("rentals")],
  ];
  const [kinds, setKinds] = useState<Sale["applies_to"]>(sale?.applies_to ?? ["products"]);
  const products_ = !useCode || kinds.includes("products");
  const [startsAt, setStartsAt] = useState(toInput(sale?.starts_at ?? null));
  const [endsAt, setEndsAt] = useState(toInput(sale?.ends_at ?? null));
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);

  async function save(e: FormEvent) {
    e.preventDefault();
    if (products_ && !everything && chosen.length === 0) return setError("Pick at least one product, or choose every product");
    if (useCode && kinds.length === 0) return setError("Choose what the code works on");
    setBusy(true);
    setError(undefined);
    const body = {
      name,
      percent_off: Number(percent),
      code: useCode ? code.trim() : null,
      product_ids: everything || !products_ ? null : chosen,
      applies_to: useCode ? kinds : ["products"],
      starts_at: fromInput(startsAt),
      ends_at: fromInput(endsAt),
      active: sale?.active ?? true,
    };
    try {
      onSaved(await api<Sale>(sale ? `${path}/${sale.id}` : path, { method: sale ? "PUT" : "POST", body: JSON.stringify(body) }));
    } catch (err) {
      setError((err as Error).message);
      setBusy(false);
    }
  }

  const label = "block text-sm font-medium text-slate-700";
  return (
    <Card title={sale ? "Edit sale" : "New sale"}>
      <form onSubmit={save} className="space-y-5">
        <div className="grid gap-4 sm:grid-cols-[1fr_160px]">
          <label className={label}>
            Name
            <input required maxLength={120} value={name} onChange={(e) => setName(e.target.value)} placeholder="Summer sale" className={`mt-1 ${inputClass}`} />
          </label>
          <label className={label}>
            Percent off
            <div className="relative mt-1">
              <input type="number" required min={1} max={100} value={percent} onChange={(e) => setPercent(e.target.value)} className={`pr-8 ${inputClass}`} />
              <span className="pointer-events-none absolute inset-y-0 right-3 flex items-center text-sm text-slate-400">%</span>
            </div>
          </label>
        </div>

        <div className="space-y-2">
          <p className={label}>How customers get it</p>
          <label className="flex items-center gap-2 text-sm">
            <input type="radio" checked={!useCode} onChange={() => setUseCode(false)} /> Automatically: sale prices show on the store
          </label>
          <label className="flex items-center gap-2 text-sm">
            <input type="radio" checked={useCode} onChange={() => setUseCode(true)} /> With a discount code at checkout
          </label>
          {useCode && (
            <input
              required
              pattern="[A-Za-z0-9_\-]{3,40}"
              title="3–40 letters, numbers, dashes or underscores"
              value={code}
              onChange={(e) => setCode(e.target.value.toUpperCase())}
              placeholder="WELCOME10"
              className={`max-w-60 font-mono uppercase ${inputClass}`}
            />
          )}
          {useCode && (
            <div className="pt-1">
              <p className="text-sm text-slate-700">Works on</p>
              <div className="mt-1 flex flex-wrap gap-x-5 gap-y-1">
                {KINDS.filter(([k, , enabled]) => enabled || kinds.includes(k)).map(([k, l]) => (
                  <label key={k} className="flex items-center gap-2 text-sm">
                    <input type="checkbox" checked={kinds.includes(k)} onChange={(e) => setKinds(e.target.checked ? [...kinds, k] : kinds.filter((x) => x !== k))} /> {l}
                  </label>
                ))}
              </div>
            </div>
          )}
        </div>

        {products_ && <div className="space-y-2">
          <p className={label}>Applies to</p>
          <label className="flex items-center gap-2 text-sm">
            <input type="radio" checked={everything} onChange={() => setEverything(true)} /> Every product
          </label>
          <label className="flex items-center gap-2 text-sm">
            <input type="radio" checked={!everything} onChange={() => setEverything(false)} /> Only some products
          </label>
          {!everything && (
            <div className="max-h-56 space-y-1 overflow-y-auto rounded-lg p-3 ring-1 ring-slate-200">
              {products.length === 0 && <p className="text-sm text-slate-500">Add products first.</p>}
              {products.map((p) => (
                <label key={p.id} className="flex items-center gap-2 text-sm">
                  <input
                    type="checkbox"
                    checked={chosen.includes(p.id)}
                    onChange={(e) => setChosen(e.target.checked ? [...chosen, p.id] : chosen.filter((id) => id !== p.id))}
                  />
                  {p.name}
                </label>
              ))}
            </div>
          )}
        </div>}

        <div className="grid gap-4 sm:grid-cols-2">
          <label className={label}>
            Starts (optional)
            <input type="datetime-local" value={startsAt} onChange={(e) => setStartsAt(e.target.value)} className={`mt-1 ${inputClass}`} />
          </label>
          <label className={label}>
            Ends (optional)
            <input type="datetime-local" value={endsAt} onChange={(e) => setEndsAt(e.target.value)} className={`mt-1 ${inputClass}`} />
          </label>
        </div>

        <ErrorNote>{error}</ErrorNote>
        <div className="flex justify-end gap-3">
          <Button type="button" variant="secondary" onClick={onCancel}>
            Cancel
          </Button>
          <Button type="submit" disabled={busy}>
            {busy ? "Saving…" : "Save sale"}
          </Button>
        </div>
      </form>
    </Card>
  );
}
