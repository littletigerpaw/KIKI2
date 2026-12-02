import { Suspense } from "react";
import type { Metadata } from "next";
import { headers } from "next/headers";
import { SiteRenderer } from "@/components/site-renderer";
import { StoreFrame, StoreNotFound } from "@/components/store-frame";
import { API_URL } from "@/lib/config";
import { loadBusiness, storeBase, toHost } from "@/lib/store";
import type { PublicSite } from "@/lib/types";

type Props = PageProps<"/sites/[host]/[[...path]]">;

async function loadSite(host: string): Promise<PublicSite | null> {
  try {
    const res = await fetch(`${API_URL}/public/site?host=${encodeURIComponent(host)}`, { cache: "no-store" });
    return res.ok ? res.json() : null;
  } catch {
    return null;
  }
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const business = await loadBusiness(toHost((await params).host));
  return { title: { absolute: business?.name ?? "Site not found" } };
}

async function Storefront({ params }: Props) {
  const { host: hostParam, path } = await params;
  const host = toHost(hostParam);
  const [business, site, requestHeaders] = await Promise.all([loadBusiness(host), loadSite(host), headers()]);
  if (!business) return <StoreNotFound host={host} />;

  const base = storeBase(requestHeaders.get("host"), hostParam);
  return (
    <StoreFrame name={business.name} color={business.primary_color} base={base}>
      {site ? (
        <SiteRenderer design={site.design} path={"/" + (path ?? []).join("/")} />
      ) : (
        <div className="flex flex-col items-center gap-2 px-6 py-32 text-center">
          <h1 className="text-3xl font-bold text-slate-900">{business.name}</h1>
          <p className="text-slate-500">Our website is coming soon.</p>
        </div>
      )}
    </StoreFrame>
  );
}

export default function Page(props: Props) {
  return (
    <Suspense>
      <Storefront {...props} />
    </Suspense>
  );
}
