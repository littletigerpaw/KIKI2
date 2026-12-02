import { headers } from "next/headers";
import type { ReactNode } from "react";
import { StoreFrame, StoreNotFound } from "@/components/store-frame";
import { loadBusiness, storeBase, toHost } from "@/lib/store";
import type { PublicBusiness } from "@/lib/types";

export interface StoreContext {
  business: PublicBusiness;
  host: string;
  /** Prefix for links inside the store ("" on its own address, "/sites/<slug>" otherwise). */
  base: string;
}

/** Loads the store for this address and draws its header and footer around the page. */
export async function StoreShell({
  hostParam,
  children,
}: {
  hostParam: string;
  children: (store: StoreContext) => ReactNode | Promise<ReactNode>;
}) {
  const host = toHost(hostParam);
  const [business, requestHeaders] = await Promise.all([loadBusiness(host), headers()]);
  if (!business) return <StoreNotFound host={host} />;
  const store = { business, host, base: storeBase(requestHeaders.get("host"), hostParam) };
  return (
    <StoreFrame business={business} base={store.base}>
      {await children(store)}
    </StoreFrame>
  );
}

export async function storeTitle(hostParam: string, page?: string) {
  const business = await loadBusiness(toHost(hostParam));
  if (!business) return { title: { absolute: "Site not found" } };
  return { title: { absolute: page ? `${page} · ${business.name}` : business.name } };
}
