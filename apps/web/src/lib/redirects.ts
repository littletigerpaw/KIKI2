import { resolveRedirect, type DesignDocument } from "@kiki-studio/schema";
import { API_URL } from "./config";
import { serverHeaders } from "./store";

interface SiteRedirects { redirects: { from: string; to: string }[]; pages: string[]; languages: string[] }

// Each store's redirects, kept for a minute (a publish shows up within that)
const cache = new Map<string, { at: number; data: SiteRedirects | null }>();
const TTL = 60_000;

async function load(host: string): Promise<SiteRedirects | null> {
  const hit = cache.get(host);
  if (hit && Date.now() - hit.at < TTL) return hit.data;
  let data: SiteRedirects | null = null;
  try {
    const res = await fetch(`${API_URL}/public/site/redirects?host=${encodeURIComponent(host)}`, { cache: "no-store", headers: serverHeaders(), signal: AbortSignal.timeout(1500) });
    data = res.ok ? await res.json() : null;
  } catch {
    data = hit?.data ?? null; // the API is slow or down: keep what we had (or no redirects)
  }
  if (cache.size > 5000) cache.clear();
  cache.set(host, { at: Date.now(), data });
  return data;
}

/**
 * Where a store address should send the visitor, if the site has a redirect for it (and no page there): a full
 * address (https://…) or a path on the store. Item pages ("/team/alex") count as pages.
 */
export async function storeRedirect(host: string, pathname: string): Promise<string | null> {
  const last = pathname.split("/").pop() ?? "";
  if (pathname === "/" || last.includes(".")) return null; // files (sw.js, robots.txt…) and the home page
  const site = await load(host);
  if (!site?.redirects.length) return null;
  let path: string;
  try {
    path = decodeURI(pathname).replace(/\/+$/, "") || "/";
  } catch {
    return null; // a broken address: let the page say "not found"
  }
  const lang = path.split("/")[1] ?? "";
  const prefix = site.languages.includes(lang) ? `/${lang}` : "";
  if (prefix) path = path.slice(prefix.length) || "/";
  const pages = site.pages;
  if (pages.includes(path)) return null;
  const itemBases = pages.filter((p) => p.endsWith("/:item")).map((p) => p.slice(0, -6));
  if (itemBases.some((b) => path.startsWith(b + "/") && !path.slice(b.length + 1).includes("/"))) return null;
  const doc = { pages: pages.map((p) => ({ path: p })), redirects: site.redirects } as unknown as DesignDocument;
  const to = resolveRedirect(doc, path);
  if (!to) return null;
  return /^https?:\/\//i.test(to) ? to : `${prefix}${to === "/" && prefix ? "" : to}` || "/";
}
