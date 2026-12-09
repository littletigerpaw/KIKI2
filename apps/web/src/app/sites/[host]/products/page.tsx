import { Suspense } from "react";
import { ProductGrid } from "@/components/shop/product-grid";
import { StoreShell, storeTitle } from "@/components/store-shell";
import { loadProducts } from "@/lib/store";

type Props = PageProps<"/sites/[host]/products">;

export async function generateMetadata({ params }: Props) {
  return storeTitle((await params).host, "Shop", { path: "/products" });
}

async function Content({ params, searchParams }: Props) {
  const { host: hostParam } = await params;
  const { category } = await searchParams;
  const chosen = typeof category === "string" ? category : null;
  return (
    <StoreShell hostParam={hostParam}>
      {async ({ business, host, base }) => {
        if (!business.sells_online) {
          return <p className="py-24 text-center text-slate-500">{business.name} doesn&apos;t sell online yet.</p>;
        }
        const products = (await loadProducts(host)) ?? [];
        const categories = [...new Set(products.map((p) => p.category).filter((c): c is string => !!c))].sort();
        const shown = chosen ? products.filter((p) => p.category === chosen) : products;
        const pill = (label: string, href: string, on: boolean) => (
          <a
            key={label}
            href={href}
            className={`rounded-full px-3 py-1 text-sm ${on ? "bg-slate-900 text-white" : "bg-slate-100 text-slate-700 hover:bg-slate-200"}`}
          >
            {label}
          </a>
        );
        return (
          <div className="mx-auto max-w-6xl px-6 py-12">
            <h1 className="text-3xl font-bold text-slate-900">Shop</h1>
            {categories.length > 0 && (
              <nav className="mt-6 flex flex-wrap gap-2">
                {pill("All", `${base}/products`, !chosen)}
                {categories.map((c) => pill(c, `${base}/products?category=${encodeURIComponent(c)}`, c === chosen))}
              </nav>
            )}
            <div className="mt-8">
              <ProductGrid products={shown} base={base} />
            </div>
          </div>
        );
      }}
    </StoreShell>
  );
}

export default function Page(props: Props) {
  return (
    <Suspense>
      <Content {...props} />
    </Suspense>
  );
}
