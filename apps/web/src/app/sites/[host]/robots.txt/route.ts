import { storeOrigin } from "@/lib/seo";
import { loadBusiness, toHost } from "@/lib/store";

// Search engines may crawl the store, but not private pages (accounts, checkout, tickets, links
// sent by email) or the staff side; the sitemap lists what to find.
const PRIVATE = ["/account", "/cart", "/checkout", "/menu/checkout", "/pay/", "/order/", "/ticket/", "/rental/", "/member/", "/waiver/",
  "/review/", "/waitlist/", "/unsubscribe/", "/doc/", "/form/", "/staff", "/dashboard", "/register/", "/display"];

export async function GET(_: Request, { params }: { params: Promise<{ host: string }> }) {
  const b = await loadBusiness(toHost((await params).host));
  if (!b) return new Response("User-agent: *\nDisallow: /\n", { headers: { "Content-Type": "text/plain" } });
  const body = ["User-agent: *", "Allow: /", ...PRIVATE.map((p) => `Disallow: ${p}`), "", `Sitemap: ${storeOrigin(b.hostname)}/sitemap.xml`, ""].join("\n");
  return new Response(body, { headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "public, max-age=3600" } });
}
