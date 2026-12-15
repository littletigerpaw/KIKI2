import { Suspense } from "react";
import { notFound, permanentRedirect } from "next/navigation";
import { headers } from "next/headers";
import { SiteRenderer, abEndpoint, hasLiveBlocks, messagesEndpoint, splitLanguage } from "@/components/site-renderer";
import { LiveBlock } from "@/components/studio/live-block";
import { ActionBar, StoreHome } from "@/components/shop/store-home";
import { JsonLd } from "@/components/json-ld";
import { StoreShell, storeTitle } from "@/components/store-shell";
import { StoreMenuExtras } from "@/components/store-frame";
import { businessLd } from "@/lib/seo";
import { loadReviews, loadSite, storeBase, toHost } from "@/lib/store";
import { unlockToken } from "@/lib/page-locks";
import { consentKey } from "@/lib/consent-key";
import { LockScreen } from "@/components/lock-screen";
import { matchItemPage, notFoundPage, parseDocument, resolveRedirect, translateDoc } from "@kiki-studio/schema";
import type { PublicSite } from "@/lib/types";

type Props = PageProps<"/sites/[host]/[[...path]]">;

// Visitors' pages: Next checks in development that navigating to them shows something straight away
export const instant = true;

/**
 * An address that isn't one of the site's pages (or an item's page): a redirect the owner set up (or Studio added
 * when a page moved) sends the visitor on; otherwise the owner's Not found page, or a plain "not found".
 */
async function whenMissing(site: PublicSite | null, designPath: string, lang: string | null, hostParam: string):
  Promise<null | { notFoundPath: string }> {
  if (!site || designPath === "/" || site.design.pages.some((p) => p.path === designPath)) return null;
  const parsed = parseDocument(site.design);
  if (!parsed.success) notFound();
  if (matchItemPage(parsed.data, designPath)) return null;
  const to = resolveRedirect(parsed.data, designPath);
  if (to) {
    if (/^https?:\/\//i.test(to)) permanentRedirect(to);
    const base = storeBase((await headers()).get("host"), hostParam);
    permanentRedirect(`${base}${lang ? `/${lang}` : ""}${to === "/" ? "" : to}` || "/");
  }
  const page = notFoundPage(parsed.data);
  if (page) return { notFoundPath: page.path };
  notFound();
}


export async function generateMetadata({ params }: Props) {
  const { host, path } = await params;
  // The page's own search and sharing settings from KIKI Studio, if the owner set them (in the page's language)
  const site = await loadSite(toHost(host));
  const { lang, path: designPath } = splitLanguage(site?.design, path);
  let page = site?.design.pages.find((p) => p.path === designPath);
  const words = lang && page ? site?.design.translations?.[lang]?.pages?.[page.id] : undefined;
  let seo = page?.seo;
  // An address that isn't one of the site's pages (or an item's page): a redirect, the owner's Not found page, or
  // "not found". Decided here too, before anything streams, so search engines get a real redirect or 404 status.
  const missing = await whenMissing(site, designPath, lang, host);
  if (missing) return { title: "Not found", robots: { index: false, follow: true } };
  // An item page: its title, description and picture come from the item
  if (!page && site) {
    const parsed = parseDocument(site.design);
    const hit = parsed.success ? matchItemPage(translateDoc(parsed.data, lang), designPath) : null;
    if (hit) {
      const f = (t: string) => hit.collection.fields.find((x) => x.type === t)?.key;
      const v = (k?: string) => (k ? hit.item.values[k] ?? "" : "");
      page = hit.page;
      seo = { title: v(f("text")) ? `${v(f("text"))} · ${site.business_name}` : undefined, description: v(f("longtext")).slice(0, 160) || undefined, image: v(f("image")) || undefined };
    }
  }
  const ownPath = path?.length ? `/${path.join("/")}` : "";
  const meta = await storeTitle(host, undefined, { path: ownPath, title: words?.title || seo?.title, description: words?.description || seo?.description, image: seo?.image });
  // Tell search engines about the same page in the site's other languages
  const languages = site?.design.languages;
  // Pages the owner hid from search engines
  const hidden = (page?.seo && "noindex" in page.seo && page.seo.noindex) || (!!page && page.id === (site?.design as { notFoundPage?: string } | undefined)?.notFoundPage);
  if (hidden) Object.assign(meta, { robots: { index: false, follow: true } });
  if (!languages?.others.length || !page || !("alternates" in meta)) return meta;
  const origin = String(meta.alternates?.canonical ?? "").slice(0, -ownPath.length || undefined);
  const at = (code: string) => `${origin}${code === languages.main ? "" : `/${code}`}${designPath === "/" ? "" : designPath}`;
  return {
    ...meta,
    alternates: { ...meta.alternates, languages: Object.fromEntries([[languages.main, at(languages.main)], ...languages.others.map((c) => [c, at(c)]), ["x-default", at(languages.main)]]) },
  };
}

async function Storefront({ params }: Props) {
  const { host: hostParam, path: segments } = await params;
  // "/fr/about" is the About page in French when the site has French
  const published = await loadSite(toHost(hostParam));
  const { lang, path: designPath } = splitLanguage(published?.design, segments);
  const isHome = designPath === "/";
  // Not one of the site's pages (or an item's page): a redirect, the owner's Not found page, or "not found"
  const missing = await whenMissing(published, designPath, lang, hostParam);
  // A password-protected page: its blocks come only with the visitor's unlock token (from entering the password)
  const lockedPage = published?.design.pages.find((p) => p.path === designPath && published.locked?.includes(p.id));
  let unlocked = published;
  if (lockedPage) {
    const token = await unlockToken(lockedPage.id);
    unlocked = token ? await loadSite(toHost(hostParam), [token]) : null;
    if (unlocked?.locked?.includes(lockedPage.id)) unlocked = null;
  }
  return (
    <StoreShell hostParam={hostParam} designPath={designPath}>
      {async ({ business, host, base, site: shellSite }) => {
        if (lockedPage && !unlocked) {
          const words = lang ? published?.design.translations?.[lang]?.pages?.[lockedPage.id] : undefined;
          return <LockScreen host={hostParam} pageId={lockedPage.id} back={`${base}/${(segments ?? []).join("/")}`} name={words?.name || lockedPage.name} hint={lockedPage.lock?.hint} />;
        }
        const site = lockedPage ? unlocked : shellSite;
        const pagePath = missing?.notFoundPath ?? designPath;
        const ownLayout = !!site && hasLiveBlocks(site.design, pagePath); // they placed live blocks themselves
        return (
          <>
            {site ? (
              <SiteRenderer design={site.design} path={pagePath} base={base} lang={lang} abUrl={abEndpoint(host)} consentKey={consentKey(business.hostname)} menuExtras={<StoreMenuExtras business={business} base={base} />} formEndpoint={messagesEndpoint(host)}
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
