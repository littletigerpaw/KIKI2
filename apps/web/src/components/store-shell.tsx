import { headers } from "next/headers";
import type { ReactNode } from "react";
import { consentKey } from "@/lib/consent-key";
import { SiteFooter, SiteMenu, hasSharedFooter, messagesEndpoint, pageMenu } from "@/components/site-renderer";
import { StoreFrame, StoreMenuExtras, StoreNotFound } from "@/components/store-frame";
import { storeMetadata, type PageSeo } from "@/lib/seo";
import { appIconUrl, loadBusiness, loadSite, storeBase, toHost } from "@/lib/store";
import type { PublicBusiness, PublicSite } from "@/lib/types";

export interface StoreContext {
  business: PublicBusiness;
  host: string;
  /** Prefix for links inside the store ("" on its own address, "/sites/<slug>" otherwise). */
  base: string;
  /** The published KIKI Studio site, if any. */
  site: PublicSite | null;
}

/** Loads the store for this address and draws its header and footer around the page. */
export async function StoreShell({
  hostParam,
  designPath,
  children,
}: {
  hostParam: string;
  /** On pages that draw a KIKI Studio design page: its path (if it has its own menu, the header steps aside). */
  designPath?: string;
  children: (store: StoreContext) => ReactNode | Promise<ReactNode>;
}) {
  const host = toHost(hostParam);
  const [business, site, requestHeaders] = await Promise.all([loadBusiness(host), loadSite(host), headers()]);
  if (!business) return <StoreNotFound host={host} />;
  const store = { business, host, base: storeBase(requestHeaders.get("host"), hostParam), site };
  // The site's own menu is the header everywhere; a design page with its own menu draws it itself.
  const homeMenu = site ? pageMenu(site.design, "/") : null;
  const header = designPath !== undefined && site && pageMenu(site.design, designPath) ? null
    : site && homeMenu ? <SiteMenu design={site.design} menuId={homeMenu} base={store.base} audio={designPath === undefined}
        extras={<StoreMenuExtras business={business} base={store.base} />} />
    : undefined;
  return (
    <StoreFrame business={business} base={store.base} header={header}
      footer={site && hasSharedFooter(site.design)
        // The site's own footer replaces KIKI's standard one: drawn here on KIKI's pages, by the design on its own pages
        ? (designPath === undefined ? <SiteFooter design={site.design} base={store.base} formEndpoint={messagesEndpoint(host)} consentKey={business ? consentKey(business.hostname) : undefined} /> : <></>) : undefined}>
      {await children(store)}
    </StoreFrame>
  );
}

/** A store page's title, description, link preview and search settings (see lib/seo). */
export async function storeTitle(hostParam: string, page?: string, seo: Omit<PageSeo, "page"> = {}) {
  const [business, requestHeaders] = await Promise.all([loadBusiness(toHost(hostParam)), headers()]);
  if (!business) return { title: { absolute: "Site not found" }, robots: { index: false } };
  // Every store is an installable app (see /app): its manifest and home-screen icon
  const base = storeBase(requestHeaders.get("host"), hostParam);
  return {
    ...storeMetadata(business, { ...seo, page }),
    manifest: `${base}/manifest.webmanifest`,
    icons: { apple: appIconUrl(business, base, 180) },
    appleWebApp: { capable: true, title: business.app_name || business.name, statusBarStyle: "default" as const },
  };
}
