/**
 * Site colors (swatches): Brand, Background, Surface, Text, Muted and any you add. A block's color can be a swatch
 * ("$surface"); renderers turn it into the swatch's color, so changing a swatch changes every block using it.
 */
import { currentKit, mixColors } from "./restyle";
import type { DesignDocument, DesignNode, Style } from "./schema";

export interface Swatch { id: string; name: string; value: string }

/** The swatches the site starts with, taken from its look (until the owner edits them). */
function defaults(doc: DesignDocument): Swatch[] {
  const k = currentKit(doc);
  return [
    { id: "background", name: "Background", value: k.bg },
    { id: "surface", name: "Surface", value: mixColors(k.bg, k.text, 0.05) },
    { id: "text", name: "Text", value: k.text },
    { id: "muted", name: "Muted text", value: mixColors(k.text, k.bg, 0.4) },
  ];
}

/** Every swatch: Brand first (it's the brand color), then the site's own (or the defaults). */
export function siteSwatches(doc: DesignDocument): Swatch[] {
  return [{ id: "brand", name: "Brand", value: doc.theme.primaryColor }, ...(doc.theme.swatches ?? defaults(doc))];
}

export const isSwatchRef = (v: string | undefined): v is string => !!v && v.startsWith("$");

/** A color as it shows: a swatch's color for "$id" (undefined if that swatch is gone), else the color itself. */
export function resolveColor(doc: DesignDocument, v: string | undefined): string | undefined {
  if (!isSwatchRef(v)) return v;
  return siteSwatches(doc).find((s) => s.id === v.slice(1))?.value;
}

/** A block's style with swatches turned into their colors (for drawing it). */
export function resolveStyle(doc: DesignDocument, style: Style): Style {
  if (!isSwatchRef(style.color) && !isSwatchRef(style.backgroundColor) && !isSwatchRef(style.borderColor) && !isSwatchRef(style.gradient?.from) && !isSwatchRef(style.gradient?.to)
    && !isSwatchRef(style.edges?.top?.color) && !isSwatchRef(style.edges?.bottom?.color)) return style;
  const out: Style = { ...style };
  if (isSwatchRef(out.color)) out.color = resolveColor(doc, out.color);
  if (isSwatchRef(out.backgroundColor)) out.backgroundColor = resolveColor(doc, out.backgroundColor);
  if (isSwatchRef(out.borderColor)) out.borderColor = resolveColor(doc, out.borderColor);
  if (out.gradient) out.gradient = { ...out.gradient, from: resolveColor(doc, out.gradient.from) ?? out.gradient.from, to: resolveColor(doc, out.gradient.to) ?? out.gradient.to };
  if (out.edges) out.edges = mapEdges(out.edges, (c) => resolveColor(doc, c) ?? c);
  return out;
}

/** A section's edges with each color changed by `fix` (blank colors stay blank). */
export function mapEdges(edges: NonNullable<Style["edges"]>, fix: (c: string) => string | undefined): NonNullable<Style["edges"]> {
  const one = (e: typeof edges.top) => (e && e.color ? { ...e, color: fix(e.color) } : e);
  return { ...(edges.top ? { top: one(edges.top) } : {}), ...(edges.bottom ? { bottom: one(edges.bottom) } : {}) };
}

/** The site's own swatch list (the defaults, the first time it's edited). */
function own(doc: DesignDocument): Swatch[] {
  return doc.theme.swatches ?? defaults(doc);
}

/** Changes a swatch's color or name (Brand's color is the brand color). Every block using it follows. */
export function setSwatch(doc: DesignDocument, id: string, patch: Partial<Pick<Swatch, "name" | "value">>): DesignDocument {
  if (id === "brand") return patch.value ? { ...doc, theme: { ...doc.theme, primaryColor: patch.value } } : doc;
  return { ...doc, theme: { ...doc.theme, swatches: own(doc).map((s) => (s.id === id ? { ...s, ...patch } : s)) } };
}

export function addSwatch(doc: DesignDocument, name: string, value: string): { doc: DesignDocument; id: string } {
  const list = own(doc);
  const base = name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 24) || "color";
  const start = /^[a-z]/.test(base) ? base : `c-${base}`;
  let id = start;
  for (let n = 2; id === "brand" || list.some((s) => s.id === id); n++) id = `${start}-${n}`;
  return { doc: { ...doc, theme: { ...doc.theme, swatches: [...list, { id, name: name.slice(0, 40) || "Color", value }].slice(0, 24) } }, id };
}

/** Takes a swatch away; blocks that used it keep its color (as a plain color), so nothing changes on the pages. */
export function deleteSwatch(doc: DesignDocument, id: string): DesignDocument {
  if (id === "brand") return doc;
  const value = resolveColor(doc, `$${id}`);
  const ref = `$${id}`;
  const fix = (v: string | undefined) => (v === ref ? value : v);
  const nodes: Record<string, DesignNode> = {};
  for (const [k, n] of Object.entries(doc.nodes)) {
    const s = n.style;
    const uses = [s.color, s.backgroundColor, s.borderColor, s.gradient?.from, s.gradient?.to, s.edges?.top?.color, s.edges?.bottom?.color].includes(ref);
    nodes[k] = uses
      ? ({ ...n, style: { ...s, color: fix(s.color), backgroundColor: fix(s.backgroundColor), borderColor: fix(s.borderColor), ...(s.gradient ? { gradient: { ...s.gradient, from: fix(s.gradient.from)!, to: fix(s.gradient.to)! } } : {}),
        ...(s.edges ? { edges: mapEdges(s.edges, fix) } : {}) } } as DesignNode)
      : n;
  }
  return { ...doc, nodes, theme: { ...doc.theme, swatches: own(doc).filter((s) => s.id !== id) } };
}

/** How many colors use each swatch. */
export function swatchUses(doc: DesignDocument): Record<string, number> {
  const out: Record<string, number> = {};
  for (const n of Object.values(doc.nodes)) {
    for (const v of [n.style.color, n.style.backgroundColor, n.style.borderColor, n.style.gradient?.from, n.style.gradient?.to, n.style.edges?.top?.color, n.style.edges?.bottom?.color]) {
      if (isSwatchRef(v)) out[v.slice(1)] = (out[v.slice(1)] ?? 0) + 1;
    }
  }
  return out;
}

/**
 * ✨ Link colors to swatches: every block color that is exactly a swatch's color becomes that swatch, so changing the
 * swatch later changes it too. The swatches are saved as the site's own. Returns how many colors were linked.
 */
export function linkSwatches(doc: DesignDocument): { doc: DesignDocument; linked: number } {
  // Only where the job matches: text colors link to text swatches, fills to background swatches (Brand and your own
  // colors to either). White text on a brand-colored band isn't "the Background", even if the page is white too.
  const TEXT_ONLY = new Set(["text", "muted"]), FILL_ONLY = new Set(["background", "surface"]);
  const maps = { text: new Map<string, string>(), fill: new Map<string, string>() };
  for (const s of siteSwatches(doc)) {
    if (!/^#[0-9a-f]{3,8}$/i.test(s.value)) continue;
    const v = s.value.toLowerCase();
    if (!FILL_ONLY.has(s.id) && !maps.text.has(v)) maps.text.set(v, `$${s.id}`);
    if (!TEXT_ONLY.has(s.id) && !maps.fill.has(v)) maps.fill.set(v, `$${s.id}`);
  }
  let linked = 0;
  const link = (v: string | undefined, job: "text" | "fill") => {
    if (!v || v.startsWith("$")) return v;
    const ref = maps[job].get(v.toLowerCase());
    if (ref) linked++;
    return ref ?? v;
  };
  const nodes: Record<string, DesignNode> = {};
  for (const [k, n] of Object.entries(doc.nodes)) {
    const s = n.style;
    const next: Style = { ...s, color: link(s.color, "text"), backgroundColor: link(s.backgroundColor, "fill"), borderColor: link(s.borderColor, "fill") };
    for (const key of ["color", "backgroundColor", "borderColor"] as const) if (next[key] === undefined) delete next[key];
    nodes[k] = { ...n, style: next } as DesignNode;
  }
  return linked ? { doc: { ...doc, nodes, theme: { ...doc.theme, swatches: own(doc) } }, linked } : { doc, linked: 0 };
}
