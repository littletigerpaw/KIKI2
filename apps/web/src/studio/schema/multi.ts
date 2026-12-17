/**
 * Working on several blocks at once (shift-click to select them): delete, duplicate, copy, group into a section and
 * ungroup. Page tops, component originals and card designs are never touched; a block inside another selected block
 * goes along with it rather than on its own.
 */
import type { DesignDocument, DesignNode } from "./schema";
import { copyFragment, createNode, duplicateNode, findParentId, isDescendant, isRootNode, removeNode, type Fragment } from "./ops";

/** The selected blocks that can be worked on, without those inside another selected one, in page order. */
export function topmost(doc: DesignDocument, ids: string[]): string[] {
  const ok = [...new Set(ids)].filter((id) => doc.nodes[id] && !isRootNode(doc, id));
  const outer = ok.filter((id) => !ok.some((other) => other !== id && isDescendant(doc, other, id)));
  // Page order: walk the tree from each page top
  const order = new Map<string, number>();
  let i = 0;
  const walk = (id: string) => {
    if (order.has(id)) return;
    order.set(id, i++);
    doc.nodes[id]?.children.forEach(walk);
  };
  doc.pages.forEach((p) => walk(p.rootId));
  Object.keys(doc.nodes).forEach(walk);
  return outer.sort((a, b) => order.get(a)! - order.get(b)!);
}

export function removeNodes(doc: DesignDocument, ids: string[]): DesignDocument {
  return topmost(doc, ids).reduce((d, id) => removeNode(d, id), doc);
}

/** Each block copied right after itself; returns the copies' IDs. */
export function duplicateNodes(doc: DesignDocument, ids: string[]): { doc: DesignDocument; newIds: string[] } {
  const newIds: string[] = [];
  for (const id of topmost(doc, ids)) {
    const r = duplicateNode(doc, id);
    doc = r.doc;
    if (r.newId) newIds.push(r.newId);
  }
  return { doc, newIds };
}

export function copyFragments(doc: DesignDocument, ids: string[]): Fragment[] {
  return topmost(doc, ids).map((id) => copyFragment(doc, id)).filter((f): f is Fragment => !!f);
}

/** Why these blocks can't be grouped, or null if they can (they must sit in the same section). */
export function groupProblem(doc: DesignDocument, ids: string[]): string | null {
  const top = topmost(doc, ids);
  if (top.length < 2) return "Select at least two blocks to group them.";
  const parents = new Set(top.map((id) => findParentId(doc, id)));
  if (parents.size !== 1 || parents.has(null)) return "Blocks can only be grouped when they're in the same section.";
  return null;
}

/**
 * Puts the blocks into a new section where the first of them was, side by side ("row") or one under another
 * ("column"), in the order they were on the page. Returns the new section's ID.
 */
export function groupNodes(doc: DesignDocument, ids: string[], direction: "row" | "column"): { doc: DesignDocument; groupId: string | null } {
  if (groupProblem(doc, ids)) return { doc, groupId: null };
  const top = topmost(doc, ids);
  const parentId = findParentId(doc, top[0]!)!;
  const parent = doc.nodes[parentId]!;
  const group = createNode("container") as Extract<DesignNode, { type: "container" }>;
  const box: DesignNode = {
    ...group, style: {}, children: [...top],
    props: { direction, gap: 16, ...(direction === "row" ? { align: "center" as const, wrap: true, stackOnMobile: true } : {}) },
  };
  const at = Math.min(...top.map((id) => parent.children.indexOf(id)));
  const kept = parent.children.filter((c) => !top.includes(c));
  const before = parent.children.slice(0, at).filter((c) => !top.includes(c)).length;
  kept.splice(before, 0, box.id);
  return { doc: { ...doc, nodes: { ...doc.nodes, [box.id]: box, [parentId]: { ...parent, children: kept } } }, groupId: box.id };
}

/** Whether a section can be taken apart (its blocks put where it was). */
export function canUngroup(doc: DesignDocument, id: string): boolean {
  const n = doc.nodes[id];
  return !!n && n.type === "container" && n.children.length > 0 && !isRootNode(doc, id) && !!findParentId(doc, id)
    && !n.props.popup && !n.props.everyPage;
}

/** Takes a section apart: its blocks go where it was, and it's removed. Returns the blocks' IDs. */
export function ungroupNode(doc: DesignDocument, id: string): { doc: DesignDocument; ids: string[] } {
  if (!canUngroup(doc, id)) return { doc, ids: [] };
  const n = doc.nodes[id]!;
  const parentId = findParentId(doc, id)!;
  const parent = doc.nodes[parentId]!;
  const children = parent.children.flatMap((c) => (c === id ? n.children : [c]));
  const nodes = { ...doc.nodes, [parentId]: { ...parent, children } };
  delete nodes[id];
  return { doc: { ...doc, nodes }, ids: [...n.children] };
}
