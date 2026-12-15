/**
 * Redirects: old addresses that send visitors (and Google) on to where things are now. Added by themselves when a
 * page's address changes, and by hand ("/specials" → "/menu", "/blog/*" → "/news/*", or another website).
 * Plus the site's own "Not found" page, shown for addresses that aren't anything.
 */
import type { DesignDocument } from "./schema";

export type Redirect = NonNullable<DesignDocument["redirects"]>[number];

export const MAX_REDIRECTS = 200;

/** "/About/" → "/About", "about" → "/about"; "" for things that aren't site addresses. Keeps a trailing "/*". */
export function cleanRedirectPath(raw: string): string {
  let p = raw.trim().replace(/^https?:\/\/[^/]+/i, "").split(/[?#]/)[0]!;
  if (!p) return "";
  if (!p.startsWith("/")) p = `/${p}`;
  const wild = p.endsWith("/*");
  p = p.replace(/\/\*$/, "").replace(/\/{2,}/g, "/").replace(/\/+$/, "") || "/";
  if (/[\s<>"'\\]/.test(p) || p.includes("*") || p.length > 300) return "";
  if (wild && p === "/") return ""; // not every address at once
  return wild ? `${p}/*` : p;
}

/** Where a redirect goes: a site address ("/menu", "/news/*") or another website (https://…). */
export function cleanRedirectTarget(raw: string): string {
  const t = raw.trim();
  if (/^https?:\/\//i.test(t)) {
    try {
      const u = new URL(t);
      return u.protocol === "https:" || u.protocol === "http:" ? u.toString().slice(0, 500) : "";
    } catch {
      return "";
    }
  }
  return cleanRedirectPath(t);
}

const isWild = (p: string) => p.endsWith("/*");
const stem = (p: string) => p.slice(0, -2);

/** Where an address goes, following the site's redirects (at most a few steps; loops go nowhere). */
export function resolveRedirect(doc: DesignDocument, path: string): string | null {
  let here = cleanRedirectPath(path);
  if (!here) return null;
  const list = doc.redirects ?? [];
  for (let step = 0; step < 5; step++) {
    const exact = list.find((r) => r.from === here);
    let to: string | null = exact ? exact.to : null;
    if (!to) {
      // The longest "/blog/*" that covers it; "/blog/*" → "/news/*" carries the rest along
      const wild = list.filter((r) => isWild(r.from) && (here === stem(r.from) || here.startsWith(stem(r.from) + "/")))
        .sort((a, b) => b.from.length - a.from.length)[0];
      if (wild) to = isWild(wild.to) ? `${stem(wild.to)}${here.slice(stem(wild.from).length)}` || "/" : wild.to;
    }
    if (!to) return step === 0 ? null : here;
    if (/^https?:\/\//i.test(to)) return to;
    if (to === here) return null;
    // A redirect to a real page stops there
    if (doc.pages.some((p) => p.path === to)) return to;
    here = to;
  }
  return null;
}

/**
 * Adds (or changes) a redirect. Redirects that went to `from` now go straight to `to` (no chains), and a
 * redirect that would send an address to itself is dropped. Newest first.
 */
export function addRedirect(doc: DesignDocument, fromRaw: string, toRaw: string): DesignDocument {
  const from = cleanRedirectPath(fromRaw), to = cleanRedirectTarget(toRaw);
  if (!from || !to || from === to || from === "/" || doc.pages.some((p) => p.path === from)) return doc; // a page there wins
  const list = (doc.redirects ?? [])
    .filter((r) => r.from !== from)
    .map((r) => (r.to === from ? { ...r, to } : r))
    .filter((r) => r.from !== r.to);
  return { ...doc, redirects: [{ from, to }, ...list].slice(0, MAX_REDIRECTS) };
}

export function removeRedirect(doc: DesignDocument, from: string): DesignDocument {
  const list = (doc.redirects ?? []).filter((r) => r.from !== from);
  return { ...doc, redirects: list.length ? list : undefined };
}

/**
 * After pages move (old address → new, from changePath): a redirect for each, so links people saved and Google's
 * results keep working. An item page's base moves as a whole ("/team/*" → "/crew/*"). Redirects from an address a
 * page now uses are dropped (the page wins).
 */
export function redirectMoved(doc: DesignDocument, moved: Map<string, string>): DesignDocument {
  let out = doc;
  for (const [from, to] of moved) {
    if (from.endsWith("/:item")) out = addRedirect(out, `${from.slice(0, -6)}/*`, `${to.slice(0, -6)}/*`);
    else if (!from.includes(":")) out = addRedirect(out, from, to);
  }
  const live = new Set(out.pages.map((p) => p.path));
  const list = (out.redirects ?? []).filter((r) => !live.has(r.from));
  return { ...out, redirects: list.length ? list : undefined };
}

/** The site's "Not found" page, if it has one (it isn't in menus' suggestions or the sitemap). */
export function notFoundPage(doc: DesignDocument) {
  return doc.notFoundPage ? doc.pages.find((p) => p.id === doc.notFoundPage && p.id !== doc.pages[0]?.id) : undefined;
}

/** Problems with the redirects, for the site check: ones a page hides, ones going nowhere, and loops. */
export function redirectProblems(doc: DesignDocument, knownPaths: string[] = []): { from: string; message: string; severity: "error" | "warning" }[] {
  const out: { from: string; message: string; severity: "error" | "warning" }[] = [];
  const pages = new Set(doc.pages.map((p) => p.path));
  const itemBases = doc.pages.filter((p) => p.collection).map((p) => p.path.replace(/\/:item$/, ""));
  const exists = (path: string) => pages.has(path) || knownPaths.some((k) => path === k || path.startsWith(k + "/")) || itemBases.some((b) => path.startsWith(b + "/"));
  for (const r of doc.redirects ?? []) {
    if (pages.has(r.from)) {
      out.push({ from: r.from, severity: "warning", message: `The redirect from ${r.from} never happens: a page uses that address. Remove it (Project → Redirects)` });
      continue;
    }
    if (/^https?:\/\//i.test(r.to) || isWild(r.to)) continue;
    const end = resolveRedirect(doc, r.from);
    if (!end) out.push({ from: r.from, severity: "error", message: `The redirect from ${r.from} goes round in a circle. Change where it goes (Project → Redirects)` });
    else if (!/^https?:\/\//i.test(end) && !exists(end)) out.push({ from: r.from, severity: "error", message: `The redirect from ${r.from} goes to ${end}, which isn't a page. Change where it goes (Project → Redirects)` });
  }
  return out;
}

/** A link that opens the visitor's cookie choices again (the host's cookie banner listens for it). */
export const COOKIE_SETTINGS_LINK = "#cookies";
