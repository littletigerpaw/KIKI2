/**
 * Reusable components: design a block once (a card, a banner, opening hours…), use copies of it anywhere,
 * and change them all by editing the original. Each copy can have its own words, links and photos.
 *
 * The original's blocks live in `doc.nodes` like any others, but under `doc.components` instead of a page.
 * A copy is a small "component" node pointing at it; renderers draw the original in its place.
 */
import { createId, findParentId, insertNode, isRootNode } from "./ops";
import type { Component, ComponentNode, DesignDocument, DesignNode, Override, Page } from "./schema";

export const isComponentNode = (n: DesignNode | undefined): n is ComponentNode => n?.type === "component";

export function findComponent(doc: DesignDocument, id: string | undefined): Component | undefined {
  return id ? doc.components?.find((c) => c.id === id) : undefined;
}

/** A page, or a component's original shown like a page while it's edited (no address). */
export interface PageLike extends Page { component?: true }
export function pageOrComponent(doc: DesignDocument, id: string | undefined): PageLike | undefined {
  const page = doc.pages.find((p) => p.id === id);
  if (page) return page;
  const c = findComponent(doc, id);
  return c ? { id: c.id, name: c.name, path: "", rootId: c.rootId, component: true } : undefined;
}

/** The component whose original holds this block, if any. */
export function componentOf(doc: DesignDocument, nodeId: string): Component | undefined {
  let id: string | null = nodeId;
  for (let i = 0; id && i < 200; i++) {
    const c = doc.components?.find((x) => x.rootId === id);
    if (c) return c;
    id = findParentId(doc, id);
  }
  return undefined;
}

/** The components used inside a component's original, including through other components. */
function usedInside(doc: DesignDocument, componentId: string, seen = new Set<string>()): Set<string> {
  const c = findComponent(doc, componentId);
  if (!c || seen.has(componentId)) return seen;
  seen.add(componentId);
  const walk = (id: string) => {
    const n = doc.nodes[id];
    if (!n) return;
    if (isComponentNode(n)) usedInside(doc, n.props.componentId, seen);
    n.children.forEach(walk);
  };
  walk(c.rootId);
  return seen;
}

/** True if a component (through its copies) ends up inside itself, which can't be drawn. */
export function isCyclic(doc: DesignDocument, componentId: string): boolean {
  const c = findComponent(doc, componentId);
  if (!c) return false;
  let cyclic = false;
  const walk = (id: string, path: Set<string>) => {
    const n = doc.nodes[id];
    if (!n || cyclic) return;
    if (isComponentNode(n)) {
      if (path.has(n.props.componentId)) { cyclic = true; return; }
      const inner = findComponent(doc, n.props.componentId);
      if (inner) walk(inner.rootId, new Set([...path, inner.id]));
    }
    n.children.forEach((ch) => walk(ch, path));
  };
  walk(c.rootId, new Set([componentId]));
  return cyclic;
}

/** Whether a copy of this component may go into that container (never into itself). */
export function canPlace(doc: DesignDocument, componentId: string, parentId: string): boolean {
  const host = componentOf(doc, parentId);
  return !host || !usedInside(doc, componentId).has(host.id);
}

/** Every copy of a component: on which page (or inside which other component). */
export function componentUses(doc: DesignDocument, componentId: string): { nodeId: string; pageId: string }[] {
  const out: { nodeId: string; pageId: string }[] = [];
  const roots = [...doc.pages.map((p) => ({ id: p.id, rootId: p.rootId })), ...(doc.components ?? []).map((c) => ({ id: c.id, rootId: c.rootId }))];
  for (const r of roots) {
    const walk = (id: string) => {
      const n = doc.nodes[id];
      if (!n) return;
      if (isComponentNode(n) && n.props.componentId === componentId) out.push({ nodeId: id, pageId: r.id });
      n.children.forEach(walk);
    };
    walk(r.rootId);
  }
  return out;
}

/** Turns a block into a component: the block becomes the original, and a copy takes its place on the page. */
export function makeComponent(doc: DesignDocument, nodeId: string, name: string): { doc: DesignDocument; componentId: string; copyId: string } | null {
  const node = doc.nodes[nodeId];
  const parentId = findParentId(doc, nodeId);
  if (!node || !parentId || isRootNode(doc, nodeId) || isComponentNode(node)) return null;
  if (node.type === "container" && node.props.popup) return null;
  const componentId = createId("comp");
  const copy: ComponentNode = { id: createId("component"), type: "component", props: { componentId }, style: {}, children: [] };
  const parent = doc.nodes[parentId]!;
  const nodes = {
    ...doc.nodes,
    [copy.id]: copy,
    [parentId]: { ...parent, children: parent.children.map((c) => (c === nodeId ? copy.id : c)) } as DesignNode,
  };
  const component: Component = { id: componentId, name: name.trim().slice(0, 60) || "Component", rootId: nodeId };
  return { doc: { ...doc, nodes, components: [...(doc.components ?? []), component] }, componentId, copyId: copy.id };
}

/** Adds a copy of a component into a container. */
export function placeComponent(doc: DesignDocument, componentId: string, parentId: string, index?: number): { doc: DesignDocument; copyId: string | null } {
  if (!findComponent(doc, componentId) || doc.nodes[parentId]?.type !== "container" || !canPlace(doc, componentId, parentId)) return { doc, copyId: null };
  const copy: ComponentNode = { id: createId("component"), type: "component", props: { componentId }, style: {}, children: [] };
  return { doc: insertNode(doc, copy, parentId, index), copyId: copy.id };
}

/** Applies a copy's own words, links and photos to a block of the original. */
export function overridden(n: DesignNode, o: Override | undefined): DesignNode {
  if (!o) return n;
  switch (n.type) {
    case "heading":
    case "text":
      return o.text !== undefined ? ({ ...n, props: { ...n.props, text: o.text } } as DesignNode) : n;
    case "button":
      return { ...n, props: { ...n.props, ...(o.label !== undefined ? { label: o.label } : {}), ...(o.href !== undefined ? { href: o.href } : {}) } };
    case "image":
      return { ...n, props: { ...n.props, ...(o.src !== undefined ? { src: o.src } : {}), ...(o.alt !== undefined ? { alt: o.alt } : {}) } };
    default:
      return n;
  }
}

/**
 * The design as a renderer sees one copy: the copy's node becomes the original's top block (with the copy's
 * ID, and the copy's own spacing/motion on top), and the copy's words, links and photos replace the original's.
 */
export function viewOfCopy(doc: DesignDocument, copy: ComponentNode): DesignDocument | null {
  const c = findComponent(doc, copy.props.componentId);
  const root = c && doc.nodes[c.rootId];
  if (!c || !root || isCyclic(doc, c.id)) return null;
  const nodes = { ...doc.nodes };
  const o = copy.props.overrides ?? {};
  for (const id of Object.keys(o)) if (nodes[id]) nodes[id] = overridden(nodes[id]!, o[id]);
  const top = overridden(root, o[root.id]);
  nodes[copy.id] = { ...top, id: copy.id, style: { ...root.style, ...copy.style } } as DesignNode;
  return { ...doc, nodes };
}

/** The original's blocks whose words, links or photos a copy can change. */
export function editableInside(doc: DesignDocument, componentId: string): DesignNode[] {
  const c = findComponent(doc, componentId);
  const out: DesignNode[] = [];
  const walk = (id: string) => {
    const n = doc.nodes[id];
    if (!n) return;
    if (n.type === "heading" || n.type === "text" || n.type === "button" || n.type === "image") out.push(n);
    if (!isComponentNode(n)) n.children.forEach(walk);
  };
  if (c) walk(c.rootId);
  return out;
}

/** Makes one copy separate: it becomes ordinary blocks (with its own words), no longer linked to the original. */
export function detachCopy(doc: DesignDocument, copyId: string): { doc: DesignDocument; newId: string | null } {
  const copy = doc.nodes[copyId];
  const parentId = findParentId(doc, copyId);
  if (!isComponentNode(copy) || !parentId) return { doc, newId: null };
  const c = findComponent(doc, copy.props.componentId);
  if (!c || !doc.nodes[c.rootId] || isCyclic(doc, c.id)) return { doc, newId: null };
  const o = copy.props.overrides ?? {};
  const nodes = { ...doc.nodes };
  const clone = (id: string, top: boolean): string => {
    const n = doc.nodes[id]!;
    const newId = createId(n.type);
    const base = overridden(n, o[id]);
    nodes[newId] = { ...base, id: newId, style: top ? { ...n.style, ...copy.style } : n.style, children: n.children.filter((ch) => doc.nodes[ch]).map((ch) => clone(ch, false)) } as DesignNode;
    return newId;
  };
  const newId = clone(c.rootId, true);
  const parent = nodes[parentId]!;
  nodes[parentId] = { ...parent, children: parent.children.map((ch) => (ch === copyId ? newId : ch)) } as DesignNode;
  delete nodes[copyId];
  return { doc: { ...doc, nodes }, newId };
}

/** Deletes a component: every copy first becomes ordinary blocks (so pages keep their look), then the original goes. */
export function deleteComponent(doc: DesignDocument, componentId: string): DesignDocument {
  const c = findComponent(doc, componentId);
  if (!c) return doc;
  let next = doc;
  for (const use of componentUses(doc, componentId)) next = detachCopy(next, use.nodeId).doc;
  const nodes = { ...next.nodes };
  const drop = (id: string) => {
    nodes[id]?.children.forEach(drop);
    delete nodes[id];
  };
  drop(c.rootId);
  return { ...next, nodes, components: (next.components ?? []).filter((x) => x.id !== componentId) };
}

/** Renames a component. */
export function renameComponent(doc: DesignDocument, componentId: string, name: string): DesignDocument {
  return { ...doc, components: (doc.components ?? []).map((c) => (c.id === componentId ? { ...c, name: name.trim().slice(0, 60) || c.name } : c)) };
}

/** A block and everything in it with copies turned into ordinary blocks: for saving it to use in other designs. */
export function expandCopies(doc: DesignDocument, fragment: { rootId: string; nodes: Record<string, DesignNode> }): { rootId: string; nodes: Record<string, DesignNode> } {
  let work: DesignDocument = { ...doc, nodes: { ...doc.nodes, ...fragment.nodes } };
  // A holder so even a copy at the top has a parent to be swapped in
  const holder = createId("container");
  work = { ...work, nodes: { ...work.nodes, [holder]: { id: holder, type: "container", props: { direction: "column", gap: 0 }, style: {}, children: [fragment.rootId] } } };
  for (let i = 0; i < 500; i++) {
    const inside: string[] = [];
    const walk = (id: string) => { const n = work.nodes[id]; if (!n) return; inside.push(id); n.children.forEach(walk); };
    walk(holder);
    const copy = inside.find((id) => isComponentNode(work.nodes[id]));
    if (!copy) break;
    const before = work;
    work = detachCopy(work, copy).doc;
    if (work === before) { // can't expand (missing original): drop it
      const parentId = findParentId(work, copy)!;
      const parent = work.nodes[parentId]!;
      work = { ...work, nodes: { ...work.nodes, [parentId]: { ...parent, children: parent.children.filter((c) => c !== copy) } as DesignNode } };
    }
  }
  const rootId = work.nodes[holder]!.children[0] ?? fragment.rootId;
  const nodes: Record<string, DesignNode> = {};
  const take = (id: string) => { const n = work.nodes[id]; if (!n) return; nodes[id] = n; n.children.forEach(take); };
  take(rootId);
  return { rootId, nodes };
}
