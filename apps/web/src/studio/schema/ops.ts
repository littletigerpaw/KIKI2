/**
 * Pure functions that read or change a DesignDocument.
 * They never mutate: every change returns a NEW document,
 * which is what makes undo/redo and change-tracking simple.
 */
import {
  DesignDocumentSchema,
  type DesignDocument,
  type DesignNode,
  type NodeType,
  type Page,
  type PluginSettings,
  type Style,
} from "./schema";

export function createId(prefix = "n"): string {
  return `${prefix}_${crypto.randomUUID().slice(0, 8)}`;
}

/** What a new plugin block starts as (its kind and the host's default settings). */
export interface PluginInit {
  kind: string;
  settings?: PluginSettings;
}

/** A new node of the given type with sensible defaults (`plugin` blocks also need their kind). */
export function createNode(type: NodeType, plugin?: PluginInit): DesignNode {
  const id = createId(type);
  const common = { id, style: {}, children: [] as string[] };
  switch (type) {
    case "container":
      return { ...common, type, props: { direction: "column", gap: 12 }, style: { padding: 16 } };
    case "heading":
      return { ...common, type, props: { text: "New heading", level: 2 } };
    case "text":
      return { ...common, type, props: { text: "Write something here..." } };
    case "button":
      return {
        ...common,
        type,
        props: { label: "Click me", href: "#" },
        style: { padding: 12, borderRadius: 6 },
      };
    case "image":
      return {
        ...common,
        type,
        props: { src: "https://placehold.co/600x300?text=Image", alt: "Image" },
      };
    case "menu":
      return {
        ...common,
        type,
        props: {
          brand: "Your brand",
          items: [{ label: "Home", href: "#/" }, { label: "About", href: "#/about" }, { label: "Contact", href: "#/contact" }],
          cta: { label: "Book now", href: "#/" },
          placement: "top",
          variant: "classic",
          hamburger: "phones",
        },
        style: { backgroundColor: "#ffffff", color: "#111827" },
      };
    case "progress":
      return { ...common, type, props: { label: "Progress", value: 70, showValue: true } };
    case "plugin":
      return {
        ...common,
        type,
        props: { kind: plugin?.kind ?? "unknown", settings: { ...(plugin?.settings ?? {}) } },
      };
  }
}

export function createEmptyDocument(name = "Untitled project"): DesignDocument {
  const root = createNode("container");
  root.style = { padding: 32 };
  return {
    version: 1,
    id: createId("doc"),
    name,
    theme: { primaryColor: "#4f6bff", fontFamily: "system-ui, sans-serif" },
    targets: { web: true, desktop: true, mobile: false },
    pages: [{ id: createId("page"), name: "Home", path: "/", rootId: root.id }],
    nodes: { [root.id]: root },
  };
}

/** Validates unknown data (e.g. an uploaded file) as a DesignDocument. */
export function parseDocument(data: unknown) {
  return DesignDocumentSchema.safeParse(data);
}

export function isRootNode(doc: DesignDocument, id: string): boolean {
  return doc.pages.some((p) => p.rootId === id);
}

export function findParentId(doc: DesignDocument, id: string): string | null {
  for (const node of Object.values(doc.nodes)) {
    if (node.children.includes(id)) return node.id;
  }
  return null;
}

/** True if `maybeDescendant` is `ancestorId` or lives somewhere inside it. */
export function isDescendant(doc: DesignDocument, ancestorId: string, maybeDescendant: string): boolean {
  if (ancestorId === maybeDescendant) return true;
  const node = doc.nodes[ancestorId];
  return !!node && node.children.some((c) => isDescendant(doc, c, maybeDescendant));
}

function withChildren(doc: DesignDocument, parentId: string, fn: (children: string[]) => string[]): DesignDocument {
  const parent = doc.nodes[parentId];
  if (!parent) return doc;
  return { ...doc, nodes: { ...doc.nodes, [parentId]: { ...parent, children: fn([...parent.children]) } } };
}

export function insertNode(doc: DesignDocument, node: DesignNode, parentId: string, index?: number): DesignDocument {
  const parent = doc.nodes[parentId];
  if (!parent || parent.type !== "container") return doc;
  const withNode = { ...doc, nodes: { ...doc.nodes, [node.id]: node } };
  return withChildren(withNode, parentId, (children) => {
    children.splice(index ?? children.length, 0, node.id);
    return children;
  });
}

/** Removes a node and everything inside it. Page roots cannot be removed. */
export function removeNode(doc: DesignDocument, id: string): DesignDocument {
  if (isRootNode(doc, id) || !doc.nodes[id]) return doc;
  const parentId = findParentId(doc, id);
  const nodes = { ...doc.nodes };
  const drop = (nid: string) => {
    nodes[nid]?.children.forEach(drop);
    delete nodes[nid];
  };
  drop(id);
  const next = { ...doc, nodes };
  return parentId ? withChildren(next, parentId, (c) => c.filter((x) => x !== id)) : next;
}

/** Moves a node to `index` inside `newParentId`. */
export function moveNode(doc: DesignDocument, id: string, newParentId: string, index: number): DesignDocument {
  const target = doc.nodes[newParentId];
  if (!target || target.type !== "container") return doc;
  if (isRootNode(doc, id) || isDescendant(doc, id, newParentId)) return doc; // can't drop into itself
  const oldParentId = findParentId(doc, id);
  if (!oldParentId) return doc;

  let insertAt = index;
  const oldIndex = doc.nodes[oldParentId]!.children.indexOf(id);
  if (oldParentId === newParentId && oldIndex < index) insertAt -= 1;

  const removed = withChildren(doc, oldParentId, (c) => c.filter((x) => x !== id));
  return withChildren(removed, newParentId, (c) => {
    c.splice(insertAt, 0, id);
    return c;
  });
}

/** Deep-copies a node subtree with fresh IDs and inserts it right after the original. */
export function duplicateNode(doc: DesignDocument, id: string): { doc: DesignDocument; newId: string | null } {
  const parentId = findParentId(doc, id);
  if (!parentId) return { doc, newId: null };
  const nodes = { ...doc.nodes };
  const copy = (nid: string): string => {
    const original = doc.nodes[nid]!;
    const newId = createId(original.type);
    nodes[newId] = { ...original, id: newId, children: original.children.map(copy) } as DesignNode;
    return newId;
  };
  const newId = copy(id);
  const index = doc.nodes[parentId]!.children.indexOf(id) + 1;
  const next = withChildren({ ...doc, nodes }, parentId, (c) => {
    c.splice(index, 0, newId);
    return c;
  });
  return { doc: next, newId };
}

export function updateProps(doc: DesignDocument, id: string, props: Record<string, unknown>): DesignDocument {
  const node = doc.nodes[id];
  if (!node) return doc;
  const updated = { ...node, props: { ...node.props, ...props } } as DesignNode;
  return { ...doc, nodes: { ...doc.nodes, [id]: updated } };
}

export function updateStyle(doc: DesignDocument, id: string, style: Partial<Style>): DesignDocument {
  const node = doc.nodes[id];
  if (!node) return doc;
  const merged: Style = { ...node.style, ...style };
  // Remove keys set to undefined so the JSON stays clean
  for (const key of Object.keys(merged) as (keyof Style)[]) {
    if (merged[key] === undefined) delete merged[key];
  }
  return { ...doc, nodes: { ...doc.nodes, [id]: { ...node, style: merged } } };
}

export function addPage(doc: DesignDocument, name: string): { doc: DesignDocument; page: Page } {
  const root = createNode("container");
  root.style = { padding: 32 };
  const slug = name.trim().toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)/g, "") || "page";
  const page: Page = { id: createId("page"), name, path: `/${slug}`, rootId: root.id };
  return {
    doc: { ...doc, pages: [...doc.pages, page], nodes: { ...doc.nodes, [root.id]: root } },
    page,
  };
}

export function removePage(doc: DesignDocument, pageId: string): DesignDocument {
  const page = doc.pages.find((p) => p.id === pageId);
  if (!page || doc.pages.length <= 1) return doc;
  const nodes = { ...doc.nodes };
  const drop = (nid: string) => {
    nodes[nid]?.children.forEach(drop);
    delete nodes[nid];
  };
  drop(page.rootId);
  return { ...doc, pages: doc.pages.filter((p) => p.id !== pageId), nodes };
}
