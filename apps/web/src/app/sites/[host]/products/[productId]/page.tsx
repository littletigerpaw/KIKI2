import { Suspense } from "react";
import Link from "next/link";
import { AddToCart } from "@/components/shop/add-to-cart";
import { Price, ProductImage } from "@/components/shop/price";
import { StoreShell } from "@/components/store-shell";
import { loadBusiness, loadProduct, toHost } from "@/lib/store";

type Props = PageProps<"/sites/[host]/products/[productId]">;

export async function generateMetadata({ params }: Props) {
  const { host, productId } = await params;
  const [business, product] = await Promise.all([loadBusiness(toHost(host)), loadProduct(toHost(host), productId)]);
  return { title: { absolute: product && business ? `${product.name} · ${business.name}` : "Not found" } };
}

async function Content({ params }: Props) {
  const { host: hostParam, productId } = await params;
  return (
    <StoreShell hostParam={hostParam}>
      {async ({ host, base }) => {
        const product = await loadProduct(host, productId);
        if (!product) {
          return (
            <div className="py-24 text-center">
              <p className="text-slate-500">This product isn&apos;t available.</p>
              <Link href={`${base}/products`} className="mt-4 inline-block font-semibold text-[var(--store)]">
                Back to shop
              </Link>
            </div>
          );
        }
        return (
          <div className="mx-auto grid max-w-6xl gap-10 px-6 py-12 md:grid-cols-2">
            <ProductImage src={product.image_url} name={product.name} className="aspect-square w-full rounded-2xl" />
            <div>
              <Link href={`${base}/products`} className="text-sm text-slate-500 hover:text-slate-800">
                ← Shop{product.category ? ` / ${product.category}` : ""}
              </Link>
              <h1 className="mt-3 text-3xl font-bold text-slate-900">{product.name}</h1>
              <div className="mt-4">
                <Price cents={product.price_cents} saleCents={product.sale_price_cents} large />
              </div>
              {product.sale_name && <p className="mt-1 text-sm font-medium text-red-600">{product.sale_name}</p>}
              {product.description && (
                <p className="mt-6 leading-relaxed whitespace-pre-line text-slate-600">{product.description}</p>
              )}
              <div className="mt-8">
                <AddToCart host={host} base={base} productId={product.id} inStock={product.in_stock} />
              </div>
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
