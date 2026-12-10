"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useRef, useState, type FormEvent } from "react";
import { useBusiness } from "@/components/business-context";
import { ProductImage } from "@/components/shop/price";
import { Button, Card, ErrorNote, inputClass } from "@/components/ui";
import { api, uploadPhoto } from "@/lib/api";
import { toCents, toDollars } from "@/lib/money";
import type { Product } from "@/lib/types";
import { confirmAction } from "@/lib/dialog";

const MAX_PHOTOS = 10;
const MAX_OPTIONS = 3;
const label = "block text-sm font-medium text-slate-700";

interface OptionDraft {
  name: string;
  values: string; // "S, M, L" while typing
}

interface VariantDraft {
  on: boolean;
  price: string; // empty = product price
  stock: string; // empty = unlimited
  sku: string;
  barcode: string;
}

const splitValues = (text: string) => [...new Set(text.split(",").map((v) => v.trim()).filter(Boolean))];
const keyOf = (values: string[]) => values.join(" / ");

/** Every combination of the options' choices: [["S","Blue"], ["S","Red"], ...]. */
function combinations(options: { values: string[] }[]): string[][] {
  return options.reduce<string[][]>((acc, o) => acc.flatMap((combo) => o.values.map((v) => [...combo, v])), [[]]);
}

export function ProductForm({ product }: { product?: Product }) {
  const router = useRouter();
  const { business } = useBusiness();
  const root = `/dashboard/${business.id}/products`;
  const readOnly = business.role === "staff";

  const [name, setName] = useState(product?.name ?? "");
  const [description, setDescription] = useState(product?.description ?? "");
  const [price, setPrice] = useState(product ? toDollars(product.price_cents) : "");
  const [images, setImages] = useState<string[]>(product?.images ?? []);
  const [category, setCategory] = useState(product?.category ?? "");
  const [trackStock, setTrackStock] = useState(product ? product.stock !== null : false);
  const [stock, setStock] = useState(String(product?.stock ?? 10));
  const [draft, setDraft] = useState(product?.status === "draft");
  const [sellOnline, setSellOnline] = useState(product?.sell_online ?? true);
  const [sellInStore, setSellInStore] = useState(product?.sell_in_store ?? true);
  const [taxable, setTaxable] = useState(product?.taxable ?? true);
  const [sku, setSku] = useState(product?.sku ?? "");
  const [barcode, setBarcode] = useState(product?.barcode ?? "");
  const [options, setOptions] = useState<OptionDraft[]>(
    product?.options.map((o) => ({ name: o.name, values: o.values.join(", ") })) ?? [],
  );
  const [variants, setVariants] = useState<Record<string, VariantDraft>>(() =>
    Object.fromEntries(
      (product?.variants ?? []).map((v) => [
        keyOf(v.values),
        { on: true, price: v.price_cents === null ? "" : toDollars(v.price_cents), stock: v.stock === null ? "" : String(v.stock), sku: v.sku ?? "", barcode: v.barcode ?? "" },
      ]),
    ),
  );
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);

  const cleanOptions = options.map((o) => ({ name: o.name.trim(), values: splitValues(o.values) })).filter((o) => o.name && o.values.length);
  const combos = combinations(cleanOptions);
  // Combinations the owner hasn't touched yet are on, with the product's price and unlimited stock.
  const variantFor = (values: string[]): VariantDraft =>
    variants[keyOf(values)] ?? { on: !product?.variants.length, price: "", stock: "", sku: "", barcode: "" };
  const setVariant = (values: string[], change: Partial<VariantDraft>) =>
    setVariants((all) => ({ ...all, [keyOf(values)]: { ...variantFor(values), ...change } }));

  async function save(e: FormEvent) {
    e.preventDefault();
    const cents = toCents(price);
    if (cents === null) return setError("Enter a price like 25 or 19.99");
    const chosen = combos.filter((c) => variantFor(c).on);
    if (cleanOptions.length && chosen.length === 0) return setError("Switch on at least one combination to sell");
    const variantBodies = [];
    for (const values of chosen) {
      const v = variantFor(values);
      const vCents = v.price.trim() ? toCents(v.price) : null;
      if (v.price.trim() && vCents === null) return setError(`Check the price for ${keyOf(values)}`);
      variantBodies.push({ values, price_cents: vCents, stock: v.stock.trim() === "" ? null : Number(v.stock), sku: v.sku.trim() || null, barcode: v.barcode.trim() || null });
    }

    setBusy(true);
    setError(undefined);
    const body = {
      name,
      description,
      price_cents: cents,
      images,
      category: category.trim() || null,
      sku: sku.trim() || null,
      barcode: cleanOptions.length ? null : barcode.trim() || null,
      stock: !cleanOptions.length && trackStock ? Number(stock) : null,
      status: draft ? "draft" : "active",
      sell_online: sellOnline,
      sell_in_store: sellInStore,
      taxable,
      options: cleanOptions,
      variants: variantBodies,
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
    if (!product || !(await confirmAction(`Delete ${product.name}? Past orders keep their details.`))) return;
    setBusy(true);
    try {
      await api(`/businesses/${business.id}/products/${product.id}`, { method: "DELETE" });
      router.push(root);
    } catch (err) {
      setError((err as Error).message);
      setBusy(false);
    }
  }

  return (
    <form onSubmit={save} className="space-y-6">
      <Link href={root} className="text-sm text-slate-500 hover:text-slate-800">
        ← All products
      </Link>
      <fieldset disabled={readOnly} className="grid gap-6 lg:grid-cols-[1fr_300px]">
        <div className="space-y-6">
          <Card title={product ? "Edit product" : "New product"}>
            <div className="space-y-4">
              <label className={label}>
                Name
                <input required maxLength={200} value={name} onChange={(e) => setName(e.target.value)} placeholder="Linen summer dress" className={`mt-1 ${inputClass}`} />
              </label>
              <label className={label}>
                Description
                <textarea rows={5} maxLength={5000} value={description} onChange={(e) => setDescription(e.target.value)} placeholder="What makes it special, materials, care…" className={`mt-1 ${inputClass}`} />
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
              <div className="grid gap-4 sm:grid-cols-2">
                <label className={label}>
                  SKU (optional)
                  <input maxLength={64} value={sku} onChange={(e) => setSku(e.target.value)} placeholder="MUG-BLUE" className={`mt-1 ${inputClass}`} />
                </label>
                {cleanOptions.length === 0 && (
                  <label className={label}>
                    Barcode (optional)
                    <input maxLength={64} value={barcode} onChange={(e) => setBarcode(e.target.value.replace(/\s/g, ""))} placeholder="Scan or type the UPC/EAN" className={`mt-1 font-mono ${inputClass}`} />
                  </label>
                )}
              </div>
              <p className="text-xs text-slate-500">To put it on sale, create one under Discounts &amp; sales; the store shows the sale price automatically. Barcodes and SKUs let you scan it at the Register.</p>
            </div>
          </Card>

          <Card title="Options" description="Sizes, colors or anything else customers choose. Each combination gets its own stock and, if you like, its own price.">
            <div className="space-y-3">
              {options.map((o, i) => (
                <div key={i} className="grid gap-2 sm:grid-cols-[160px_1fr_auto]">
                  <input
                    aria-label="Option name"
                    required
                    maxLength={30}
                    value={o.name}
                    onChange={(e) => setOptions(options.map((x, j) => (j === i ? { ...x, name: e.target.value } : x)))}
                    placeholder={i === 0 ? "Size" : i === 1 ? "Color" : "Material"}
                    className={inputClass}
                  />
                  <input
                    aria-label="Choices, separated by commas"
                    required
                    value={o.values}
                    onChange={(e) => setOptions(options.map((x, j) => (j === i ? { ...x, values: e.target.value } : x)))}
                    placeholder={i === 0 ? "S, M, L, XL" : i === 1 ? "Blue, Red, Black" : "Cotton, Linen"}
                    className={inputClass}
                  />
                  <button type="button" onClick={() => setOptions(options.filter((_, j) => j !== i))} className="px-2 text-sm text-slate-400 hover:text-red-600">
                    Remove
                  </button>
                </div>
              ))}
              {options.length < MAX_OPTIONS && (
                <button
                  type="button"
                  onClick={() => setOptions([...options, { name: options.length === 0 ? "Size" : options.length === 1 ? "Color" : "", values: "" }])}
                  className="text-sm font-semibold text-indigo-600 hover:text-indigo-500"
                >
                  + Add {options.length === 0 ? "an option like size or color" : "another option"}
                </button>
              )}
            </div>

            {cleanOptions.length > 0 && combos.length > 0 && (
              <div className="mt-5 overflow-x-auto rounded-lg ring-1 ring-slate-200">
                <table className="w-full text-sm">
                  <thead className="bg-slate-50 text-left text-xs font-semibold text-slate-500">
                    <tr>
                      <th className="px-3 py-2">Sell</th>
                      <th className="px-3 py-2">Combination</th>
                      <th className="px-3 py-2">Price</th>
                      <th className="px-3 py-2">Stock</th>
                      <th className="px-3 py-2">Barcode / SKU</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {combos.slice(0, 100).map((values) => {
                      const v = variantFor(values);
                      return (
                        <tr key={keyOf(values)} className={v.on ? "" : "text-slate-400"}>
                          <td className="px-3 py-2">
                            <input type="checkbox" aria-label={`Sell ${keyOf(values)}`} checked={v.on} onChange={(e) => setVariant(values, { on: e.target.checked })} className="size-4" />
                          </td>
                          <td className="px-3 py-2 font-medium">{keyOf(values)}</td>
                          <td className="px-3 py-2">
                            <input
                              aria-label={`Price for ${keyOf(values)}`}
                              disabled={!v.on}
                              inputMode="decimal"
                              value={v.price}
                              onChange={(e) => setVariant(values, { price: e.target.value })}
                              placeholder={price || "Same"}
                              className="w-24 rounded-md border-0 px-2 py-1 ring-1 ring-slate-300 disabled:bg-slate-50"
                            />
                          </td>
                          <td className="px-3 py-2">
                            <input
                              aria-label={`Stock for ${keyOf(values)}`}
                              disabled={!v.on}
                              type="number"
                              min={0}
                              value={v.stock}
                              onChange={(e) => setVariant(values, { stock: e.target.value })}
                              placeholder="Unlimited"
                              className="w-24 rounded-md border-0 px-2 py-1 ring-1 ring-slate-300 disabled:bg-slate-50"
                            />
                          </td>
                          <td className="space-y-1 px-3 py-2">
                            <input aria-label={`Barcode for ${keyOf(values)}`} disabled={!v.on} maxLength={64} value={v.barcode} onChange={(e) => setVariant(values, { barcode: e.target.value.replace(/\s/g, "") })}
                              placeholder="Barcode" className="w-36 rounded-md border-0 px-2 py-1 font-mono text-xs ring-1 ring-slate-300 disabled:bg-slate-50" />
                            <input aria-label={`SKU for ${keyOf(values)}`} disabled={!v.on} maxLength={64} value={v.sku} onChange={(e) => setVariant(values, { sku: e.target.value })}
                              placeholder="SKU" className="block w-36 rounded-md border-0 px-2 py-1 text-xs ring-1 ring-slate-300 disabled:bg-slate-50" />
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
                {combos.length > 100 && <p className="px-3 py-2 text-xs text-amber-700">Up to 100 combinations per product.</p>}
              </div>
            )}
          </Card>

          {cleanOptions.length === 0 && (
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
          )}
        </div>

        <div className="space-y-6">
          <PhotosCard businessId={business.id} name={name} images={images} onChange={setImages} />
          <Card title="Where it's sold" description="One product, one stock count: sell it online, in store, or both.">
            <div className="space-y-3 text-sm text-slate-700">
              <label className="flex items-center gap-3"><input type="checkbox" checked={sellOnline} onChange={(e) => setSellOnline(e.target.checked)} className="size-4 rounded" /> 🌐 Online (on your website)</label>
              <label className="flex items-center gap-3"><input type="checkbox" checked={sellInStore} onChange={(e) => setSellInStore(e.target.checked)} className="size-4 rounded" /> 🏪 In store (at the Register)</label>
              <label className="flex items-center gap-3 border-t border-slate-100 pt-3"><input type="checkbox" checked={taxable} onChange={(e) => setTaxable(e.target.checked)} className="size-4 rounded" /> Charge sales tax on it</label>
              <label className="flex items-center gap-3"><input type="checkbox" checked={draft} onChange={(e) => setDraft(e.target.checked)} className="size-4 rounded" /> Hide everywhere for now (draft)</label>
            </div>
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

function PhotosCard({
  businessId,
  name,
  images,
  onChange,
}: {
  businessId: string;
  name: string;
  images: string[];
  onChange: (images: string[]) => void;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(0);
  const [error, setError] = useState<string>();
  const [link, setLink] = useState("");
  const [dragging, setDragging] = useState(false);
  const room = MAX_PHOTOS - images.length;

  async function upload(files: FileList | File[]) {
    const list = [...files].slice(0, room);
    if (!list.length) return;
    setError(undefined);
    setUploading(list.length);
    const added: string[] = [];
    for (const file of list) {
      try {
        added.push(await uploadPhoto(businessId, file));
      } catch (e) {
        setError(`${file.name}: ${(e as Error).message}`);
      }
      setUploading((n) => n - 1);
    }
    onChange([...images, ...added]);
  }

  const move = (from: number, to: number) => {
    const next = [...images];
    const [item] = next.splice(from, 1);
    next.splice(to, 0, item);
    onChange(next);
  };

  return (
    <Card title="Photos" description="The first photo is the main one.">
      {images.length > 0 && (
        <ul className="mb-4 grid grid-cols-3 gap-2">
          {images.map((src, i) => (
            <li key={src + i} className={`group relative ${i === 0 ? "col-span-3" : ""}`}>
              <ProductImage src={src} name={name || "?"} className="aspect-square w-full rounded-lg" />
              <div className="absolute inset-x-1 bottom-1 hidden justify-between gap-1 group-hover:flex group-focus-within:flex">
                {i > 0 ? (
                  <button type="button" onClick={() => move(i, 0)} className="rounded bg-white/90 px-1.5 py-0.5 text-xs font-medium shadow">
                    Make main
                  </button>
                ) : (
                  <span />
                )}
                <button type="button" onClick={() => onChange(images.filter((_, j) => j !== i))} className="rounded bg-white/90 px-1.5 py-0.5 text-xs font-medium text-red-600 shadow">
                  Remove
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}
      {room > 0 && (
        <>
          <div
            onDragOver={(e) => {
              e.preventDefault();
              setDragging(true);
            }}
            onDragLeave={() => setDragging(false)}
            onDrop={(e) => {
              e.preventDefault();
              setDragging(false);
              upload(e.dataTransfer.files);
            }}
            className={`flex flex-col items-center gap-2 rounded-lg border-2 border-dashed px-4 py-6 text-center text-sm ${
              dragging ? "border-indigo-500 bg-indigo-50" : "border-slate-300"
            }`}
          >
            <p className="text-slate-500">{uploading > 0 ? `Uploading ${uploading}…` : "Drag photos here, or"}</p>
            <button type="button" onClick={() => input.current?.click()} disabled={uploading > 0} className="font-semibold text-indigo-600 hover:text-indigo-500">
              Choose photos
            </button>
            <input
              ref={input}
              type="file"
              accept="image/jpeg,image/png,image/webp,image/gif"
              multiple
              hidden
              onChange={(e) => {
                if (e.target.files) upload(e.target.files);
                e.target.value = "";
              }}
            />
            <p className="text-xs text-slate-400">JPEG, PNG, WebP or GIF, up to 10 MB · {room} more</p>
          </div>
          <div className="mt-3 flex gap-2">
            <input type="url" value={link} onChange={(e) => setLink(e.target.value)} placeholder="Or paste an image link" aria-label="Image link" className={`min-w-0 flex-1 ${inputClass}`} />
            <button
              type="button"
              disabled={!/^https?:\/\/\S+$/.test(link.trim())}
              onClick={() => {
                onChange([...images, link.trim()]);
                setLink("");
              }}
              className="rounded-lg px-3 text-sm font-semibold ring-1 ring-slate-300 hover:bg-slate-50 disabled:text-slate-300"
            >
              Add
            </button>
          </div>
        </>
      )}
      <div className="mt-3">
        <ErrorNote>{error}</ErrorNote>
      </div>
    </Card>
  );
}
