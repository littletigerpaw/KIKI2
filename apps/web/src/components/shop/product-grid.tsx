import Link from "next/link";
import { Price, ProductImage } from "@/components/shop/price";
import type { PublicProduct } from "@/lib/types";

export function ProductGrid({ products, base }: { products: PublicProduct[]; base: string }) {
  if (products.length === 0) {
    return <p className="py-16 text-center text-slate-500">New products are coming soon.</p>;
  }
  return (
    <ul className="grid grid-cols-2 gap-x-6 gap-y-10 md:grid-cols-3 lg:grid-cols-4">
      {products.map((p) => (
        <li key={p.id}>
          <Link href={`${base}/products/${p.id}`} className="group block">
            <div className="relative overflow-hidden rounded-xl">
              <ProductImage src={p.image_url} name={p.name} className="aspect-square w-full transition group-hover:scale-105" />
              {p.sale_price_cents != null && (
                <span className="absolute top-2 left-2 rounded-full bg-red-600 px-2 py-0.5 text-xs font-semibold text-white">
                  Sale
                </span>
              )}
              {!p.in_stock && (
                <span className="absolute top-2 right-2 rounded-full bg-slate-900/80 px-2 py-0.5 text-xs font-semibold text-white">
                  Sold out
                </span>
              )}
            </div>
            <p className="mt-3 text-sm font-medium text-slate-800">{p.name}</p>
            <div className="mt-1 flex items-baseline">
              {p.price_varies && <span className="mr-1 text-xs text-slate-500">From</span>}
              <span className="inline-block">
                <Price cents={p.price_cents} saleCents={p.sale_price_cents} />
              </span>
            </div>
          </Link>
        </li>
      ))}
    </ul>
  );
}
