import { API_URL } from "@/lib/config";
import { serverHeaders, toHost } from "@/lib/store";

// Proves the store's Android app (in Google Play) and this site belong together, so the app opens the site
// full screen. Empty until the app has been published and its signing fingerprint saved in KIKI admin.
export async function GET(_: Request, { params }: { params: Promise<{ host: string }> }) {
  const host = toHost((await params).host);
  let links: unknown = [];
  try {
    const res = await fetch(`${API_URL}/public/app-links?host=${encodeURIComponent(host)}`, { cache: "no-store", headers: serverHeaders() });
    if (res.ok) links = await res.json();
  } catch {
    // the API is down: say nothing rather than something wrong
  }
  return new Response(JSON.stringify(links), { headers: { "Content-Type": "application/json", "Cache-Control": "public, max-age=300" } });
}
