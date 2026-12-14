import { Suspense } from "react";
import { SiteRenderer, hasLiveBlocks, messagesEndpoint } from "@/components/site-renderer";
import { LiveBlock } from "@/components/studio/live-block";
import { ActionBar, StoreHome } from "@/components/shop/store-home";
import { JsonLd } from "@/components/json-ld";
import { StoreShell, storeTitle } from "@/components/store-shell";
import { StoreMenuExtras } from "@/components/store-frame";
import { businessLd } from "@/lib/seo";
import { loadReviews, loadSite, toHost } from "@/lib/store";

type Props = PageProps<"/sites/[host]/[[...path]]">;


export async function generateMetadata({ params }: Props) {
  const { host, path } = await params;
  const pagePath = path?.length ? `/${path.join("/")}` : "";
  // The page's own search and sharing settings from KIKI Studio, if the owner set them
  const site = await loadSite(toHost(host));
  const seo = site?.design.pages.find((p) => p.path === (pagePath || "/"))?.seo;
  return storeTitle(host, undefined, { path: pagePath, title: seo?.title, description: seo?.description, image: seo?.image });
}

async function Storefront({ params }: Props) {
  const { host: hostParam, path } = await params;
  const isHome = !path || path.length === 0;
  return (
    <StoreShell hostParam={hostParam} designPath={"/" + (path ?? []).join("/")}>
      {async ({ business, host, base, site }) => {
        const pagePath = "/" + (path ?? []).join("/");
        const ownLayout = !!site && hasLiveBlocks(site.design, pagePath); // they placed live blocks themselves
        return (
          <>
            {site ? (
              <SiteRenderer design={site.design} path={pagePath} base={base} menuExtras={<StoreMenuExtras business={business} base={base} />} formEndpoint={messagesEndpoint(host)}
                renderPlugin={(node) => <LiveBlock kind={node.props.kind} settings={node.props.settings} business={business} host={host} base={base} />} />
            ) : (
              <div className="flex flex-col items-center gap-2 px-6 pt-32 pb-12 text-center">
                <h1 className="text-4xl font-bold tracking-tight text-slate-900">{business.name}</h1>
                {!isHome && <p className="text-slate-500">Our website is coming soon.</p>}
              </div>
            )}
            {isHome && (
              <>
                <JsonLd data={businessLd(business, business.has_reviews ? await loadReviews(host) : null)} />
                {!ownLayout && (
                  <>
                    <ActionBar business={business} base={base} />
                    <StoreHome business={business} host={host} base={base} />
                  </>
                )}
              </>
            )}
          </>
        );
      }}
    </StoreShell>
  );
}

export default function Page(props: Props) {
  return (
    <Suspense>
      <Storefront {...props} />
    </Suspense>
  );
}
