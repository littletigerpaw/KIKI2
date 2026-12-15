import { storeOrigin } from "@/lib/seo";
import { itemPath, parseDocument } from "@kiki-studio/schema";
import { loadBusiness, loadSite, loadEvents, loadListings, loadPosts, loadProducts, loadRentalItems, loadServices, loadTours, toHost } from "@/lib/store";

// A store's sitemap for search engines: its public pages and everything it sells.
export async function GET(_: Request, { params }: { params: Promise<{ host: string }> }) {
  const host = toHost((await params).host);
  const b = await loadBusiness(host);
  if (!b) return new Response("Not found", { status: 404 });
  const [products, events, tours, listings, rentals, services, news, site] = await Promise.all([
    b.sells_online ? loadProducts(host) : null,
    b.has_events ? loadEvents(host) : null,
    b.has_tours ? loadTours(host) : null,
    b.has_listings ? loadListings(host, "") : null,
    b.has_rentals ? loadRentalItems(host) : null,
    b.takes_bookings ? loadServices(host) : null,
    loadPosts(host, 50),
    loadSite(host),
  ]);
  // The site's own pages (KIKI Studio), in each of its languages
  const design = site?.design;
  const parsed = design ? parseDocument(design) : null;
  const itemPaths = parsed?.success
    ? (parsed.data.collections ?? []).flatMap((c) => c.items.map((it) => itemPath(parsed.data, c, it.id)).filter((x): x is string => !!x))
    : [];
  const own = [...(design?.pages ?? []).filter((p) => !p.path.endsWith("/:item") && !(p.seo as { noindex?: boolean } | undefined)?.noindex && p.id !== (design as { notFoundPage?: string } | undefined)?.notFoundPage).map((p) => (p.path === "/" ? "" : p.path)).filter((p) => p !== ""), ...itemPaths];
  const langs = design?.languages?.others ?? [];
  const designPaths = [...own, ...langs.flatMap((code) => [`/${code}`, ...own.map((p) => `/${code}${p}`)])];
  const pages: [boolean, string][] = [
    [true, ""], [b.sells_online, "/products"], [b.takes_orders, "/menu"], [b.takes_reservations, "/reserve"], [b.has_schedule, "/schedule"],
    [b.takes_bookings, "/book"], [b.takes_bookings, "/team"], [b.has_events, "/events"], [b.has_tours, "/tours"], [b.has_rentals, "/rentals"],
    [b.has_listings, "/listings"], [b.has_memberships, "/memberships"], [b.has_packs, "/packs"], [b.has_gift_cards, "/gift-cards"], [b.has_reviews, "/reviews"],
  ];
  const paths = [...new Set([
    ...pages.filter(([on]) => on).map(([, p]) => p),
    ...designPaths,
    ...(products ?? []).map((p) => `/products/${p.id}`),
    ...(events ?? []).map((e) => `/events/${e.id}`),
    ...(tours ?? []).map((t) => `/tours/${t.id}`),
    ...(listings ?? []).map((p) => `/listings/${p.id}`),
    ...(rentals ?? []).map((i) => `/rentals/${i.id}`),
    ...(services ?? []).map((s) => `/book/${s.id}`),
    ...(news?.posts.length ? ["/news", ...news.posts.map((p) => `/news/${p.slug}`)] : []),
  ])];
  const origin = storeOrigin(b.hostname);
  const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;");
  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${paths.map((p) => `  <url><loc>${esc(origin + p)}</loc></url>`).join("\n")}
</urlset>
`;
  return new Response(xml, { headers: { "Content-Type": "application/xml; charset=utf-8", "Cache-Control": "public, max-age=3600" } });
}
