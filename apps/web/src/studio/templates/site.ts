import type { DesignDocument } from "@kiki-studio/schema";
import { buildDocument, type PageSpec } from "./builder";
import type { Palette } from "./blocks";

export type Category = "Business" | "Portfolio" | "Shop" | "Food & Drink" | "Events" | "Personal" | "App";

export interface Template {
  id: string;
  name: string;
  /** One of the built-in categories, or any name a host app uses (e.g. an industry). */
  category: Category | (string & {});
  description: string;
  /** Builds a fresh copy (new IDs every time, so it can be edited freely). */
  create: () => DesignDocument;
}

export function site(c: Palette, name: string, pages: PageSpec[], targets?: DesignDocument["targets"]): DesignDocument {
  return buildDocument({
    name,
    primaryColor: c.primary,
    fontFamily: c.font,
    background: c.bg,
    textColor: c.text,
    pages,
    targets,
  });
}

/** One main headline on every page: its first heading, when a page has none (pages that open with prices or contact details). */
export function oneMainHeadline(doc: DesignDocument): DesignDocument {
  const nodes = { ...doc.nodes };
  for (const page of doc.pages) {
    const headings: string[] = [];
    const walk = (id: string) => { const n = nodes[id]; if (!n) return; if (n.type === "heading") headings.push(id); n.children.forEach(walk); };
    walk(page.rootId);
    const first = headings[0] ? nodes[headings[0]] : undefined;
    const hasMain = headings.some((id) => { const n = nodes[id]; return n?.type === "heading" && n.props.level === 1; });
    if (first?.type === "heading" && !hasMain) nodes[first.id] = { ...first, props: { ...first.props, level: 1 } };
  }
  return { ...doc, nodes };
}
