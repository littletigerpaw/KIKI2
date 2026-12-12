import { appIconUrl, loadBusiness, storeBase, toHost } from "@/lib/store";

// The store's app manifest: installing the site puts it on the phone or computer like an app (its own icon,
// full screen, its colors). Free for every KIKI store, on iPhone, Android, Mac and Windows.
export async function GET(request: Request, { params }: { params: Promise<{ host: string }> }) {
  const hostParam = (await params).host;
  const b = await loadBusiness(toHost(hostParam));
  if (!b) return new Response("Not found", { status: 404 });
  const base = storeBase(request.headers.get("host"), hostParam);
  const icon = (size: number, purpose = "any") => ({ src: appIconUrl(b, base, size), sizes: `${size}x${size}`, type: "image/png", purpose });
  const manifest = {
    name: b.name,
    short_name: b.app_name || (b.name.length > 12 ? b.name.split(/\s+/)[0]!.slice(0, 12) : b.name),
    description: b.description || `${b.name} on your home screen`,
    id: `${base}/`,
    start_url: `${base}/`,
    scope: `${base}/`,
    display: "standalone",
    background_color: "#ffffff",
    theme_color: b.primary_color,
    icons: [icon(192), icon(512), icon(512, "maskable")],
  };
  return new Response(JSON.stringify(manifest), { headers: { "Content-Type": "application/manifest+json", "Cache-Control": "public, max-age=300" } });
}
