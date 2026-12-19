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
/** Ready-made tables to start from. */
/** Stand-in logos for a new Logo strip (simple grey wordmarks, until the real ones are uploaded). */
export const logoWordmark = (name: string, mark = "", color = "#374151") => {
  const text = `${mark ? `${mark} ` : ""}${name}`.replace(/[<>&"]/g, "");
  const fill = /^#[0-9a-f]{3,8}$/i.test(color) ? color : "#374151";
  const width = 12 + text.length * 16;
  return `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="40" viewBox="0 0 ${width} 40"><text x="0" y="29" font-family="Arial,Helvetica,sans-serif" font-size="26" font-weight="700" fill="${fill}">${text}</text></svg>`)}`;
};
const wordmark = (name: string, mark: string) => logoWordmark(name, mark);
export const PLACEHOLDER_LOGOS: { src: string; alt: string }[] = [
  ["Northwind", "◆"], ["Lumen", "●"], ["Oakline", "▲"], ["Bramble", "✦"], ["Harbor", "■"],
].map(([name, mark]) => ({ src: wordmark(name!, mark!), alt: `${name} (logo)` }));

export const OPENING_HOURS = [["Monday", "Closed"], ["Tuesday", "9:00 – 18:00"], ["Wednesday", "9:00 – 18:00"], ["Thursday", "9:00 – 20:00"], ["Friday", "9:00 – 20:00"], ["Saturday", "10:00 – 16:00"], ["Sunday", "Closed"]];
export const TABLE_STARTS: { id: string; label: string; caption: string; rows: string[][]; headerRow?: boolean; headerCol?: boolean; today?: boolean; alignLast?: boolean }[] = [
  { id: "hours", label: "Opening hours", caption: "Opening hours", rows: OPENING_HOURS, headerCol: true, today: true, alignLast: true },
  { id: "prices", label: "Price list", caption: "Prices", rows: [["Service", "Time", "Price"], ["Haircut", "45 min", "$40"], ["Color", "2 h", "$95"], ["Blow-dry", "30 min", "$30"]], headerRow: true, alignLast: true },
  { id: "compare", label: "Comparison", caption: "Plans compared", rows: [["", "Basic", "Plus", "Pro"], ["Visits a month", "4", "8", "Unlimited"], ["Guest passes", "—", "1", "4"], ["Personal coaching", "—", "—", "✓"]], headerRow: true, headerCol: true },
  { id: "timetable", label: "Class timetable", caption: "Class timetable", rows: [["", "Morning", "Evening"], ["Mon", "Yoga 7:00", "HIIT 18:30"], ["Wed", "Pilates 7:00", "Spin 18:30"], ["Fri", "Yoga 7:00", "Boxing 18:30"]], headerRow: true, headerCol: true, today: true },
];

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
    case "steps":
      return { ...common, type, props: { look: "row", marker: "number", accent: true, items: [
        { title: "Book online", text: "Pick a time that suits you in under a minute." },
        { title: "Come in", text: "We'll take care of everything while you relax." },
        { title: "Leave happy", text: "Walk out feeling great, and book your next visit." },
      ] }, style: { maxWidth: 1000 } };
    case "share":
      return { ...common, type, props: { label: "Share", targets: ["native", "whatsapp", "facebook", "x", "email", "copy"], look: "brand", shape: "circle" }, style: {} };
    case "toc":
      return { ...common, type, props: { title: "On this page", depth: "h2", numbered: false, look: "box" }, style: { maxWidth: 720 } };
    case "icon":
      return { ...common, type, props: { name: "star", size: 40, shape: "circle", weight: "regular" }, style: {} };
    case "plans":
      return { ...common, type, props: { badge: "Most popular", look: "cards", plans: [
        { name: "Basic", price: "$29", period: "/month", blurb: "Everything you need to get started.", features: ["One visit a month", "Online booking", "Email support"], button: { label: "Choose Basic", href: "" } },
        { name: "Plus", price: "$59", period: "/month", blurb: "Our most loved plan.", features: ["Two visits a month", "Priority booking", "10% off products", "Phone support"], button: { label: "Choose Plus", href: "" }, featured: true },
        { name: "Premium", price: "$99", period: "/month", blurb: "For the full experience.", features: ["Unlimited visits", "Priority booking", "20% off products", "A free gift every month"], button: { label: "Choose Premium", href: "" } },
      ] }, style: { maxWidth: 1080 } };
    case "logos":
      return { ...common, type, props: { logos: PLACEHOLDER_LOGOS.map((l) => ({ ...l })), look: "row", height: 40, gap: 48, grey: true }, style: { maxWidth: 1120 } };
    case "quote":
      return { ...common, type, props: { quote: "The best experience I've had in years. Friendly, on time, and the results speak for themselves.", name: "Jamie R.", role: "Customer since 2024", stars: 5, look: "card" },
        style: { maxWidth: 520 } };
    case "gallery":
      return { ...common, type, props: {
        photos: [1, 2, 3, 4, 5, 6].map((i) => ({ src: `https://picsum.photos/seed/kiki-gallery-${i}/1200/900`, alt: `Gallery photo ${i}` })),
        layout: "grid", columns: 3, ratio: "4:3", gap: 12, radius: 10, lightbox: true, captions: "none",
      }, style: { maxWidth: 1120 } };
    case "ticker":
      return { ...common, type, props: { items: ["Free delivery over $50", "New arrivals every week", "Book online in seconds"], separator: "star", speed: "normal", direction: "left", uppercase: true },
        style: { backgroundColor: "#111827", color: "#ffffff", paddingY: 14, fontSize: 18, fontWeight: 700, letterSpacing: 0.04 } };
    case "list":
      return { ...common, type, props: { items: ["Free consultation", "No hidden fees", "Same-week appointments", "Satisfaction guaranteed"], marker: "check", circle: true, accent: true, columns: 1, spacing: "normal" },
        style: { maxWidth: 560 } };
    case "stat":
      return { ...common, type, props: { value: 500, decimals: 0, suffix: "+", label: "Happy clients", countUp: true, look: "plain", size: "m", accent: true },
        style: { textAlign: "center" } };
    case "compare":
      return { ...common, type, props: {
        before: "https://picsum.photos/seed/kiki-before/1200/900?grayscale", beforeAlt: "The room before",
        after: "https://picsum.photos/seed/kiki-before/1200/900", afterAlt: "The room after",
        beforeLabel: "Before", afterLabel: "After", start: 50, ratio: "4:3",
      }, style: { borderRadius: 12, maxWidth: 720 } };
    case "table":
      return { ...common, type, props: { rows: OPENING_HOURS.map((r) => [...r]), headerCol: true, look: "lines", alignLast: true, today: true, caption: "Opening hours" }, style: { maxWidth: 520 } };
    case "search":
      return { ...common, type, props: { placeholder: "Search this site" }, style: { maxWidth: 480 } };
    case "spacer":
      return { ...common, type, props: { height: 48 } };
    case "faq":
      return {
        ...common,
        type,
        props: {
          items: [
            { q: "What are your opening hours?", a: "We're open Tuesday to Sunday, 9am to 6pm." },
            { q: "Do I need to book ahead?", a: "Walk-ins are welcome, but booking ahead guarantees your spot." },
            { q: "Where can I park?", a: "There's free parking right behind the building." },
          ],
          look: "cards",
          openFirst: true,
        },
        style: { maxWidth: 760 },
      };
    case "slideshow":
      return {
        ...common,
        type,
        props: {
          slides: [1, 2, 3].map((n) => ({ src: `https://picsum.photos/seed/kiki-slide-${n}/1600/900`, alt: `Slide ${n}` })),
          ratio: "16:9",
          autoplay: 5,
          arrows: true,
          dots: true,
        },
        style: { borderRadius: 12 },
      };
    case "countdown":
      return {
        ...common,
        type,
        props: { to: new Date(Date.now() + 7 * 86_400_000).toISOString(), label: "Until our grand opening", done: "We're open! Come see us.", look: "boxes" },
      };
    case "form":
      return {
        ...common,
        type,
        props: {
          title: "Contact us",
          fields: [
            { id: "name", label: "Your name", type: "name", required: true },
            { id: "email", label: "Email", type: "email", required: true },
            { id: "message", label: "How can we help?", type: "message", required: true },
          ],
          button: "Send message",
          success: "Thanks! We got your message and will get back to you soon.",
        },
        style: { maxWidth: 560 },
      };
    case "divider":
      return { ...common, type, props: { thickness: 1, lineStyle: "solid", width: 100 }, style: { paddingY: 16 } };
    case "video":
      return { ...common, type, props: { url: "https://www.youtube.com/watch?v=aqz-KE-bpKQ", title: "Video" } };
    case "map":
      return { ...common, type, props: { address: "Times Square, New York", zoom: 15 }, style: { height: 360, borderRadius: 12 } };
    case "social":
      return {
        ...common,
        type,
        props: { links: [{ network: "instagram", url: "https://instagram.com/" }, { network: "facebook", url: "https://facebook.com/" }, { network: "tiktok", url: "https://tiktok.com/" }], look: "brand", shape: "circle" },
      };
    case "plugin":
      return {
        ...common,
        type,
        props: { kind: plugin?.kind ?? "unknown", settings: { ...(plugin?.settings ?? {}) } },
      };
    case "component":
      return { ...common, type, props: { componentId: "" } };
    case "collection":
      return { ...common, type, props: { collectionId: "", templateId: "", columns: 3, gap: 24 }, style: { paddingY: 48, paddingX: 24 } };
    case "embed":
      return { ...common, type, props: { code: "", title: "Booking calendar", height: 640 } };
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

/** A page's top block, or a component original's top block (neither can be moved or deleted on its own). */
export function isRootNode(doc: DesignDocument, id: string): boolean {
  return doc.pages.some((p) => p.rootId === id) || !!doc.components?.some((c) => c.rootId === id) || !!doc.experiments?.some((e) => e.variantId === id)
    || Object.values(doc.nodes).some((n) => n.type === "collection" && n.props.templateId === id); // a list's card design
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
  const lists: string[] = [];
  const drop = (nid: string) => {
    const n = nodes[nid];
    if (n?.type === "collection") lists.push(n.props.templateId);
    n?.children.forEach(drop);
    delete nodes[nid];
  };
  drop(id);
  // A collection list's card design goes with it (unless another list still uses it)
  for (const t of lists) if (!Object.values(nodes).some((n) => n.type === "collection" && n.props.templateId === t)) drop(t);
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


/** A block (and everything inside it) lifted out, for copy and paste. */
export interface Fragment {
  rootId: string;
  nodes: Record<string, DesignNode>;
}

export function copyFragment(doc: DesignDocument, id: string): Fragment | null {
  if (!doc.nodes[id]) return null;
  const nodes: Record<string, DesignNode> = {};
  const take = (nid: string) => {
    const n = doc.nodes[nid];
    if (!n) return;
    nodes[nid] = n;
    n.children.forEach(take);
  };
  take(id);
  return { rootId: id, nodes };
}

/** Puts a copied block into a container (fresh IDs every time, so it can be pasted again and again). */
export function pasteFragment(doc: DesignDocument, fragment: Fragment, parentId: string, index?: number): { doc: DesignDocument; newId: string | null } {
  const parent = doc.nodes[parentId];
  if (!parent || parent.type !== "container" || !fragment.nodes[fragment.rootId]) return { doc, newId: null };
  const nodes = { ...doc.nodes };
  const copy = (nid: string): string => {
    const original = fragment.nodes[nid]!;
    const newId = createId(original.type);
    nodes[newId] = { ...original, id: newId, children: original.children.filter((c) => fragment.nodes[c]).map(copy) } as DesignNode;
    return newId;
  };
  const newId = copy(fragment.rootId);
  const next = withChildren({ ...doc, nodes }, parentId, (c) => {
    c.splice(index ?? c.length, 0, newId);
    return c;
  });
  return { doc: next, newId };
}

/** A fresh copy of a fragment (new IDs), ready to insert. */
export function cloneFragment(fragment: Fragment): Fragment {
  const nodes: Record<string, DesignNode> = {};
  const copy = (nid: string): string => {
    const original = fragment.nodes[nid]!;
    const newId = createId(original.type);
    nodes[newId] = { ...original, id: newId, children: original.children.filter((c) => fragment.nodes[c]).map(copy) } as DesignNode;
    return newId;
  };
  return { rootId: copy(fragment.rootId), nodes };
}

/** Where a block sent to a page goes: at the end, but above the page's footer (a last section with no heading, form or live block, and little text) and above sections shown at the bottom of every page. */
export function landingIndex(doc: DesignDocument, rootId: string): number {
  const kids = doc.nodes[rootId]?.children ?? [];
  const has = (id: string, test: (n: DesignNode) => boolean): boolean => {
    const n = doc.nodes[id];
    return !!n && (test(n) || n.children.some((c) => has(c, test)));
  };
  const words = (id: string): number => {
    const n = doc.nodes[id];
    if (!n) return 0;
    const own = n.type === "text" || n.type === "heading" ? n.props.text.length : 0;
    return own + n.children.reduce((s, c) => s + words(c), 0);
  };
  let i = kids.length;
  while (i > 0) {
    const n = doc.nodes[kids[i - 1]!];
    if (n?.type === "container" && n.props.everyPage === "bottom") { i--; continue; }
    break;
  }
  const last = kids[i - 1] && doc.nodes[kids[i - 1]!];
  const footerish = !!last && last.type === "container" && i >= 2 && !has(last.id, (n) => n.type === "heading" || n.type === "form" || n.type === "plugin" || n.type === "collection") && words(last.id) < 400;
  return footerish ? i - 1 : i;
}

/**
 * Copies or moves a block (and everything inside it) to another page, above that page's footer. A copy gets fresh
 * IDs; a move keeps them, so its A/B test, schedule and comments stay with it. Page tops can't be sent.
 */
export function sendToPage(doc: DesignDocument, id: string, pageId: string, mode: "copy" | "move"): { doc: DesignDocument; newId: string | null } {
  const page = doc.pages.find((p) => p.id === pageId);
  if (!page || !doc.nodes[id] || isRootNode(doc, id) || isDescendant(doc, id, page.rootId)) return { doc, newId: null };
  if (mode === "copy") {
    const fragment = copyFragment(doc, id);
    return fragment ? pasteFragment(doc, fragment, page.rootId, landingIndex(doc, page.rootId)) : { doc, newId: null };
  }
  const from = findParentId(doc, id);
  if (!from) return { doc, newId: null };
  if (isDescendant(doc, page.rootId, id)) return { doc, newId: null }; // already on that page
  const lifted = withChildren(doc, from, (c) => c.filter((x) => x !== id));
  const at = landingIndex(lifted, page.rootId);
  return { doc: withChildren(lifted, page.rootId, (c) => { c.splice(at, 0, id); return c; }), newId: id };
}
