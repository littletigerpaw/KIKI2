"use client";

import Link from "next/link";
import { useState } from "react";
import { useBusiness } from "@/components/business-context";
import { ModulePage } from "@/components/hours/hours-rules";
import { ProductImage } from "@/components/shop/price";
import { ErrorNote, Loading } from "@/components/ui";
import { money } from "@/lib/money";
import type { Product } from "@/lib/types";
import { useApi } from "@/lib/use-api";
import { useWorkspace } from "@/lib/workspace";

export default function ProductsPage() {
  return (
    <ModulePage module="products" label="Products">
      <Products />
    </ModulePage>
  );
}

function Products() {
  const { business } = useBusiness();
  const { data: products, error } = useApi<Product[]>(`/businesses/${business.id}/products`);
  const canEdit = business.role !== "staff";
  const root = `/dashboard/${business.id}/products`;
  const { current } = useWorkspace(business);
  const [where, setWhere] = useState<"all" | "online" | "in_store">(current ?? "all");

  if (error) return <ErrorNote>{error}</ErrorNote>;
  if (!products) return <Loading />;
  const shown = products.filter((p) => where === "all" || (where === "online" ? p.sell_online !== false : p.sell_in_store !== false));

  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="flex gap-1 rounded-lg bg-slate-100 p-1 text-xs font-semibold">
            {([["all", "All"], ["online", "🌐 Online"], ["in_store", "🏪 In store"]] as const).map(([v, label]) => (
              <button key={v} onClick={() => setWhere(v)} className={`rounded-md px-3 py-1 ${where === v ? "bg-white shadow-sm" : "text-slate-500"}`}>{label}</button>
            ))}
          </div>
          <p className="text-sm text-slate-500">{shown.length} {shown.length === 1 ? "product" : "products"}</p>
        </div>
        {canEdit && (
          <Link href={`${root}/new`} className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-500">
            Add product
          </Link>
        )}
      </div>
      {products.length === 0 ? (
        <div className="mt-6 rounded-xl bg-white px-6 py-16 text-center shadow-sm ring-1 ring-slate-200">
          <p className="text-4xl">🛍️</p>
          <p className="mt-4 font-semibold text-slate-900">Add your first product</p>
          <p className="mt-1 text-sm text-slate-500">It appears on your store as soon as you save it.</p>
        </div>
      ) : (
        <div className="mt-4 overflow-hidden rounded-xl bg-white shadow-sm ring-1 ring-slate-200">
          <table className="w-full text-sm">
            <thead className="bg-slate-50 text-left text-xs font-semibold tracking-wide text-slate-500 uppercase">
              <tr>
                <th className="px-4 py-3">Product</th>
                <th className="px-4 py-3">Price</th>
                <th className="hidden px-4 py-3 sm:table-cell">Stock</th>
                <th className="px-4 py-3">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {shown.map((p) => (
                <tr key={p.id} className="hover:bg-slate-50">
                  <td className="px-4 py-3">
                    <Link href={`${root}/${p.id}`} className="flex items-center gap-3">
                      <ProductImage src={p.images[0] ?? null} name={p.name} className="size-10 shrink-0 rounded-md text-base" />
                      <span>
                        <span className="block font-medium text-slate-900">{p.name}</span>
                        <span className="block text-xs text-slate-500">
                          {[p.category, p.variants.length ? `${p.variants.length} options` : null].filter(Boolean).join(" · ")}
                        </span>
                      </span>
                    </Link>
                  </td>
                  <td className="px-4 py-3 text-slate-700">{money(p.price_cents)}</td>
                  <td className="hidden px-4 py-3 sm:table-cell">
                    <Stock stock={totalStock(p)} />{(p.waiting ?? 0) > 0 && <span className="ml-2 rounded-full bg-amber-50 px-2 py-0.5 text-xs font-semibold text-amber-800 ring-1 ring-amber-200" title="Shoppers waiting to be emailed when it's back">{p.waiting} waiting</span>}
                  </td>
                  <td className="px-4 py-3">
                    <span
                      className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${
                        p.status === "active" ? "bg-green-50 text-green-700" : "bg-slate-100 text-slate-600"
                      }`}
                    >
                      {p.status === "active" ? "On sale" : "Draft"}
                    </span>
                    <span className="ml-2 text-xs" title="Where it's sold">{p.sell_online !== false ? "🌐" : ""}{p.sell_in_store !== false ? "🏪" : ""}</span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

/** All the stock across a product's combinations (null = some of it is unlimited). */
function totalStock(p: Product): number | null {
  if (!p.variants.length) return p.stock;
  if (p.variants.some((v) => v.stock === null)) return null;
  return p.variants.reduce((n, v) => n + (v.stock ?? 0), 0);
}

function Stock({ stock }: { stock: number | null }) {
  if (stock === null) return <span className="text-slate-400">Unlimited</span>;
  if (stock === 0) return <span className="font-medium text-red-600">Sold out</span>;
  return <span className={stock <= 5 ? "font-medium text-amber-600" : "text-slate-700"}>{stock} left</span>;
}
