import { Suspense } from "react";
import type { Metadata } from "next";
import { SiteRenderer } from "@/components/site-renderer";
import { API_URL, PLATFORM_DOMAIN } from "@/lib/config";
import type { PublicSite } from "@/lib/types";

type Props = PageProps<"/sites/[host]/[[...path]]">;

// Accepts a full address (shop.kiki.localhost) or just the slug (shop).
function toHost(raw: string) {
  const host = decodeURIComponent(raw).toLowerCase();
  return host.includes(".") ? host : `${host}.${PLATFORM_DOMAIN}`;
}

async function loadSite(host: string): Promise<PublicSite | { error: string }> {
  try {
    const res = await fetch(`${API_URL}/public/site?host=${encodeURIComponent(host)}`, { cache: "no-store" });
    if (res.ok) return res.json();
    const body = await res.json().catch(() => ({}));
    return { error: typeof body.detail === "string" ? body.detail : "This site is not available" };
  } catch {
    return { error: "This site can't be reached right now" };
  }
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { host } = await params;
  const site = await loadSite(toHost(host));
  return { title: "error" in site ? "Site not found" : site.business_name };
}

async function Storefront({ params }: Props) {
  const { host, path } = await params;
  const site = await loadSite(toHost(host));
  if ("error" in site) {
    return (
      <main className="flex min-h-screen flex-col items-center justify-center gap-2 p-8 text-center">
        <h1 className="text-2xl font-semibold">{site.error}</h1>
        <p className="text-gray-500">{toHost(host)}</p>
      </main>
    );
  }
  return <SiteRenderer design={site.design} path={"/" + (path ?? []).join("/")} />;
}

export default function Page(props: Props) {
  return (
    <Suspense>
      <Storefront {...props} />
    </Suspense>
  );
}
