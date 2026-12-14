/**
 * Text styles: the site's type system (Display, Heading 1–3, Body, Small, Label), set once and used by any heading or
 * text. Changing a style changes every block that uses it, on every page and on phones. A block can still set its own
 * size or weight on top ("its own changes"), and go back to the style.
 */
import type { DesignDocument, DesignNode, Style } from "./schema";
import { TEXT_STYLE_KEYS } from "./schema";

export type TextStyleKey = (typeof TEXT_STYLE_KEYS)[number];
export interface TextStyle { fontSize: number; fontWeight: number; lineHeight: number; letterSpacing: number; uppercase?: boolean; mobileSize?: number }

export const TEXT_STYLE_LABELS: Record<TextStyleKey, string> = {
  display: "Display", h1: "Heading 1", h2: "Heading 2", h3: "Heading 3", body: "Body", small: "Small", label: "Label",
};

export const TYPE_SCALES = [
  { id: "compact", name: "Compact", base: 16, ratio: 1.2, description: "Calm and dense: shops, menus, lots of information" },
  { id: "balanced", name: "Balanced", base: 17, ratio: 1.25, description: "The all-rounder" },
  { id: "dramatic", name: "Dramatic", base: 18, ratio: 1.333, description: "Big, confident headlines" },
  { id: "editorial", name: "Editorial", base: 18, ratio: 1.414, description: "Magazine-style contrast" },
] as const;

const phone = (size: number) => (size > 30 ? Math.max(26, Math.round(size * 0.62)) : undefined);

/** A whole set of text styles from a base size and a ratio between steps. */
export function scaleStyles(base: number, ratio: number): Record<TextStyleKey, TextStyle> {
  const step = (n: number) => Math.round(base * ratio ** n);
  const s = (fontSize: number, fontWeight: number, lineHeight: number, letterSpacing = 0, uppercase = false): TextStyle =>
    ({ fontSize, fontWeight, lineHeight, letterSpacing, ...(uppercase ? { uppercase } : {}), ...(phone(fontSize) ? { mobileSize: phone(fontSize) } : {}) });
  return {
    display: s(step(5), 800, 1.05, -0.02),
    h1: s(step(4), 800, 1.1, -0.015),
    h2: s(step(3), 750, 1.15, -0.01),
    h3: s(step(2), 700, 1.25),
    body: s(base, 400, 1.6),
    small: s(Math.max(12, Math.round(base / ratio)), 400, 1.5),
    label: s(Math.max(11, Math.round(base / ratio ** 1.5)), 700, 1.4, 0.08, true),
  };
}

export const DEFAULT_TEXT_STYLES = scaleStyles(17, 1.25);

/** The site's text styles (its own, on top of the defaults). */
export function textStyles(doc: DesignDocument): Record<TextStyleKey, TextStyle> {
  const own: Partial<Record<TextStyleKey, Partial<TextStyle>>> = doc.theme.textStyles ?? {};
  return Object.fromEntries(TEXT_STYLE_KEYS.map((k) => [k, { ...DEFAULT_TEXT_STYLES[k], ...(own[k] ?? {}) }])) as Record<TextStyleKey, TextStyle>;
}

/** CSS for a style (text-transform and letter spacing included). */
export function textStyleCss(t: TextStyle): string {
  return `font-size:${t.fontSize}px;font-weight:${t.fontWeight};line-height:${t.lineHeight};letter-spacing:${t.letterSpacing}em${t.uppercase ? ";text-transform:uppercase" : ""}`;
}

/** The settings a block sets on top of its text style. */
const OWN: (keyof Style)[] = ["fontSize", "fontWeight", "lineHeight", "letterSpacing"];
export const hasOwnTextSettings = (n: DesignNode) => OWN.some((k) => n.style[k] !== undefined) || n.style.mobile?.fontSize !== undefined;
export function resetToTextStyle(style: Style): Style {
  const out: Style = { ...style };
  for (const k of OWN) delete out[k];
  if (out.mobile) {
    const { fontSize: _f, ...m } = out.mobile;
    out.mobile = Object.keys(m).length ? m : undefined;
    if (!out.mobile) delete out.mobile;
  }
  return out;
}

/** The style a heading or text should have, judged from its level and size. */
export function guessTextStyle(n: DesignNode): TextStyleKey | null {
  if (n.type === "heading") return n.props.level === 1 ? ((n.style.fontSize ?? 0) >= 56 ? "display" : "h1") : n.props.level === 2 ? "h2" : "h3";
  if (n.type === "text") {
    const size = n.style.fontSize ?? 16;
    if (size <= 14 && (n.style.fontWeight ?? 400) >= 700) return "label";
    return size <= 14 ? "small" : "body";
  }
  return null;
}

/**
 * ✨ Tidy up typography: every heading and text on the site gets the text style that fits it, and its own sizes and
 * weights go (so the styles decide). Colors, fonts and alignment stay. Returns how many blocks changed.
 */
export function applyTextStyles(doc: DesignDocument): { doc: DesignDocument; changed: number } {
  let changed = 0;
  const nodes: Record<string, DesignNode> = {};
  for (const [id, n] of Object.entries(doc.nodes)) {
    const key = guessTextStyle(n);
    if (!key || (n.style.textStyle === key && !hasOwnTextSettings(n))) { nodes[id] = n; continue; }
    // Labels keep their uppercase look through the style; a label-looking text that was a sentence stays small
    nodes[id] = { ...n, style: { ...resetToTextStyle(n.style), textStyle: key } } as DesignNode;
    changed++;
  }
  return { doc: changed ? { ...doc, nodes } : doc, changed };
}
