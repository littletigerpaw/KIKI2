"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { useBusiness } from "@/components/business-context";
import { ProductImage } from "@/components/shop/price";
import { Button, Card, ErrorNote, inputClass } from "@/components/ui";
import { api } from "@/lib/api";
import { toCents, toDollars } from "@/lib/money";
import type { Product } from "@/lib/types";

export function ProductForm({ product }: { product?: Product }) {
  const router = useRouter();
  const { business } = useBusiness();
  const root = `/dashboard/${business.id}/products`;
  const readOnly = business.role === "staff";

  const [name, setName] = useState(product?.name ?? "");
  const [description, setDescription] = useState(product?.description ?? "");
  const [price, setPrice] = useState(product ? toDollars(product.price_cents) : "");
  const [imageUrl, setImageUrl] = useState(product?.image_url ?? "");
  const [category, setCategory] = useState(product?.category ?? "");
  const [trackStock, setTrackStock] = useState(product ? product.stock !== null : false);
  const [stock, setStock] = useState(String(product?.stock ?? 10));
  const [draft, setDraft] = useState(product?.status === "draft");
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);

  async function save(e: FormEvent) {
    e.preventDefault();
    const cents = toCents(price);
    if (cents === null) return setError("Enter a price like 25 or 19.99");
    setBusy(true);
    setError(undefined);
    const body = {
      name,
      description,
      price_cents: cents,
      image_url: imageUrl.trim() || null,
      category: category.trim() || null,
      stock: trackStock ? Number(stock) : null,
      status: draft ? "draft" : "active",
    };
    try {
      await api(product ? `/businesses/${business.id}/products/${product.id}` : `/businesses/${business.id}/products`, {
        method: product ? "PUT" : "POST",
        body: JSON.stringify(body),
      });
      router.push(root);
    } catch (err) {
      setError((err as Error).message);
      setBusy(false);
    }
  }

  async function remove() {
    if (!product || !confirm(`Delete ${product.name}? Past orders keep their details.`)) return;
    setBusy(true);
    try {
      await api(`/businesses/${business.id}/products/${product.id}`, { method: "DELETE" });
      router.push(root);
    } catch (err) {
      setError((err as Error).message);
      setBusy(false);
    }
  }

  const label = "block text-sm font-medium text-slate-700";
  return (
    <form onSubmit={save} className="space-y-6">
      <Link href={root} className="text-sm text-slate-500 hover:text-slate-800">
        ← All products
      </Link>
      <fieldset disabled={readOnly} className="grid gap-6 lg:grid-cols-[1fr_280px]">
        <div className="space-y-6">
          <Card title={product ? "Edit product" : "New product"}>
            <div className="space-y-4">
              <label className={label}>
                Name
                <input required maxLength={200} value={name} onChange={(e) => setName(e.target.value)} placeholder="Linen summer dress" className={`mt-1 ${inputClass}`} />
              </label>
              <label className={label}>
                Description
                <textarea rows={5} maxLength={5000} value={description} onChange={(e) => setDescription(e.target.value)} placeholder="What makes it special, sizes, materials…" className={`mt-1 ${inputClass}`} />
              </label>
              <div className="grid gap-4 sm:grid-cols-2">
                <label className={label}>
                  Price (USD)
                  <div className="relative mt-1">
                    <span className="pointer-events-none absolute inset-y-0 left-3 flex items-center text-sm text-slate-400">$</span>
                    <input required inputMode="decimal" value={price} onChange={(e) => setPrice(e.target.value)} placeholder="0.00" className={`pl-7 ${inputClass}`} />
                  </div>
                </label>
                <label className={label}>
                  Category
                  <input maxLength={80} value={category} onChange={(e) => setCategory(e.target.value)} placeholder="Dresses" className={`mt-1 ${inputClass}`} />
                </label>
              </div>
              <p className="text-xs text-slate-500">
                To put it on sale, create a sale in the Sales tab; the store shows the sale price automatically.
              </p>
            </div>
          </Card>
          <Card title="Inventory">
            <label className="flex items-center gap-3 text-sm text-slate-700">
              <input type="checkbox" checked={trackStock} onChange={(e) => setTrackStock(e.target.checked)} className="size-4 rounded" />
              Track how many I have
            </label>
            {trackStock && (
              <label className={`mt-4 ${label}`}>
                In stock
                <input type="number" min={0} required value={stock} onChange={(e) => setStock(e.target.value)} className={`mt-1 max-w-40 ${inputClass}`} />
                <span className="mt-1 block text-xs font-normal text-slate-500">Sales stop automatically at 0.</span>
              </label>
            )}
          </Card>
        </div>
        <div className="space-y-6">
          <Card title="Photo">
            <ProductImage src={imageUrl.trim() || null} name={name || "?"} className="aspect-square w-full rounded-lg" />
            <label className={`mt-4 ${label}`}>
              Image link
              <input type="url" value={imageUrl} onChange={(e) => setImageUrl(e.target.value)} placeholder="https://…" className={`mt-1 ${inputClass}`} />
            </label>
            <p className="mt-2 text-xs text-slate-500">Uploading photos directly arrives in a later update.</p>
          </Card>
          <Card title="Visibility">
            <label className="flex items-center gap-3 text-sm text-slate-700">
              <input type="checkbox" checked={draft} onChange={(e) => setDraft(e.target.checked)} className="size-4 rounded" />
              Hide from store (draft)
            </label>
          </Card>
        </div>
      </fieldset>
      <ErrorNote>{error}</ErrorNote>
      {!readOnly && (
        <div className="flex justify-between">
          {product ? (
            <Button type="button" variant="secondary" onClick={remove} disabled={busy} className="text-red-600">
              Delete product
            </Button>
          ) : (
            <span />
          )}
          <Button type="submit" disabled={busy}>
            {busy ? "Saving…" : "Save product"}
          </Button>
        </div>
      )}
    </form>
  );
}
