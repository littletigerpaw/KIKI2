/**
 * Copy style / paste style: a block's look (colors, font and text style, spacing, corners, border, background,
 * shadow-free motion and hover, phone sizes) and, between blocks of the same kind, its look settings (a button's
 * variant, shape and size; a photo's shape and fit; a headline's effect). Pasted onto one block, or onto every
 * similar block on the page or the whole site. Where a block sits and when it shows stay its own.
 */
import type { DesignDocument, DesignNode, NodeType, Style } from "./schema";

export interface LookCopy {
  type: NodeType;
  /** For headings: the level, so "similar" means headings of the same size. */
  level?: number;
  style: Partial<Style>;
  props: Record<string, unknown>;
}

/** Style that belongs to where a block is or when it shows, not to how it looks: never copied or replaced. */
const PLACE_KEYS = ["show", "hideOnMobile", "hideOnDesktop", "scroll", "flex", "maxWidth", "minWidth", "minHeight", "height"] as const satisfies readonly (keyof Style)[];
const isPlace = (k: string) => (PLACE_KEYS as readonly string[]).includes(k);

/** The look settings each kind of block has in its props (only pasted onto the same kind). */
const LOOK_PROPS: Partial<Record<NodeType, string[]>> = {
  button: ["variant", "shape", "size", "icon", "lineIcon", "iconAfter", "hover"],
  image: ["ratio", "fit", "zoom", "filter", "colorOnHover"],
  gallery: ["layout", "columns", "ratio", "gap", "radius", "captions", "filter", "colorOnHover"],
  heading: ["effect"],
  divider: ["thickness", "lineStyle", "color", "width"],
  menu: ["variant"],
  social: ["look", "shape"],
};

export function copyLook(node: DesignNode): LookCopy {
  const style: Partial<Style> = {};
  for (const [k, v] of Object.entries(node.style)) if (!isPlace(k) && v !== undefined) (style as Record<string, unknown>)[k] = structuredClone(v);
  const props: Record<string, unknown> = {};
  const p = node.props as Record<string, unknown>;
  for (const k of LOOK_PROPS[node.type] ?? []) if (p[k] !== undefined) props[k] = structuredClone(p[k]);
  return { type: node.type, level: node.type === "heading" ? node.props.level : undefined, style, props };
}

/** Puts a copied look on a block: its look becomes exactly the copied one (what it had before is replaced). */
function lookOn(node: DesignNode, look: LookCopy): DesignNode {
  const style: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(node.style)) if (isPlace(k)) style[k] = v;
  Object.assign(style, structuredClone(look.style));
  let props = node.props as Record<string, unknown>;
  if (node.type === look.type) {
    props = { ...props };
    for (const k of LOOK_PROPS[node.type] ?? []) delete props[k];
    Object.assign(props, structuredClone(look.props));
  }
  return { ...node, style: style as Style, props } as DesignNode;
}

/** Pastes a look onto these blocks (one undo step for the caller). */
export function pasteLook(doc: DesignDocument, ids: string[], look: LookCopy): DesignDocument {
  const nodes = { ...doc.nodes };
  let changed = false;
  for (const id of ids) {
    const n = nodes[id];
    if (!n) continue;
    nodes[id] = lookOn(n, look);
    changed = true;
  }
  return changed ? { ...doc, nodes } : doc;
}

/** Every block in a tree (the root first). */
function walk(doc: DesignDocument, rootId: string, out: string[] = [], seen = new Set<string>()): string[] {
  if (seen.has(rootId) || !doc.nodes[rootId]) return out;
  seen.add(rootId);
  out.push(rootId);
  for (const c of doc.nodes[rootId]!.children) walk(doc, c, out, seen);
  return out;
}

/** Whether a block is like the copied one: same kind (headings: same size; sections: laid out the same way). */
function similar(n: DesignNode, look: LookCopy): boolean {
  if (n.type !== look.type) return false;
  if (n.type === "heading") return n.props.level === look.level;
  if (n.type === "container") return !n.props.popup && !n.props.everyPage;
  return true;
}

/**
 * The blocks a look can go on all at once: similar blocks on this page, or on every page (and in component
 * originals and card designs, which pages show). Page bodies themselves are never included.
 */
export function similarBlocks(doc: DesignDocument, look: LookCopy, scope: { pageRootId: string } | "site"): string[] {
  const roots = scope === "site"
    ? [...doc.pages.map((p) => p.rootId), ...(doc.components ?? []).map((c) => c.rootId)]
    : [scope.pageRootId];
  const top = new Set(roots);
  const seen = new Set<string>();
  const ids: string[] = [];
  for (const r of roots) for (const id of walk(doc, r, [], seen)) if (!top.has(id) && similar(doc.nodes[id]!, look)) ids.push(id);
  // Collection card designs live off the pages; on the site scope, theirs count too
  if (scope === "site") {
    for (const n of Object.values(doc.nodes)) {
      if (n.type !== "collection") continue;
      for (const id of walk(doc, n.props.templateId, [], seen)) if (similar(doc.nodes[id]!, look)) ids.push(id);
    }
  }
  return ids;
}

/** What a look is, in a few words ("Button look", "Title look"). */
export function lookName(look: LookCopy): string {
  if (look.type === "heading") return look.level === 1 ? "Title" : look.level === 2 ? "Section heading" : "Small heading";
  const names: Partial<Record<NodeType, string>> = { container: "Section", button: "Button", text: "Text", image: "Photo", divider: "Divider", menu: "Menu", social: "Social icons" };
  return names[look.type] ?? look.type.charAt(0).toUpperCase() + look.type.slice(1);
}
