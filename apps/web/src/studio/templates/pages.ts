/**
 * Ready-made pages ("+ Page"): a whole page of sections, built in the site's own colors and font
 * (from the same ready-made sections as "Add section"), with a title at the top.
 */
import type { DesignDocument, DesignNode, Page } from "@kiki-studio/schema";
import { createId, makeReadable } from "@kiki-studio/schema";
import { cards, cta, features, hero, list, primaryBtn, split, textBlock, type Palette } from "./blocks";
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
  { id: "policies", name: "Policies", path: "/policies", icon: "§", description: "Returns, cancellations, payments and privacy, with “On this page” links.",
    intro: "The small print, in plain words.", sections: ["policies", "contact-form"] },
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
  const c = paletteFor(doc, doc.pages[0]?.id);
  const brand = doc.name || "Your business";
  const body: Spec[] = [];
  if (preset.id !== "blank" && preset.id !== "coming-soon") body.push(pageTitle(c, name, preset.intro));
  for (const id of preset.sections) {
    const s = sectionPresets.find((x) => x.id === id);
    if (s) body.push(s.build(c, brand));
  }
  return assemble(doc, c, body, name, preset.id === "blank" ? name : preset.path);
}

/** Puts sections together as a page in the design's colors, readable, with one main headline. */
function assemble(doc: DesignDocument, c: Palette, body: Spec[], name: string, path: string): { page: Page; nodes: Record<string, DesignNode> } {
  const home = doc.nodes[doc.pages[0]?.rootId ?? ""];
  const rootStyle = { backgroundColor: home?.style.backgroundColor ?? c.bg, color: home?.style.color ?? c.text, minHeight: 600 };
  const built = specToNodes(col(body, rootStyle, { gap: 0 }));
  const rootId = built.rootId;
  const nodes = makeReadable(built.nodes, rootId, rootStyle.backgroundColor);
  // One main headline per page: without a page title, the first heading becomes it
  const headings = Object.values(nodes).filter((n): n is Extract<DesignNode, { type: "heading" }> => n.type === "heading");
  const first = firstHeading(rootId, nodes);
  if (first && !headings.some((n) => n.props.level === 1)) nodes[first] = { ...nodes[first]!, props: { ...(nodes[first] as Extract<DesignNode, { type: "heading" }>).props, level: 1 } } as DesignNode;
  return { page: { id: createId("page"), name, path: freePath(doc, path), rootId }, nodes };
}

/* ---------- Pages written by AI ---------- */

/**
 * The kinds of section an AI page can use. The first group is written by the AI (titles, words, items);
 * the rest are ready-made sections (forms, maps, photos…) the AI only gives a title and a line to.
 */
export const AI_SECTION_KINDS = [
  "hero", "story", "text", "highlights", "cards", "prices", "faq", "cta",
  "contact-form", "map", "contact", "social", "gallery", "slideshow", "video", "testimonials", "pricing",
] as const;
export type AiSectionKind = (typeof AI_SECTION_KINDS)[number];

/** What each kind is, for the AI choosing them. */
export const AI_SECTION_GUIDE: Record<AiSectionKind, string> = {
  hero: "big headline with a short line, a button and a photo (good first section)",
  story: "a heading and a paragraph next to a photo",
  text: "a heading and 1 to 3 paragraphs (separate them with a blank line)",
  highlights: "a heading and 3 or 4 short points (items: a 2 to 4 word title and one sentence)",
  cards: "a heading and 3 to 6 things offered, each with a photo (items: name and one sentence)",
  prices: "a heading and a price list (items: name and what's included; prices are filled in by the owner)",
  faq: "a heading and 4 to 8 questions (items: title = the question, text = the answer)",
  cta: "a short invitation in the brand color with a button",
  "contact-form": "a contact form",
  map: "a map with the address and directions",
  contact: "address, phone, email and opening hours (the owner fills them in)",
  social: "links to social media",
  gallery: "a grid of photos",
  slideshow: "a photo slideshow",
  video: "a video",
  testimonials: "customer quotes (the owner fills in real ones)",
  pricing: "plans side by side (the owner fills in prices)",
};

export interface AiSection {
  kind: AiSectionKind;
  title: string;
  text: string;
  button: string; // a button's words ("" = the usual)
  items: { title: string; text: string }[];
}
export interface AiPagePlan { name: string; intro: string; sections: AiSection[] }

const ICONS = ["★", "♥", "✦", "⏱", "✓", "☀", "✿", "⚑"];
const seedOf = (text: string, i: number) => `kiki-ai-${text.toLowerCase().replace(/[^a-z0-9]+/g, "-").slice(0, 30)}-${i}`;
const pic = (text: string, i: number) => `https://picsum.photos/seed/${seedOf(text, i)}/1200/800`;

/** Changes the first heading and the first paragraph of a ready-made section. */
function retitle(spec: Spec, title: string, text: string): Spec {
  let doneTitle = !title, doneText = !text;
  const walk = (s: Spec): Spec => {
    if (!doneTitle && s.type === "heading") { doneTitle = true; return { ...s, props: { ...s.props, text: title } }; }
    if (!doneText && doneTitle && s.type === "text") { doneText = true; return { ...s, props: { ...s.props, text } }; }
    return { ...s, children: s.children.map(walk) };
  };
  return walk(spec);
}

function aiSection(c: Palette, brand: string, s: AiSection, i: number): Spec | null {
  const items = s.items.filter((x) => x.title.trim()).slice(0, 8);
  const button = s.button.trim();
  switch (s.kind) {
    case "hero":
      return hero(c, { layout: "split", title: s.title, text: s.text, actions: [primaryBtn(c, button || "Get in touch")], image: pic(s.title, i) });
    case "story":
      return split(c, { title: s.title, text: s.text, image: pic(s.title, i), reverse: i % 2 === 1, bg: i % 2 === 1 ? c.surface : undefined,
        actions: button ? [primaryBtn(c, button)] : undefined });
    case "text":
      return textBlock(c, { title: s.title, paragraphs: s.text.split(/\n\s*\n/).map((x) => x.trim()).filter(Boolean).slice(0, 6) });
    case "highlights":
      return features(c, { title: s.title, subtitle: s.text || undefined, items: items.map((x, k) => ({ icon: ICONS[k % ICONS.length], title: x.title, text: x.text })) });
    case "cards":
      return cards(c, { title: s.title, subtitle: s.text || undefined, items: items.map((x, k) => ({ image: pic(x.title, k), title: x.title, text: x.text })) });
    case "prices":
      return list(c, { title: s.title, subtitle: s.text || undefined, groups: [{ rows: items.map((x) => ({ title: x.title, text: x.text, right: "[price]" })) }] });
    case "faq":
      return col([
        h(s.title || "Questions & answers", 2, { fontSize: 32, fontWeight: 800, color: c.text, textAlign: "center" }),
        s.text ? p(s.text, { color: c.muted, textAlign: "center", maxWidth: 620 }) : null,
        { type: "faq", props: { look: "cards", openFirst: true, items: items.map((x) => ({ q: x.title, a: x.text || "[answer]" })) }, style: { maxWidth: 760, color: c.text }, children: [] },
      ].filter((x): x is Spec => !!x), { backgroundColor: c.bg, paddingY: 72, paddingX: 24 }, { gap: 28, align: "center" });
    case "cta":
      return cta(c, { title: s.title, text: s.text || undefined, button: [button || "Get in touch", "#/"], bg: c.primary, color: c.onPrimary });
    default: {
      const preset = sectionPresets.find((x) => x.id === s.kind);
      return preset ? retitle(preset.build(c, brand), s.title.trim(), s.text.trim()) : null;
    }
  }
}

/** Builds a page the AI planned, in the design's look, from the same blocks as the ready-made sections. */
export function buildAiPage(doc: DesignDocument, plan: AiPagePlan): { page: Page; nodes: Record<string, DesignNode> } {
  const c = paletteFor(doc, doc.pages[0]?.id);
  const brand = doc.name || "Your business";
  const name = plan.name.trim().slice(0, 40) || "New page";
  const sections = plan.sections.filter((s) => (AI_SECTION_KINDS as readonly string[]).includes(s.kind)).slice(0, 12);
  const body: Spec[] = [];
  if (sections[0]?.kind !== "hero") body.push(pageTitle(c, name, plan.intro.trim() || undefined));
  sections.forEach((s, i) => {
    const spec = aiSection(c, brand, s, i);
    if (spec) body.push(spec);
  });
  return assemble(doc, c, body, name, name);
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
