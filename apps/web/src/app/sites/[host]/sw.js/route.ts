import { storeBase } from "@/lib/store";

// The installed app's service worker: pages always come fresh from the network; when there's no connection
// a friendly "you're offline" page shows instead of the browser's error. Nothing else is cached.
export async function GET(request: Request, { params }: { params: Promise<{ host: string }> }) {
  const base = storeBase(request.headers.get("host"), (await params).host);
  const offline = JSON.stringify(`${base}/offline`);
  const js = `const OFFLINE=${offline};const CACHE="kiki-offline-v1";
self.addEventListener("install",e=>{e.waitUntil(caches.open(CACHE).then(c=>c.add(OFFLINE)).then(()=>self.skipWaiting()))});
self.addEventListener("activate",e=>{e.waitUntil(self.clients.claim())});
self.addEventListener("fetch",e=>{if(e.request.mode!=="navigate")return;e.respondWith(fetch(e.request).catch(()=>caches.match(OFFLINE)))});`;
  return new Response(js, { headers: { "Content-Type": "application/javascript; charset=utf-8", "Cache-Control": "no-cache" } });
}
