/**
 * A tiny builder for writing designs as nested trees, e.g.
 *   col([h("Hello", 1), p("World"), btn("Go")])
 * `buildDocument` flattens the tree into the editor's flat node map with fresh IDs.
 */
import { createId, type DesignDocument, type DesignNode, type NodeType, type Style } from "@kiki-studio/schema";

type ContainerProps = Extract<DesignNode, { type: "container" }>["props"];

export interface Spec {
  type: NodeType;
  props: Record<string, unknown>;
  style: Style;
  children: Spec[];
}

/** Lets templates write `cond && block` inside child lists. */
export type Child = Spec | null | undefined | false | "";
const clean = (children: Child[]): Spec[] => children.filter((c): c is Spec => !!c);

export const box = (props: Partial<ContainerProps>, style: Style, children: Child[]): Spec => ({
  type: "container",
  props: { direction: "column", gap: 16, ...props },
  style,
  children: clean(children),
});

export const col = (children: Child[], style: Style = {}, props: Partial<ContainerProps> = {}): Spec =>
  box({ direction: "column", gap: 16, ...props }, style, children);

export const row = (children: Child[], style: Style = {}, props: Partial<ContainerProps> = {}): Spec =>
  box({ direction: "row", gap: 24, wrap: true, ...props }, style, children);

export const h = (text: string, level: 1 | 2 | 3 = 2, style: Style = {}): Spec => ({
  type: "heading",
  props: { text, level },
  style,
  children: [],
});

export const p = (text: string, style: Style = {}): Spec => ({ type: "text", props: { text }, style, children: [] });

export const btn = (label: string, href = "#/", style: Style = {}): Spec => ({
  type: "button",
  props: { label, href },
  style,
  children: [],
});

/** `seed` picks a consistent stock photo; pass a full URL to use your own. */
export const img = (seed: string, alt: string, style: Style = {}): Spec => ({
  type: "image",
  props: { src: seed.startsWith("http") ? seed : `https://picsum.photos/seed/${seed}/1200/800`, alt },
  style,
  children: [],
});

function stripUndefined(style: Style): Style {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(style)) if (v !== undefined) out[k] = v;
  return out as Style;
}

/** Turns one section (a Spec tree) into editor nodes with fresh IDs, for inserting into a page. */
export function specToNodes(spec: Spec): { rootId: string; nodes: Record<string, DesignNode> } {
  const nodes: Record<string, DesignNode> = {};
  return { rootId: flatten(spec, nodes), nodes };
}

function flatten(spec: Spec, nodes: Record<string, DesignNode>): string {
  const id = createId(spec.type);
  const children = spec.children.map((child) => flatten(child, nodes));
  nodes[id] = { id, type: spec.type, props: spec.props, style: stripUndefined(spec.style), children } as DesignNode;
  return id;
}

export interface PageSpec {
  name: string;
  path: string;
  body: Child[];
}

export function buildDocument(o: {
  name: string;
  primaryColor: string;
  fontFamily: string;
  background: string;
  textColor: string;
  pages: PageSpec[];
  targets?: DesignDocument["targets"];
}): DesignDocument {
  const nodes: Record<string, DesignNode> = {};
  const pages = o.pages.map((page) => {
    const rootId = flatten(
      col(page.body, { backgroundColor: o.background, color: o.textColor, minHeight: 600 }, { gap: 0 }),
      nodes,
    );
    return { id: createId("page"), name: page.name, path: page.path, rootId };
  });
  return {
    version: 1,
    id: createId("doc"),
    name: o.name,
    theme: { primaryColor: o.primaryColor, fontFamily: o.fontFamily },
    targets: o.targets ?? { web: true, desktop: true, mobile: false },
    pages,
    nodes,
  };
}
