/**
 * Ready-made pages ("+ Page"): a whole page of sections, built in the site's own colors and font
 * (from the same ready-made sections as "Add section"), with a title at the top.
 */
import type { DesignDocument, DesignNode, Page } from "@kiki-studio/schema";
import { createId, makeReadable } from "@kiki-studio/schema";
import type { Palette } from "./blocks";
import { col, h, p, specToNodes, type Spec } from "./builder";
import { paletteFor, sectionPresets } from "./sections";

export interface PagePreset {
  id: string;
  name: string; // the page's name, also its menu label
  path: string;
  icon: string;
  description: string;
  intro?: string; // the line under the page title
  sections: string[]; // ready-made section ids, top to bottom
}

export const pagePresets: PagePreset[] = [
  { id: "blank", name: "Blank page", path: "/new-page", icon: "▢", description: "An empty page to build yourself.", sections: [] },
  { id: "about", name: "About", path: "/about", icon: "👋", description: "Your story, numbers, values and what customers say.",
    intro: "Who we are, how we started and what we care about.", sections: ["about-split", "stats", "about-split-rev", "testimonials", "cta"] },
  { id: "services", name: "Services", path: "/services", icon: "✦", description: "What you offer, prices, highlights and common questions.",
    intro: "Everything we offer, in one place.", sections: ["cards", "menu-list", "features", "faq", "cta"] },
  { id: "pricing", name: "Pricing", path: "/pricing", icon: "＄", description: "Plans side by side, questions and a call to action.",
    intro: "Simple prices, no surprises.", sections: ["pricing", "faq", "cta"] },
  { id: "gallery", name: "Gallery", path: "/gallery", icon: "▨", description: "A slideshow and a photo grid of your work.",
    intro: "A look at our work.", sections: ["slideshow", "gallery", "cta"] },
  { id: "contact", name: "Contact", path: "/contact", icon: "✉", description: "Details, a contact form, a map and social links.",
    intro: "We'd love to hear from you.", sections: ["contact", "contact-form", "map", "social"] },
  { id: "faq", name: "FAQ", path: "/faq", icon: "?", description: "Questions and answers, then a form for anything else.",
    intro: "Answers to the questions we hear most.", sections: ["faq", "contact-form"] },
  { id: "reviews", name: "Reviews", path: "/reviews", icon: "★", description: "Customer quotes, numbers and where you've been featured.",
    intro: "Don't just take our word for it.", sections: ["testimonials", "stats", "logos", "cta"] },
  { id: "coming-soon", name: "Coming soon", path: "/coming-soon", icon: "⏱", description: "A countdown, a sign-up form and social links.",
    sections: ["countdown", "contact-form", "social"] },
];

function pageTitle(c: Palette, title: string, intro: string | undefined): Spec {
  return col(
    [h(title, 1, { fontSize: 48, fontWeight: 800, color: c.text, textAlign: "center", mobile: { fontSize: 34 } }), intro ? p(intro, { fontSize: 19, color: c.muted, textAlign: "center", maxWidth: 640 }) : null]
      .filter((x): x is Spec => !!x),
    { backgroundColor: c.surface, paddingY: 72, paddingX: 24 },
    { gap: 14, align: "center" },
  );
}

/** A path that no page uses yet ("/about", then "/about-2"…). */
export function freePath(doc: DesignDocument, wanted: string): string {
  const base = "/" + (wanted.trim().toLowerCase().replace(/[^a-z0-9/]+/g, "-").replace(/^[-/]+|-+$/g, "") || "page");
  let path = base;
  for (let n = 2; doc.pages.some((pg) => pg.path === path); n++) path = `${base}-${n}`;
  return path;
}

/** Builds the page (new IDs every time) in the design's look. Returns the page and its nodes, to add to the design. */
export function buildPage(doc: DesignDocument, preset: PagePreset, name = preset.name): { page: Page; nodes: Record<string, DesignNode> } {
  const home = doc.nodes[doc.pages[0]?.rootId ?? ""];
  const c = paletteFor(doc, doc.pages[0]?.id);
  const brand = doc.name || "Your business";
  const body: Spec[] = [];
  if (preset.id !== "blank" && preset.id !== "coming-soon") body.push(pageTitle(c, name, preset.intro));
  for (const id of preset.sections) {
    const s = sectionPresets.find((x) => x.id === id);
    if (s) body.push(s.build(c, brand));
  }
  const rootStyle = { backgroundColor: home?.style.backgroundColor ?? c.bg, color: home?.style.color ?? c.text, minHeight: 600 };
  const built = specToNodes(col(body, rootStyle, { gap: 0 }));
  const rootId = built.rootId;
  const nodes = makeReadable(built.nodes, rootId, rootStyle.backgroundColor);
  // One main headline per page: without a page title, the first heading becomes it
  const headings = Object.values(nodes).filter((n): n is Extract<DesignNode, { type: "heading" }> => n.type === "heading");
  const first = firstHeading(rootId, nodes);
  if (first && !headings.some((n) => n.props.level === 1)) nodes[first] = { ...nodes[first]!, props: { ...(nodes[first] as Extract<DesignNode, { type: "heading" }>).props, level: 1 } } as DesignNode;
  return { page: { id: createId("page"), name, path: freePath(doc, preset.id === "blank" ? name : preset.path), rootId }, nodes };
}

/** The first heading on the page, top to bottom. */
function firstHeading(id: string, nodes: Record<string, DesignNode>): string | undefined {
  const n = nodes[id];
  if (!n) return undefined;
  if (n.type === "heading") return id;
  for (const child of n.children) {
    const found = firstHeading(child, nodes);
    if (found) return found;
  }
  return undefined;
}
