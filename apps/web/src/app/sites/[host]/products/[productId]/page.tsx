import { Suspense } from "react";
import Link from "next/link";
import { ReviewsSection } from "@/components/reviews/reviews-section";
import { BuyBox } from "@/components/shop/add-to-cart";
import { Gallery } from "@/components/shop/gallery";
import { JsonLd } from "@/components/json-ld";
import { StoreShell } from "@/components/store-shell";
import { productLd, storeMetadata } from "@/lib/seo";
import { loadBusiness, loadProduct, toHost } from "@/lib/store";

type Props = PageProps<"/sites/[host]/products/[productId]">;

export async function generateMetadata({ params }: Props) {
  const { host, productId } = await params;
  const [business, product] = await Promise.all([loadBusiness(toHost(host)), loadProduct(toHost(host), productId)]);
  if (!business || !product) return { title: { absolute: "Not found" }, robots: { index: false } };
  return storeMetadata(business, { page: product.name, path: `/products/${productId}`, description: product.description, image: product.images[0], type: "article" });
}

async function Content({ params, searchParams }: Props) {
  const { host: hostParam, productId } = await params;
  const { variant } = await searchParams;
  return (
    <StoreShell hostParam={hostParam}>
      {async ({ business, host, base }) => {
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
            <JsonLd data={productLd(business, product, `/products/${productId}`)} />
            <Gallery images={product.images} name={product.name} />
            <div>
              <Link href={`${base}/products`} className="text-sm text-slate-500 hover:text-slate-800">
                ← Shop{product.category ? ` / ${product.category}` : ""}
              </Link>
              <h1 className="mt-3 text-3xl font-bold text-slate-900">{product.name}</h1>
              <div className="mt-4">
                <BuyBox product={product} host={host} base={base} initialVariant={typeof variant === "string" ? variant : undefined} />
              </div>
              {product.description && (
                <p className="mt-8 leading-relaxed whitespace-pre-line text-slate-600">{product.description}</p>
              )}
              {business.has_reviews && <div className="mt-10"><ReviewsSection host={host} kind="product" id={product.id} storeName={business.name} /></div>}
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
