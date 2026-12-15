/**
 * Site search: what a search box looks through (each page's words, and each collection item that has its own page),
 * built from the design so it works anywhere (the live site, exports) and in each language (translate first).
 */
import type { DesignDocument } from "./schema";
import { textFields } from "./i18n";
import { collectionPage, itemBase, itemSlugs } from "./collections";
import { findComponent } from "./components";

export interface SearchEntry {
  /** What's shown: the page's name, or the item's title */
  title: string;
  /** Where it goes, as a design link ("#/about") */
  href: string;
  /** The words searched (and the snippet's source) */
  text: string;
}

const MAX_TEXT = 3000;
const MAX_ENTRIES = 500;

/** Every page's words (not the Not found page, pages hidden from search engines, or password-protected ones) and items. */
export function searchIndex(doc: DesignDocument): SearchEntry[] {
  const out: SearchEntry[] = [];
  const words = (rootId: string): string => {
    const parts: string[] = [];
    const seen = new Set<string>();
    const walk = (id: string) => {
      if (seen.has(id) || parts.join(" ").length > MAX_TEXT) return;
      seen.add(id);
      const n = doc.nodes[id];
      if (!n) return;
      // Pop-ups aren't on the page; sections shown on every page (header, footer) would match everywhere
      if (n.type === "container" && (n.props.popup || n.props.everyPage)) return;
      if (n.type === "component") {
        const c = findComponent(doc, n.props.componentId);
        if (c) walk(c.rootId);
        return;
      }
      // Menus and buttons are mostly links to other pages ("About", "Contact"), not what the page is about
      if (n.type !== "menu" && n.type !== "button") for (const f of textFields(n)) if (f.value.trim()) parts.push(f.value.trim());
      n.children.forEach(walk);
    };
    walk(rootId);
    return parts.join(" · ").replace(/\s+/g, " ").slice(0, MAX_TEXT);
  };
  for (const page of doc.pages) {
    if (page.collection || page.id === doc.notFoundPage || page.seo?.noindex || page.lock) continue;
    out.push({ title: page.name, href: `#${page.path}`, text: words(page.rootId) });
  }
  for (const c of doc.collections ?? []) {
    const page = collectionPage(doc, c.id);
    if (!page || page.seo?.noindex || page.lock) continue;
    const slugs = itemSlugs(c);
    const titleKey = c.fields.find((f) => f.type === "text")?.key;
    const textKeys = c.fields.filter((f) => f.type === "text" || f.type === "longtext").map((f) => f.key);
    for (const it of c.items) {
      const slug = slugs.get(it.id);
      if (!slug) continue;
      out.push({
        title: (titleKey && it.values[titleKey]) || slug,
        href: `#${itemBase(page)}/${slug}`,
        text: textKeys.map((k) => it.values[k] ?? "").filter(Boolean).join(" · ").slice(0, MAX_TEXT),
      });
    }
  }
  return out.slice(0, MAX_ENTRIES);
}

/** Lowercase without accents, so "cafe" finds "Café". */
export const foldText = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

/** The entries matching every word of the query, best first (words in the title count most). */
export function searchSite(index: SearchEntry[], query: string, limit = 8): (SearchEntry & { snippet: string })[] {
  const terms = foldText(query).split(/\s+/).filter((t) => t.length > 0);
  if (!terms.length) return [];
  const scored: { e: SearchEntry; score: number; at: number }[] = [];
  for (const e of index) {
    const title = foldText(e.title), text = foldText(e.text);
    if (!terms.every((t) => title.includes(t) || text.includes(t))) continue;
    const score = terms.reduce((s, t) => s + (title.includes(t) ? 10 : 0) + (title.startsWith(t) ? 5 : 0) + (text.includes(t) ? 1 : 0), 0);
    scored.push({ e, score, at: text.indexOf(terms[0]!) });
  }
  scored.sort((a, b) => b.score - a.score);
  return scored.slice(0, limit).map(({ e, at }) => ({ ...e, snippet: snippetAt(e.text, at) }));
}

function snippetAt(text: string, at: number): string {
  if (at < 0) return text.slice(0, 120) + (text.length > 120 ? "…" : "");
  const start = Math.max(0, at - 40);
  return (start > 0 ? "…" : "") + text.slice(start, start + 140) + (start + 140 < text.length ? "…" : "");
}
