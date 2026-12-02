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
                      <ProductImage src={p.image_url} name={p.name} className="size-10 shrink-0 rounded-md text-base" />
                      <span>
                        <span className="block font-medium text-slate-900">{p.name}</span>
                        {p.category && <span className="block text-xs text-slate-500">{p.category}</span>}
                      </span>
                    </Link>
                  </td>
                  <td className="px-4 py-3 text-slate-700">{money(p.price_cents)}</td>
                  <td className="hidden px-4 py-3 sm:table-cell">
                    {p.stock === null ? (
                      <span className="text-slate-400">Unlimited</span>
                    ) : p.stock === 0 ? (
                      <span className="font-medium text-red-600">Sold out</span>
                    ) : (
                      <span className={p.stock <= 5 ? "font-medium text-amber-600" : "text-slate-700"}>{p.stock} left</span>
                    )}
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
