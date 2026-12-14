/**
 * Site motion: one choice sets how the whole site moves: sections animating in, cards appearing one after
 * another, hover effects on cards and buttons, background photos with parallax, and the main headline's effect.
 * People who turn off motion on their device see none of it (the renderer handles that).
 */
import type { Animation, DesignDocument, DesignNode, Style } from "./schema";
import { MOTION_LEVELS } from "./schema";

export type MotionLevel = (typeof MOTION_LEVELS)[number];

export const MOTION_STYLES: { id: MotionLevel; name: string; icon: string; description: string }[] = [
  { id: "none", name: "Still", icon: "▢", description: "No movement. Calm and fast." },
  { id: "subtle", name: "Subtle", icon: "◌", description: "Sections gently fade in." },
  { id: "smooth", name: "Smooth", icon: "≋", description: "Sections glide up, cards follow one by one, cards lift on hover." },
  { id: "lively", name: "Lively", icon: "✦", description: "Glide and stagger, parallax photos, words of the main headline rise in." },
  { id: "playful", name: "Playful", icon: "✺", description: "Zoom in, 3D tilting cards, bouncy buttons, a typed-out headline." },
];

type Container = Extract<DesignNode, { type: "container" }>;
type Heading = Extract<DesignNode, { type: "heading" }>;
type Button = Extract<DesignNode, { type: "button" }>;

const isContainer = (n: DesignNode | undefined): n is Container => n?.type === "container";
/** A card: a box with its own background, border or rounded corners. */
const isCard = (n: DesignNode | undefined) => isContainer(n) && !!(n.style.backgroundColor || n.style.borderWidth || n.style.borderRadius);

/** The design with every page set to move in the chosen way. Pure: returns a new design. */
export function applyMotion(doc: DesignDocument, level: MotionLevel): DesignDocument {
  const nodes: Record<string, DesignNode> = { ...doc.nodes };
  const style = (id: string, patch: Partial<Style>) => {
    const n = nodes[id]!;
    const next = { ...n.style, ...patch };
    for (const k of Object.keys(patch) as (keyof Style)[]) if (patch[k] === undefined) delete next[k];
    nodes[id] = { ...n, style: next } as DesignNode;
  };

  // Start clean: what an earlier motion style set comes off (sticky blocks and pop-ups are left alone)
  for (const n of Object.values(nodes)) {
    const patch: Partial<Style> = {};
    if (n.style.animate) patch.animate = undefined;
    if (n.style.hover) patch.hover = undefined;
    if (n.style.scroll === "parallax") patch.scroll = undefined;
    if (Object.keys(patch).length) style(n.id, patch);
    if (n.type === "heading" && n.props.effect) nodes[n.id] = { ...n, props: { ...n.props, effect: undefined } } as DesignNode;
    if (n.type === "button" && n.props.hover && n.props.hover !== "none") nodes[n.id] = { ...n, props: { ...n.props, hover: undefined } } as DesignNode;
  }
  if (level === "none") return { ...doc, theme: { ...doc.theme, motion: level }, nodes };

  const effect: Animation["effect"] = level === "subtle" ? "fade" : level === "playful" ? "zoom" : "slide-up";
  const duration = level === "subtle" ? 900 : level === "playful" ? 650 : 750;
  const stagger = level === "subtle" ? 0 : level === "playful" ? 140 : 110;
  const cardHover = level === "subtle" ? undefined : level === "playful" ? "tilt" : "lift";
  const buttonHover = level === "subtle" ? undefined : level === "playful" ? "grow" : "lift";
  const parallax = level === "lively" || level === "playful";
  const headline: Heading["props"]["effect"] = level === "lively" ? "words" : level === "playful" ? "typing" : undefined;

  /** Rows of cards (or of 3+ blocks) inside a section: they play one after another. */
  const staggerRows = (id: string, depth: number) => {
    const n = nodes[id];
    if (!isContainer(n) || depth > 4) return false;
    let found = false;
    const kids = n.children.map((c) => nodes[c]);
    const row = n.props.direction === "row" && n.children.length >= 2 && (kids.filter(isCard).length >= 2 || n.children.length >= 3);
    if (row && stagger) {
      style(id, { animate: { effect, duration, stagger } });
      found = true;
    }
    if (cardHover) for (const k of kids) if (isCard(k) && row) style(k!.id, { hover: cardHover });
    for (const c of n.children) if (staggerRows(c, depth + 1)) found = true;
    return found;
  };

  for (const page of doc.pages) {
    const root = nodes[page.rootId];
    if (!isContainer(root)) continue;
    let firstSection = true;
    for (const sid of root.children) {
      const s = nodes[sid];
      if (!s || s.type === "menu") continue;
      if (isContainer(s) && s.props.popup) continue;
      // Rows inside stagger; the section itself animates unless its rows already do
      const rows = isContainer(s) ? staggerRows(sid, 0) : false;
      if (!rows) style(sid, { animate: { effect, duration } });
      if (parallax && s.style.backgroundImage) style(sid, { scroll: "parallax" });
      // The page's main headline gets the text effect
      if (headline && firstSection) {
        const h = findHeading(nodes, sid);
        if (h) nodes[h.id] = { ...h, props: { ...h.props, effect: headline } };
      }
      firstSection = false;
    }
  }
  if (buttonHover) {
    for (const n of Object.values(nodes)) {
      if (n.type === "button") nodes[n.id] = { ...(n as Button), props: { ...(n as Button).props, hover: buttonHover } } as DesignNode;
    }
  }
  return { ...doc, theme: { ...doc.theme, motion: level }, nodes };
}

function findHeading(nodes: Record<string, DesignNode>, id: string): Heading | undefined {
  const n = nodes[id];
  if (!n) return undefined;
  if (n.type === "heading") return n;
  for (const c of n.children) {
    const h = findHeading(nodes, c);
    if (h) return h;
  }
  return undefined;
}
