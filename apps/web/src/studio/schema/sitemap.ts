/**
 * The site map: pages as a tree by their addresses (/services/hair sits under /services), moving pages
 * around (addresses and every link to them update), duplicating, and menus that match the map.
 */
import { createId } from "./ops";
import { redirectMoved } from "./redirects";
import type { DesignDocument, DesignNode, MenuItem, Page } from "./schema";

export interface PageTreeNode { page: Page; children: PageTreeNode[] }

const clean = (path: string) => "/" + path.trim().replace(/^\/+|\/+$/g, "");
export const lastSegment = (path: string) => clean(path).split("/").filter(Boolean).pop() ?? "page";
export const slugify = (text: string) => text.trim().toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 60) || "page";

/** A page's parent in the map: the page with the longest address that starts its own; Home for top-level pages. */
function parentOf(pages: Page[], page: Page): Page | undefined {
  if (page === pages[0]) return undefined;
  let best: Page | undefined;
  for (const p of pages) {
    if (p === page || p.path === "/" || p === pages[0]) continue;
    if (page.path.startsWith(p.path + "/") && (!best || p.path.length > best.path.length)) best = p;
  }
  return best ?? pages[0];
}

/** Home at the top; every other page under the page its address sits under (in the design's page order). */
export function pageTree(doc: DesignDocument): PageTreeNode {
  const nodes = new Map(doc.pages.map((p) => [p.id, { page: p, children: [] as PageTreeNode[] }]));
  for (const p of doc.pages.slice(1)) nodes.get(parentOf(doc.pages, p)!.id)!.children.push(nodes.get(p.id)!);
  return nodes.get(doc.pages[0]!.id)!;
}

function flatten(tree: PageTreeNode): Page[] {
  return [tree.page, ...tree.children.flatMap(flatten)];
}

/** An address no other page uses ("/about", "/about-2"…). */
export function uniquePath(doc: DesignDocument, wanted: string, except?: string): string {
  const base = clean(wanted) === "/" ? "/page" : clean(wanted);
  let path = base;
  for (let n = 2; doc.pages.some((p) => p.path === path && p.id !== except); n++) path = `${base}-${n}`;
  return path;
}

/** Changes links from old addresses to new ones everywhere: buttons, menus, slides and component copies' own links. */
export function rewriteLinks(doc: DesignDocument, moved: Map<string, string>): DesignDocument {
  if (!moved.size) return doc;
  const fix = (href: string | undefined): string | undefined => {
    if (!href?.startsWith("#/")) return href;
    const [path, rest = ""] = href.slice(1).split(/(?=[?#])/);
    const p = path || "/";
    if (moved.has(p)) return "#" + moved.get(p)! + rest;
    // Links into a moved page's sub-pages follow too
    for (const [from, to] of moved) if (from !== "/" && p.startsWith(from + "/")) return "#" + to + p.slice(from.length) + rest;
    return href;
  };
  const item = (i: MenuItem): MenuItem => ({ ...i, href: fix(i.href)!, children: i.children?.map((c) => ({ ...c, href: fix(c.href)! })) });
  let changed = false;
  const nodes: Record<string, DesignNode> = {};
  for (const [id, n] of Object.entries(doc.nodes)) {
    let next: DesignNode = n;
    if (n.type === "button" && fix(n.props.href) !== n.props.href) next = { ...n, props: { ...n.props, href: fix(n.props.href)! } };
    if (n.type === "menu") {
      const items = n.props.items.map(item);
      const cta = n.props.cta && { ...n.props.cta, href: fix(n.props.cta.href)! };
      if (JSON.stringify(items) !== JSON.stringify(n.props.items) || JSON.stringify(cta) !== JSON.stringify(n.props.cta)) next = { ...n, props: { ...n.props, items, cta } };
    }
    if (n.type === "slideshow" && n.props.slides.some((s) => fix(s.href) !== s.href)) next = { ...n, props: { ...n.props, slides: n.props.slides.map((s) => ({ ...s, href: fix(s.href) })) } };
    if (n.type === "icon" && fix(n.props.href) !== n.props.href) next = { ...n, props: { ...n.props, href: fix(n.props.href) } };
    if (n.type === "plans" && n.props.plans.some((pl) => pl.button && fix(pl.button.href) !== pl.button.href))
      next = { ...n, props: { ...n.props, plans: n.props.plans.map((pl) => (pl.button ? { ...pl, button: { ...pl.button, href: fix(pl.button.href)! } } : pl)) } };
    if (n.type === "logos" && n.props.logos.some((l) => fix(l.href) !== l.href)) next = { ...n, props: { ...n.props, logos: n.props.logos.map((l) => ({ ...l, href: fix(l.href) })) } };
    if (n.type === "component" && n.props.overrides) {
      const o = Object.fromEntries(Object.entries(n.props.overrides).map(([k, v]) => [k, v.href !== undefined ? { ...v, href: fix(v.href) } : v]));
      if (JSON.stringify(o) !== JSON.stringify(n.props.overrides)) next = { ...n, props: { ...n.props, overrides: o } };
    }
    if (next !== n) changed = true;
    nodes[id] = next;
  }
  return changed ? { ...doc, nodes } : doc;
}

/** Gives a page a new address: its sub-pages move with it, and every link to them follows. */
export function changePath(doc: DesignDocument, pageId: string, wanted: string, options: { redirect?: boolean } = {}): DesignDocument {
  const page = doc.pages.find((p) => p.id === pageId);
  if (!page || page === doc.pages[0]) return doc;
  const to = uniquePath(doc, wanted, pageId);
  if (to === page.path) return doc;
  const from = page.path;
  const moved = new Map<string, string>();
  const pages = doc.pages.map((p) => {
    if (p.id === pageId) { moved.set(p.path, to); return { ...p, path: to }; }
    if (from !== "/" && p.path.startsWith(from + "/")) { const np = to + p.path.slice(from.length); moved.set(p.path, np); return { ...p, path: np }; }
    return p;
  });
  // An item page ("/team/:item"): links to its items ("/team/alex") follow, unless a real page sits at the old base
  if (page.collection) {
    const oldBase = from.replace(/\/:item$/, ""), newBase = to.replace(/\/:item$/, "");
    if (oldBase !== newBase && !doc.pages.some((p) => p.path === oldBase)) moved.set(oldBase, newBase);
  }
  const out = rewriteLinks({ ...doc, pages }, moved);
  // Old addresses send people on to the new ones (links they saved, Google's results)
  return options.redirect === false ? out : redirectMoved(out, moved);
}

/**
 * Moves a page in the map: under another page (or top level when `parentId` is Home), at a position among
 * that page's sub-pages. Its address (and its sub-pages') change to match, and links follow.
 */
export function movePage(doc: DesignDocument, pageId: string, parentId: string, index: number): DesignDocument {
  const home = doc.pages[0]!;
  if (pageId === home.id) return doc;
  const tree = pageTree(doc);
  const find = (t: PageTreeNode, id: string): PageTreeNode | undefined => (t.page.id === id ? t : t.children.map((c) => find(c, id)).find(Boolean));
  const moving = find(tree, pageId);
  const target = find(tree, parentId);
  if (!moving || !target || find(moving, parentId)) return doc; // not into itself or its own sub-pages
  // Take it out of its parent, put it in the new one
  const detach = (t: PageTreeNode): boolean => {
    const i = t.children.findIndex((c) => c.page.id === pageId);
    if (i >= 0) { t.children.splice(i, 1); return true; }
    return t.children.some(detach);
  };
  const oldParent = doc.pages.find((p) => parentOf(doc.pages, doc.pages.find((x) => x.id === pageId)!)?.id === p.id);
  const oldIndex = oldParent ? find(tree, oldParent.id)!.children.findIndex((c) => c.page.id === pageId) : -1;
  detach(tree);
  const at = oldParent?.id === parentId && oldIndex >= 0 && oldIndex < index ? index - 1 : index;
  target.children.splice(Math.max(0, Math.min(at, target.children.length)), 0, moving);
  let next: DesignDocument = { ...doc, pages: flatten(tree) };
  // New address: under the parent's address (top level when the parent is Home)
  const base = target.page.id === home.id ? "" : target.page.path;
  const wanted = `${base}/${lastSegment(moving.page.path)}`;
  if (wanted !== moving.page.path) next = changePath(next, pageId, wanted);
  return next;
}

/** A copy of a page (new block IDs), right after it in the map. */
export function duplicatePage(doc: DesignDocument, pageId: string): { doc: DesignDocument; page: Page | null } {
  const page = doc.pages.find((p) => p.id === pageId);
  if (!page) return { doc, page: null };
  const nodes = { ...doc.nodes };
  const copy = (id: string): string => {
    const n = doc.nodes[id]!;
    const newId = createId(n.type);
    nodes[newId] = { ...n, id: newId, children: n.children.filter((c) => doc.nodes[c]).map(copy) } as DesignNode;
    return newId;
  };
  const rootId = copy(page.rootId);
  const base = page === doc.pages[0] ? "/home-copy" : `${page.path}-copy`;
  const dup: Page = { ...page, id: createId("page"), name: `${page.name} (copy)`, path: uniquePath(doc, base), rootId, seo: undefined };
  const i = doc.pages.indexOf(page);
  return { doc: { ...doc, nodes, pages: [...doc.pages.slice(0, i + 1), dup, ...doc.pages.slice(i + 1)] }, page: dup };
}

/** Every page address something links to (menus, buttons, slides), to spot pages nobody can reach. */
export function linkedPaths(doc: DesignDocument): Set<string> {
  const out = new Set<string>();
  const add = (href: string | undefined) => { if (href?.startsWith("#/")) out.add(href.slice(1).split(/[?#]/)[0] || "/"); };
  for (const n of Object.values(doc.nodes)) {
    if (n.type === "button") add(n.props.href);
    if (n.type === "menu") { n.props.items.forEach((i) => { add(i.href); i.children?.forEach((c) => add(c.href)); }); add(n.props.cta?.href); }
    if (n.type === "slideshow") n.props.slides.forEach((s) => add(s.href));
    if (n.type === "icon") add(n.props.href);
    if (n.type === "plans") n.props.plans.forEach((pl) => add(pl.button?.href));
    if (n.type === "logos") n.props.logos.forEach((l) => add(l.href));
    if (n.type === "component") Object.values(n.props.overrides ?? {}).forEach((o) => add(o.href));
  }
  return out;
}

/** The menu's links as the map shows them: top-level pages, with their sub-pages as drop-downs. Other links are kept. */
export function menuFromMap(doc: DesignDocument, current: MenuItem[]): MenuItem[] {
  const tree = pageTree(doc);
  // Item pages and the Not found page aren't menu links
  const prune = (t: PageTreeNode): PageTreeNode => ({ ...t, children: t.children.filter((c) => !c.page.collection && c.page.id !== doc.notFoundPage).map(prune) });
  const shown = prune(tree);
  const isPage = (href: string) => href.startsWith("#/") && doc.pages.some((p) => p.path === (href.slice(1).split(/[?#]/)[0] || "/"));
  const others = current.filter((i) => !isPage(i.href) && !i.children?.some((c) => isPage(c.href)));
  const items: MenuItem[] = [
    { label: shown.page.name, href: "#/" },
    ...shown.children.map((c) => ({
      label: c.page.name.slice(0, 60),
      href: `#${c.page.path}`,
      ...(c.children.length ? { children: flatten({ page: c.page, children: c.children }).slice(1).slice(0, 12).map((s) => ({ label: s.name.slice(0, 60), href: `#${s.path}` })) } : {}),
    })),
  ];
  return [...items, ...others].slice(0, 12);
}

/** Every menu on the site set to match the map. */
export function syncMenus(doc: DesignDocument): DesignDocument {
  let changed = false;
  const nodes: Record<string, DesignNode> = {};
  for (const [id, n] of Object.entries(doc.nodes)) {
    if (n.type === "menu") {
      const items = menuFromMap(doc, n.props.items);
      if (JSON.stringify(items) !== JSON.stringify(n.props.items)) { nodes[id] = { ...n, props: { ...n.props, items } }; changed = true; continue; }
    }
    nodes[id] = n;
  }
  return changed ? { ...doc, nodes } : doc;
}

/** Whether an address is one the host serves itself (e.g. a store's /menu or /book): a page there can't be reached. */
export const isReserved = (path: string, reserved: string[] | undefined) =>
  !!reserved?.some((r) => r !== "/" && (path === r || path.startsWith(r + "/")));

/** Moves pages off addresses the host serves itself ("/menu" → "/our-menu"); links follow. */
export function avoidReserved(doc: DesignDocument, reserved: string[] | undefined): DesignDocument {
  if (!reserved?.length) return doc;
  let out = doc;
  for (const p of doc.pages.slice(1)) {
    if (!isReserved(p.path, reserved)) continue;
    const seg = p.path.split("/").filter(Boolean);
    seg[0] = `our-${seg[0]}`;
    out = changePath(out, p.id, "/" + seg.join("/"), { redirect: false }); // the host serves the old address itself
  }
  return out;
}

// ---------- Section links ("#/services#prices": the Services page, scrolled to its Prices section) ----------

/** A design link split into its page path and section name. */
export function splitHref(href: string): { path: string; anchor: string | null } {
  const body = href.startsWith("#") ? href.slice(1) : href;
  const [pathPart, anchor] = body.split("#");
  return { path: (pathPart ?? "").split("?")[0] || "/", anchor: anchor || null };
}

/** The sections on a page that have a name for links (in page order), with a readable label. */
export function sectionAnchors(doc: DesignDocument, pageId: string): { anchor: string; label: string }[] {
  const page = doc.pages.find((p) => p.id === pageId);
  if (!page) return [];
  const out: { anchor: string; label: string }[] = [];
  const firstWords = (id: string): string | undefined => {
    const n = doc.nodes[id];
    if (!n) return undefined;
    if (n.type === "heading") return n.props.text;
    for (const c of n.children) { const w = firstWords(c); if (w) return w; }
    return undefined;
  };
  const walk = (id: string) => {
    const n = doc.nodes[id];
    if (!n) return;
    if (n.type === "container" && n.props.anchor && !n.props.popup) out.push({ anchor: n.props.anchor, label: firstWords(id)?.slice(0, 40) ?? n.props.anchor });
    n.children.forEach(walk);
  };
  walk(page.rootId);
  // Sections from Home shown on every page (a shared footer) can be linked to from anywhere
  const home = doc.pages[0];
  if (home && home.id !== pageId) {
    for (const id of doc.nodes[home.rootId]?.children ?? []) {
      const n = doc.nodes[id];
      if (n?.type === "container" && n.props.everyPage && n.props.anchor) out.push({ anchor: n.props.anchor, label: firstWords(id)?.slice(0, 40) ?? n.props.anchor });
    }
  }
  return out;
}

/** A link name for a section, from its first heading ("Our prices" → "our-prices"), not used elsewhere on the page. */
export function suggestAnchor(doc: DesignDocument, pageId: string, nodeId: string): string {
  const head = (id: string): string | undefined => {
    const n = doc.nodes[id];
    if (!n) return undefined;
    if (n.type === "heading") return n.props.text;
    for (const c of n.children) { const w = head(c); if (w) return w; }
    return undefined;
  };
  // The first few whole words of its heading ("Ship your idea this weekend" → "ship-your-idea")
  const words = (head(nodeId) ?? "section").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim().split(" ").filter(Boolean);
  let base = "";
  for (const w of words) { if ((base ? base.length + 1 : 0) + w.length > 24 || base.split("-").length >= 3) break; base = base ? `${base}-${w}` : w; }
  base = base || words[0]?.slice(0, 24) || "section";
  const taken = new Set(sectionAnchors(doc, pageId).map((a) => a.anchor));
  let name = /^[a-z0-9]/.test(base) ? base : `s-${base}`;
  for (let n = 2; taken.has(name); n++) name = `${base}-${n}`;
  return name;
}
