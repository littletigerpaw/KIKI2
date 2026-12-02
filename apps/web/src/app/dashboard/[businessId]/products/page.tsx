"use client";

import Link from "next/link";
import { useBusiness } from "@/components/business-context";
import { ProductImage } from "@/components/shop/price";
import { ErrorNote, Loading } from "@/components/ui";
import { money } from "@/lib/money";
import type { Product } from "@/lib/types";
import { useApi } from "@/lib/use-api";

export default function ProductsPage() {
  const { business } = useBusiness();
  const { data: products, error } = useApi<Product[]>(`/businesses/${business.id}/products`);
  const canEdit = business.role !== "staff";
  const root = `/dashboard/${business.id}/products`;

  if (error) return <ErrorNote>{error}</ErrorNote>;
  if (!products) return <Loading />;

  return (
    <div>
      <div className="flex items-center justify-between">
        <p className="text-sm text-slate-500">
          {products.length} {products.length === 1 ? "product" : "products"}
        </p>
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
              {products.map((p) => (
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
                    <Stock stock={totalStock(p)} />
                  </td>
                  <td className="px-4 py-3">
                    <span
                      className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${
                        p.status === "active" ? "bg-green-50 text-green-700" : "bg-slate-100 text-slate-600"
                      }`}
                    >
                      {p.status === "active" ? "On sale" : "Draft"}
                    </span>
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
