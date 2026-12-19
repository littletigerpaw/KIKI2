/**
 * "On this page" contents: a page's headings in order, each with an address to jump to (#our-services). Headings
 * get these ids only on pages that have a Contents block. Headings that are only numbers or symbols are left out.
 */
import type { DesignDocument } from "./schema";
import { slugify } from "./sitemap";

export interface ContentsItem { id: string; text: string; level: 2 | 3; anchor: string }

/** The page's level-2 headings (and level 3 with `sub`), in page order, with unique anchors that don't clash with section anchors. */
export function pageHeadings(doc: DesignDocument, rootId: string, sub = false): ContentsItem[] {
  const out: ContentsItem[] = [];
  const taken = new Set<string>();
  const walk = (id: string) => {
    const n = doc.nodes[id];
    if (!n) return;
    if (n.type === "container" && n.props.anchor) taken.add(n.props.anchor);
    if (n.type === "container" && n.props.popup) return; // pop-ups aren't part of the page's flow
    n.children.forEach(walk);
  };
  walk(rootId);
  const visit = (id: string) => {
    const n = doc.nodes[id];
    if (!n || (n.type === "container" && n.props.popup)) return;
    // Headings with words (big numbers like "5,000+" or "4.9★" in a stats row aren't parts of the page to jump to)
    if (n.type === "heading" && (n.props.level === 2 || (sub && n.props.level === 3)) && /\p{L}.*\p{L}/u.test(n.props.text)) {
      const base = slugify(n.props.text).slice(0, 40).replace(/-+$/, "") || "part";
      let anchor = base;
      for (let i = 2; taken.has(anchor); i++) anchor = `${base}-${i}`;
      taken.add(anchor);
      out.push({ id: n.id, text: n.props.text.trim(), level: n.props.level as 2 | 3, anchor });
    }
    n.children.forEach(visit);
  };
  visit(rootId);
  return out;
}
