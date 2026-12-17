/**
 * Site styles: restyle a WHOLE design in one go: new colors, new fonts, or both.
 *
 * Every color in the design is understood by the job it does (page background, text, brand color, an accent,
 * text on the brand color) and moved to the new style's color for that job, so cards stay a shade off the
 * page, muted text stays muted, dark footers stay dark against a light page, and so on. Text over photos is
 * left alone. Afterwards any text that ended up hard to read is fixed (makeReadable).
 */
import { contrast, makeReadable } from "./checks";
import { mapEdges, resolveColor } from "./swatches";
import { FONT_OPTIONS } from "./fonts";
import type { DesignDocument, DesignNode, Style } from "./schema";

type RGB = [number, number, number];

export interface ColorKit {
  id: string;
  name: string;
  bg: string; // page background
  text: string; // main text
  primary: string; // brand color: buttons, accents
}

export interface FontPair {
  id: string;
  name: string;
  body: string; // font stacks (see FONT_OPTIONS)
  heading: string;
}

export const COLOR_KITS: ColorKit[] = [
  { id: "clean", name: "Clean", bg: "#ffffff", text: "#111827", primary: "#2563eb" },
  { id: "midnight", name: "Midnight", bg: "#0b0f19", text: "#f1f5f9", primary: "#60a5fa" },
  { id: "sand", name: "Sand", bg: "#faf6f0", text: "#3b2f25", primary: "#b4643c" },
  { id: "forest", name: "Forest", bg: "#f3f7f2", text: "#17301f", primary: "#2f7d4f" },
  { id: "ocean", name: "Ocean", bg: "#f2f8fb", text: "#0c2a3a", primary: "#0e7490" },
  { id: "blush", name: "Blush", bg: "#fff6f5", text: "#3a1f24", primary: "#d9577a" },
  { id: "luxe", name: "Black & gold", bg: "#0f0d0b", text: "#f4ede4", primary: "#c9a45c" },
  { id: "citrus", name: "Citrus", bg: "#fffdf5", text: "#1f1d14", primary: "#b45309" },
  { id: "lavender", name: "Lavender", bg: "#f8f6ff", text: "#251d3d", primary: "#7c3aed" },
  { id: "electric", name: "Electric", bg: "#141414", text: "#f5f5f5", primary: "#a3e635" },
  { id: "terracotta", name: "Terracotta", bg: "#fbf3ee", text: "#3a2219", primary: "#c2410c" },
  { id: "mono", name: "Black & white", bg: "#ffffff", text: "#0a0a0a", primary: "#0a0a0a" },
  { id: "berry", name: "Berry night", bg: "#1a0f1f", text: "#f7eef9", primary: "#e879f9" },
  { id: "mint", name: "Mint", bg: "#f2fbf7", text: "#0f2e26", primary: "#047857" },
  { id: "navy", name: "Navy & gold", bg: "#0f1b2d", text: "#f3efe6", primary: "#d4a72c" },
  { id: "retro", name: "Retro", bg: "#f7f1e3", text: "#2b2b2b", primary: "#e4572e" },
];

const font = (label: string): string => FONT_OPTIONS.find((f) => f.label === label)?.value ?? FONT_OPTIONS[0]!.value;

export const FONT_PAIRS: FontPair[] = [
  { id: "modern", name: "Modern", body: font("Inter"), heading: font("Manrope") },
  { id: "friendly", name: "Friendly", body: font("Nunito"), heading: font("Poppins") },
  { id: "elegant", name: "Elegant", body: font("Lato"), heading: font("Playfair Display") },
  { id: "luxury", name: "Luxury", body: font("Montserrat"), heading: font("Cormorant Garamond") },
  { id: "bold", name: "Bold", body: font("Work Sans"), heading: font("Oswald") },
  { id: "poster", name: "Poster", body: font("DM Sans"), heading: font("Bebas Neue") },
  { id: "storyteller", name: "Storyteller", body: font("Lora"), heading: font("Fraunces") },
  { id: "editorial", name: "Editorial", body: font("Libre Baskerville"), heading: font("DM Serif Display") },
  { id: "handmade", name: "Handmade", body: font("Open Sans"), heading: font("Pacifico") },
  { id: "playful", name: "Playful", body: font("Rubik"), heading: font("Righteous") },
  { id: "techy", name: "Techy", body: font("Manrope"), heading: font("Space Mono") },
  { id: "classic", name: "Classic", body: font("Georgia"), heading: font("Georgia") },
];

/* ---------- color helpers ---------- */

export function parseColor(color: string | undefined): { rgb: RGB; alpha?: string } | null {
  if (!color) return null;
  const c = color.trim();
  const hex = c.match(/^#([0-9a-f]{3}|[0-9a-f]{6})$/i);
  if (hex) {
    const h = hex[1]!.length === 3 ? hex[1]!.split("").map((x) => x + x).join("") : hex[1]!;
    return { rgb: [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16)) as RGB };
  }
  const m = c.match(/^rgba?\(\s*(\d+)[\s,]+(\d+)[\s,]+(\d+)(?:[\s,/]+([\d.]+%?))?\s*\)$/i);
  if (m) return { rgb: [Number(m[1]), Number(m[2]), Number(m[3])], alpha: m[4] };
  if (c.toLowerCase() === "white") return { rgb: [255, 255, 255] };
  if (c.toLowerCase() === "black") return { rgb: [0, 0, 0] };
  return null;
}

export const toHex = (c: RGB): string => "#" + c.map((v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, "0")).join("");
const mixRgb = (a: RGB, b: RGB, t: number): RGB => a.map((v, i) => v + (b[i]! - v) * t) as RGB;
export const mixColors = (a: string, b: string, t: number): string => toHex(mixRgb(parseColor(a)?.rgb ?? [255, 255, 255], parseColor(b)?.rgb ?? [0, 0, 0], t));
const lum = ([r, g, b]: RGB) => (0.299 * r + 0.587 * g + 0.114 * b) / 255;
const dist = (a: RGB, b: RGB) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

function toHsl([r, g, b]: RGB): [number, number, number] {
  const [R, G, B] = [r / 255, g / 255, b / 255];
  const max = Math.max(R, G, B), min = Math.min(R, G, B), l = (max + min) / 2;
  if (max === min) return [0, 0, l];
  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  const h = max === R ? (G - B) / d + (G < B ? 6 : 0) : max === G ? (B - R) / d + 2 : (R - G) / d + 4;
  return [h * 60, s, l];
}
function fromHsl([h, s, l]: [number, number, number]): RGB {
  const k = (n: number) => (n + h / 30) % 12;
  const a = s * Math.min(l, 1 - l);
  const f = (n: number) => l - a * Math.max(-1, Math.min(k(n) - 3, Math.min(9 - k(n), 1)));
  return [f(0) * 255, f(8) * 255, f(4) * 255];
}

/** White or near-black: whichever reads better on the brand color. */
export const onColor = (c: string): string => {
  const rgb = parseColor(c)?.rgb ?? [0, 0, 0];
  return contrast(rgb, [17, 17, 17]) > contrast(rgb, [255, 255, 255]) ? "#111111" : "#ffffff";
};

/** Buttons whose words are hard to read on their background get darker or lighter words (at least 3:1). */
export function readableButtons(nodes: Record<string, DesignNode>, rootId: string, background: string | undefined, text: string,
  /** Turns site colors ("$brand") into colors, when the nodes may use them. */
  resolve: (v: string | undefined) => string | undefined = (v) => v): Record<string, DesignNode> {
  const out = { ...nodes };
  const fix = (id: string, bg: RGB, photo: boolean) => {
    const n = out[id];
    if (!n) return;
    const own = parseColor(resolve(n.style.backgroundColor));
    const here = own && own.alpha === undefined ? own.rgb : bg;
    const overPhoto = photo || !!n.style.backgroundImage || !!n.style.gradient;
    if (n.type === "button" && !overPhoto) {
      const fg = parseColor(resolve(n.style.color))?.rgb ?? parseColor(text)?.rgb;
      if (fg && contrast(fg, here) < 3) {
        const darkBg = contrast([255, 255, 255], here) > contrast([0, 0, 0], here);
        let c = fg;
        for (let i = 0; i < 40 && contrast(c, here) < 3; i++) c = c.map((v) => (darkBg ? v + (255 - v) * 0.1 : v * 0.9)) as RGB;
        out[id] = { ...n, style: { ...n.style, color: toHex(c) } } as DesignNode;
      }
    }
    n.children.forEach((ch) => fix(ch, here, overPhoto));
  };
  fix(rootId, parseColor(background)?.rgb ?? [255, 255, 255], false);
  return out;
}

/** Three styles made from one brand color (e.g. a logo's): light, soft (tinted) and dark. */
export function kitsFromColor(primary: string): ColorKit[] {
  const p = parseColor(primary)?.rgb ?? [37, 99, 235];
  const hex = toHex(p);
  const bright = lum(p) < 0.35 ? toHex(mixRgb(p, [255, 255, 255], 0.35)) : hex;
  return [
    { id: "brand-light", name: "Light", bg: "#ffffff", text: toHex(mixRgb([15, 17, 21], p, 0.12)), primary: hex },
    { id: "brand-soft", name: "Soft", bg: toHex(mixRgb([255, 255, 255], p, 0.07)), text: toHex(mixRgb([17, 17, 17], p, 0.25)), primary: hex },
    { id: "brand-dark", name: "Dark", bg: toHex(mixRgb([11, 11, 15], p, 0.12)), text: toHex(mixRgb([250, 250, 250], p, 0.05)), primary: bright },
  ];
}

/** The design's colors as a kit: the home page's background and text, and the brand color. */
export function currentKit(doc: DesignDocument): ColorKit {
  const raw = doc.nodes[doc.pages[0]?.rootId ?? ""];
  // Site colors ("$background") as their colors (looked up here directly: swatches.ts builds on this function)
  const sw = (v: string | undefined) => {
    if (!v?.startsWith("$")) return v;
    return v === "$brand" ? doc.theme.primaryColor : doc.theme.swatches?.find((x) => "$" + x.id === v)?.value;
  };
  const root = raw ? { ...raw, style: { ...raw.style, backgroundColor: sw(raw.style.backgroundColor), color: sw(raw.style.color) } } : undefined;
  const bg = root?.style.backgroundColor && parseColor(root.style.backgroundColor) ? root.style.backgroundColor : "#ffffff";
  const dark = lum(parseColor(bg)!.rgb) < 0.4;
  const text = root?.style.color && parseColor(root.style.color) ? root.style.color : dark ? "#f8fafc" : "#111827";
  return { id: "current", name: "Current", bg, text, primary: doc.theme.primaryColor };
}

/* ---------- restyling ---------- */

export interface RestyleOptions {
  colors?: Pick<ColorKit, "bg" | "text" | "primary">;
  fonts?: Pick<FontPair, "body" | "heading">;
}

/** The design in new colors and/or fonts. Pure: returns a new design. */
export function restyle(doc: DesignDocument, o: RestyleOptions): DesignDocument {
  let nodes = doc.nodes;
  const theme = { ...doc.theme };

  if (o.colors) {
    const old = currentKit(doc);
    const [oBg, oText, oPri] = [old.bg, old.text, old.primary].map((c) => parseColor(c)?.rgb ?? [128, 128, 128]) as [RGB, RGB, RGB];
    const [nBg, nText, nPri] = [o.colors.bg, o.colors.text, o.colors.primary].map((c) => parseColor(c)?.rgb ?? [128, 128, 128]) as [RGB, RGB, RGB];
    const nOn = parseColor(onColor(o.colors.primary))!.rgb;
    // A brand color that IS the text or background color (black & white styles) only counts for fills
    const primaryIsNeutral = dist(oPri, oText) < 30 || dist(oPri, oBg) < 30;
    const hueShift = toHsl(nPri)[0] - toHsl(oPri)[0];
    const span = lum(oText) - lum(oBg);

    const isPrimary = (c: RGB) => dist(c, oPri) < 14;
    const isAccent = (c: RGB) => {
      const [, s, l] = toHsl(c);
      return s > 0.35 && l > 0.15 && l < 0.88;
    };
    const neutral = (c: RGB): RGB => {
      const t = Math.abs(span) < 0.05 ? 0 : Math.max(0, Math.min(1, (lum(c) - lum(oBg)) / span));
      return mixRgb(nBg, nText, t);
    };
    const accent = (c: RGB): RGB => {
      const [h, s, l] = toHsl(c);
      return fromHsl([(h + hueShift + 360) % 360, Math.max(s, Math.min(1, toHsl(nPri)[1])), l]);
    };
    const write = (c: RGB, alpha: string | undefined) =>
      alpha === undefined ? toHex(c) : `rgba(${c.map((v) => Math.round(Math.max(0, Math.min(255, v)))).join(", ")}, ${alpha})`;

    /** A new color for an old one. `onBrand`: it sits on the brand color (button text, a call-to-action band). */
    const map = (color: string | undefined, kind: "fill" | "text", onBrand: boolean): string | undefined => {
      const parsed = parseColor(color);
      if (!parsed) return color;
      const c = parsed.rgb;
      if (isPrimary(c) && (kind === "fill" || !primaryIsNeutral || onBrand)) return write(nPri, parsed.alpha);
      if (onBrand && kind === "text") return write(nOn, parsed.alpha);
      if (onBrand && kind === "fill" && lum(c) > 0.85) return write(nOn, parsed.alpha); // a white button on a brand band
      if (isAccent(c)) return write(accent(c), parsed.alpha);
      return write(neutral(c), parsed.alpha);
    };

    const out: Record<string, DesignNode> = { ...nodes };
    const seen = new Set<string>();
    const walk = (id: string, onBrand: boolean, overPhoto: boolean) => {
      const n = out[id];
      if (!n || seen.has(id)) return;
      seen.add(id);
      const s: Style = { ...n.style };
      const ownBg = parseColor(resolveColor(doc, s.backgroundColor))?.rgb; // a site color counts as its color
      const brandHere = ownBg ? isPrimary(ownBg) && !(primaryIsNeutral && dist(oPri, oBg) < 30) : onBrand;
      const photoHere = overPhoto || !!s.backgroundImage;
      if (s.backgroundColor) s.backgroundColor = map(s.backgroundColor, "fill", onBrand);
      if (s.borderColor) s.borderColor = map(s.borderColor, "fill", brandHere);
      if (s.color && !photoHere) s.color = map(s.color, "text", brandHere);
      if (s.gradient) s.gradient = { ...s.gradient, from: map(s.gradient.from, "fill", false) ?? s.gradient.from, to: map(s.gradient.to, "fill", false) ?? s.gradient.to };
      if (s.edges) s.edges = mapEdges(s.edges, (c) => map(c, "fill", false) ?? c);
      let next = { ...n, style: s } as DesignNode;
      if (next.type === "divider" && next.props.color) next = { ...next, props: { ...next.props, color: map(next.props.color, "fill", brandHere) } };
      out[id] = next;
      n.children.forEach((ch) => walk(ch, brandHere, photoHere || !!s.gradient));
    };
    for (const page of doc.pages) walk(page.rootId, false, false);
    // Anything not on a page (shouldn't happen) still gets new colors
    for (const id of Object.keys(out)) walk(id, false, false);
    theme.primaryColor = toHex(nPri);
    // The site's own swatches get the new colors too (blocks using them follow)
    if (doc.theme.swatches) theme.swatches = doc.theme.swatches.map((sw) => ({ ...sw, value: map(sw.value, sw.id === "text" || sw.id === "muted" ? "text" : "fill", false) ?? sw.value }));
    for (const page of doc.pages) {
      const root = out[page.rootId];
      if (root) out[page.rootId] = { ...root, style: { ...root.style, backgroundColor: root.style.backgroundColor ?? o.colors.bg, color: root.style.color ?? o.colors.text } } as DesignNode;
      // Readability is judged with site colors as they'll now look
      const resolve = (v: string | undefined) => resolveColor({ ...doc, theme, nodes: out }, v);
      const bg = resolve(out[page.rootId]?.style.backgroundColor);
      Object.assign(out, readableButtons(makeReadable(out, page.rootId, bg, resolve), page.rootId, bg, o.colors.text, resolve));
    }
    nodes = out;
  }

  if (o.fonts) {
    const oldBody = doc.theme.fontFamily, oldHeading = doc.theme.headingFont;
    theme.fontFamily = o.fonts.body;
    theme.headingFont = o.fonts.heading === o.fonts.body ? undefined : o.fonts.heading;
    const out: Record<string, DesignNode> = {};
    for (const [id, n] of Object.entries(nodes)) {
      const f = n.style.fontFamily;
      out[id] = f && (f === oldBody || f === oldHeading)
        ? ({ ...n, style: { ...n.style, fontFamily: f === oldHeading ? o.fonts.heading : o.fonts.body } } as DesignNode)
        : n;
    }
    nodes = out;
  }

  return { ...doc, theme, nodes };
}

/** The whole design with hard-to-read text and buttons fixed on every page (templates use this when created). */
export function readableDoc(doc: DesignDocument): DesignDocument {
  let nodes = doc.nodes;
  for (const page of doc.pages) {
    const root = nodes[page.rootId];
    const bg = root?.style.backgroundColor;
    nodes = readableButtons(makeReadable(nodes, page.rootId, bg), page.rootId, bg, root?.style.color ?? "#111827");
  }
  return nodes === doc.nodes ? doc : { ...doc, nodes };
}
