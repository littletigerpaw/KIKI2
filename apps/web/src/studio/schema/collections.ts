/**
 * Collections: lists of things a site shows many of (team members, services, testimonials, projects…), edited like a
 * simple spreadsheet and shown by collection list blocks. Each list draws every item with ONE card design (kept off
 * the page, like a component original); the card's blocks say which field they show (node.bind).
 */
import { createId, findParentId } from "./ops";
import type { Collection, CollectionField, CollectionItem, CollectionNode, DesignDocument, DesignNode, Page } from "./schema";

const pic = (seed: string) => `https://picsum.photos/seed/${seed}/800/600`;

export const COLLECTION_PRESETS: { id: string; name: string; icon: string; fields: CollectionField[]; items: Record<string, string>[] }[] = [
  { id: "team", name: "Team members", icon: "👥",
    fields: [{ key: "name", label: "Name", type: "text" }, { key: "role", label: "Role", type: "text" }, { key: "photo", label: "Photo", type: "image" }, { key: "bio", label: "Short bio", type: "longtext" }],
    items: [
      { name: "Alex Rivera", role: "Founder", photo: pic("kiki-team-1"), bio: "Started it all with a big idea and a small budget." },
      { name: "Sam Lee", role: "Manager", photo: pic("kiki-team-2"), bio: "Keeps everything running smoothly." },
      { name: "Jordan Kim", role: "Specialist", photo: pic("kiki-team-3"), bio: "Ten years of experience and counting." },
    ] },
  { id: "services", name: "Services", icon: "✦",
    fields: [{ key: "title", label: "Service", type: "text" }, { key: "price", label: "Price", type: "text" }, { key: "image", label: "Photo", type: "image" }, { key: "description", label: "Description", type: "longtext" }, { key: "link", label: "Link", type: "link" }],
    items: [
      { title: "First service", price: "From $40", image: pic("kiki-svc-1"), description: "A short description of what's included.", link: "#/" },
      { title: "Second service", price: "From $60", image: pic("kiki-svc-2"), description: "A short description of what's included.", link: "#/" },
      { title: "Third service", price: "From $80", image: pic("kiki-svc-3"), description: "A short description of what's included.", link: "#/" },
    ] },
  { id: "testimonials", name: "Testimonials", icon: "❝",
    fields: [{ key: "quote", label: "Quote", type: "longtext" }, { key: "name", label: "Who said it", type: "text" }, { key: "detail", label: "Detail", type: "text" }],
    items: [
      { quote: "Absolutely wonderful. I recommend them to everyone.", name: "Maria G.", detail: "Customer since 2021" },
      { quote: "Friendly, fast and great value.", name: "Tom W.", detail: "Regular" },
      { quote: "The best in town, hands down.", name: "Priya S.", detail: "First-timer" },
    ] },
  { id: "portfolio", name: "Portfolio", icon: "▨",
    fields: [{ key: "title", label: "Project", type: "text" }, { key: "image", label: "Photo", type: "image" }, { key: "summary", label: "Summary", type: "longtext" }, { key: "link", label: "Link", type: "link" }],
    items: [1, 2, 3, 4, 5, 6].map((n) => ({ title: `Project ${n}`, image: pic(`kiki-work-${n}`), summary: "What we made and why it worked.", link: "#/" })) },
  { id: "prices", name: "Price list", icon: "＄",
    fields: [{ key: "item", label: "Item", type: "text" }, { key: "price", label: "Price", type: "text" }, { key: "details", label: "Details", type: "text" }],
    items: [{ item: "Small", price: "$10", details: "What's included" }, { item: "Medium", price: "$15", details: "What's included" }, { item: "Large", price: "$20", details: "What's included" }] },
  { id: "events", name: "Events", icon: "📅",
    fields: [{ key: "title", label: "Event", type: "text" }, { key: "date", label: "Date", type: "text" }, { key: "image", label: "Photo", type: "image" }, { key: "description", label: "Description", type: "longtext" }, { key: "link", label: "Tickets link", type: "link" }],
    items: [
      { title: "Opening night", date: "Fri, June 6", image: pic("kiki-ev-1"), description: "Join us for music, drinks and good company.", link: "#/" },
      { title: "Workshop", date: "Sat, June 14", image: pic("kiki-ev-2"), description: "A hands-on morning for beginners.", link: "#/" },
      { title: "Summer party", date: "Sat, July 5", image: pic("kiki-ev-3"), description: "Our biggest night of the year.", link: "#/" },
    ] },
  { id: "blank", name: "Blank list", icon: "＋", fields: [{ key: "title", label: "Title", type: "text" }, { key: "text", label: "Text", type: "longtext" }], items: [{ title: "First item", text: "Write something here." }] },
];

export const fieldKey = (label: string, taken: string[]): string => {
  const base = label.toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_+|_+$/g, "").replace(/^(\d)/, "f$1").slice(0, 30) || "field";
  let key = /^[a-z]/.test(base) ? base : `f_${base}`;
  for (let n = 2; taken.includes(key); n++) key = `${base}_${n}`;
  return key;
};

export const findCollection = (doc: DesignDocument, id: string | undefined): Collection | undefined => (id ? doc.collections?.find((c) => c.id === id) : undefined);

/** A new collection (from a preset), added to the design. */
export function addCollection(doc: DesignDocument, presetId: string, name?: string): { doc: DesignDocument; collection: Collection } {
  const p = COLLECTION_PRESETS.find((x) => x.id === presetId) ?? COLLECTION_PRESETS[COLLECTION_PRESETS.length - 1]!;
  const collection: Collection = { id: createId("col"), name: (name ?? p.name).slice(0, 60), fields: p.fields.map((f) => ({ ...f })), items: p.items.map((values) => ({ id: createId("item"), values: { ...values } })) };
  return { doc: { ...doc, collections: [...(doc.collections ?? []), collection] }, collection };
}

export function updateCollection(doc: DesignDocument, id: string, change: (c: Collection) => Collection): DesignDocument {
  return { ...doc, collections: (doc.collections ?? []).map((c) => (c.id === id ? change(c) : c)) };
}

/** A card design made from the collection's fields: a photo on top, the title, a line, the longer text and a button. */
export function buildCardTemplate(c: Collection, look: { surface: string; text: string; muted: string; primary: string; onPrimary: string }): { rootId: string; nodes: Record<string, DesignNode> } {
  const nodes: Record<string, DesignNode> = {};
  const add = (n: DesignNode) => { nodes[n.id] = n; return n.id; };
  const f = (type: CollectionField["type"], skip: string[] = []) => c.fields.find((x) => x.type === type && !skip.includes(x.key));
  const image = f("image"), title = f("text"), sub = f("text", title ? [title.key] : []), long = f("longtext"), link = f("link");
  const quoteCard = !image && long && c.fields[0]?.type === "longtext";
  const inner: string[] = [];
  if (quoteCard && long) inner.push(add({ id: createId("text"), type: "text", props: { text: "" }, style: { fontSize: 18, lineHeight: 1.6, color: look.text }, children: [], bind: { text: long.key } }));
  if (title) inner.push(add({ id: createId("heading"), type: "heading", props: { text: "", level: 3 }, style: { color: look.text, textStyle: "h3" }, children: [], bind: { text: title.key } }));
  if (sub) inner.push(add({ id: createId("text"), type: "text", props: { text: "" }, style: { color: look.primary, fontWeight: 600 }, children: [], bind: { text: sub.key } }));
  if (long && !quoteCard) inner.push(add({ id: createId("text"), type: "text", props: { text: "" }, style: { color: look.muted, textStyle: "body" }, children: [], bind: { text: long.key } }));
  if (link) inner.push(add({ id: createId("button"), type: "button", props: { label: "Learn more", href: "#/", variant: "outline", shape: "pill", size: "small" }, style: { color: look.primary }, children: [], bind: { href: link.key } } as DesignNode));
  const body = add({ id: createId("container"), type: "container", props: { direction: "column", gap: 10 }, style: { padding: 20 }, children: inner });
  const kids = image ? [add({ id: createId("image"), type: "image", props: { src: "", alt: "", ratio: "4:3" }, style: {}, children: [], bind: { src: image.key, ...(title ? { alt: title.key } : {}) } } as DesignNode), body] : [body];
  const rootId = add({ id: createId("container"), type: "container", props: { direction: "column", gap: 0 }, style: { backgroundColor: look.surface, borderRadius: 14, color: look.text, hover: "lift" }, children: kids });
  return { rootId, nodes };
}

/** Collection list blocks' card designs and the lists they belong to. */
export function cardTemplateOf(doc: DesignDocument, nodeId: string): CollectionNode | undefined {
  let id: string | null = nodeId;
  for (let i = 0; id && i < 200; i++) {
    const list = Object.values(doc.nodes).find((n): n is CollectionNode => n.type === "collection" && n.props.templateId === id);
    if (list) return list;
    id = findParentId(doc, id);
  }
  return undefined;
}

/** The items a list shows, sorted and limited. */
export function listItems(c: Collection, node: CollectionNode): CollectionItem[] {
  let items = [...c.items];
  const sort = node.props.sort;
  if (sort) {
    const desc = sort.startsWith("-");
    const key = desc ? sort.slice(1) : sort;
    const numeric = c.fields.find((f) => f.key === key)?.type === "number";
    items.sort((a, b) => {
      const x = a.values[key] ?? "", y = b.values[key] ?? "";
      const r = numeric ? (parseFloat(x) || 0) - (parseFloat(y) || 0) : x.localeCompare(y, undefined, { numeric: true, sensitivity: "base" });
      return desc ? -r : r;
    });
  }
  if (node.props.limit) items = items.slice(0, node.props.limit);
  return items;
}

// ---------- Item pages ("/team/:item": one page design shown for every item) ----------

const slugOf = (text: string) => text.toLowerCase().normalize("NFKD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 60);

/** Every item's address name ("Alex Rivera" → "alex-rivera"), unique within the collection. */
export function itemSlugs(c: Collection): Map<string, string> {
  const out = new Map<string, string>();
  const used = new Set<string>();
  const first = c.fields.find((f) => f.type === "text")?.key;
  for (const it of c.items) {
    const base = it.slug || slugOf(first ? it.values[first] ?? "" : "") || it.id.replace(/[^a-z0-9-]/gi, "").toLowerCase() || "item";
    let slug = base;
    for (let n = 2; used.has(slug); n++) slug = `${base}-${n}`;
    used.add(slug);
    out.set(it.id, slug);
  }
  return out;
}

export const isItemPage = (p: Page) => !!p.collection;
/** The list page's part of an item page's address ("/team/:item" → "/team"). */
export const itemBase = (p: Page) => p.path.replace(/\/:item$/, "");
export const collectionPage = (doc: DesignDocument, collectionId: string) => doc.pages.find((p) => p.collection === collectionId);

/** An item's page address ("/team/alex-rivera"), if its collection has item pages. */
export function itemPath(doc: DesignDocument, c: Collection, itemId: string): string | null {
  const page = collectionPage(doc, c.id);
  const slug = itemSlugs(c).get(itemId);
  return page && slug ? `${itemBase(page)}/${slug}` : null;
}

/** Which item page and item an address is ("/team/alex-rivera"), if any. */
export function matchItemPage(doc: DesignDocument, path: string): { page: Page; collection: Collection; item: CollectionItem } | null {
  for (const page of doc.pages) {
    if (!page.collection) continue;
    const base = itemBase(page);
    if (!path.startsWith(`${base}/`)) continue;
    const slug = path.slice(base.length + 1);
    if (!slug || slug.includes("/")) continue;
    const c = findCollection(doc, page.collection);
    if (!c) continue;
    const slugs = itemSlugs(c);
    const item = c.items.find((it) => slugs.get(it.id) === slug);
    if (item) return { page, collection: c, item };
  }
  return null;
}

/** An item's values plus "@url" (its page's link, for buttons), for filling in a card or an item page. */
export function itemValues(doc: DesignDocument, c: Collection, item: CollectionItem): Record<string, string> {
  const path = itemPath(doc, c, item.id);
  return { ...item.values, ...(path ? { "@url": `#${path}` } : {}) };
}

/** Makes the item page for a collection: a big photo, the title, a line, the longer text, a link, and a way back. */
export function createItemPage(doc: DesignDocument, collectionId: string, look: { bg: string; text: string; muted: string; primary: string; onPrimary: string; surface: string }, backTo = "#/"): { doc: DesignDocument; page: Page } | null {
  const c = findCollection(doc, collectionId);
  if (!c) return null;
  const existing = collectionPage(doc, collectionId);
  if (existing) return { doc, page: existing };
  const nodes: Record<string, DesignNode> = {};
  const add = (n: DesignNode) => { nodes[n.id] = n; return n.id; };
  const f = (type: CollectionField["type"], skip: string[] = []) => c.fields.find((x) => x.type === type && !skip.includes(x.key));
  const image = f("image"), title = f("text"), sub = f("text", title ? [title.key] : []), long = f("longtext"), link = f("link");
  const text: string[] = [];
  text.push(add({ id: createId("button"), type: "button", props: { label: `← All ${c.name.toLowerCase()}`, href: backTo, variant: "link" }, style: { color: look.primary, fontWeight: 600 }, children: [] } as DesignNode));
  if (title) text.push(add({ id: createId("heading"), type: "heading", props: { text: "", level: 1 }, style: { color: look.text, textStyle: "h1" }, children: [], bind: { text: title.key } }));
  if (sub) text.push(add({ id: createId("text"), type: "text", props: { text: "" }, style: { color: look.primary, fontWeight: 600, fontSize: 18 }, children: [], bind: { text: sub.key } }));
  if (long) text.push(add({ id: createId("text"), type: "text", props: { text: "" }, style: { color: look.muted, textStyle: "body", fontSize: 18 }, children: [], bind: { text: long.key } }));
  if (link) text.push(add({ id: createId("button"), type: "button", props: { label: "Find out more", href: "#/", variant: "solid", shape: "pill" }, style: { backgroundColor: look.primary, color: look.onPrimary }, children: [], bind: { href: link.key } } as DesignNode));
  const words = add({ id: createId("container"), type: "container", props: { direction: "column", gap: 16 }, style: { flex: 1, minWidth: 280 }, children: text });
  const row = image
    ? add({ id: createId("container"), type: "container", props: { direction: "row", gap: 48, align: "center", wrap: true, stackOnMobile: true }, style: { maxWidth: 1120 },
        children: [add({ id: createId("image"), type: "image", props: { src: "", alt: "", ratio: "4:3" }, style: { flex: 1, minWidth: 280, borderRadius: 16 }, children: [], bind: { src: image.key, ...(title ? { alt: title.key } : {}) } } as DesignNode), words] })
    : add({ id: createId("container"), type: "container", props: { direction: "column", gap: 16 }, style: { maxWidth: 760 }, children: [words] });
  const section = add({ id: createId("container"), type: "container", props: { direction: "column", gap: 0, align: "center" }, style: { paddingY: 72, paddingX: 24 }, children: [row] });
  const rootId = add({ id: createId("container"), type: "container", props: { direction: "column", gap: 0 }, style: { backgroundColor: look.bg, color: look.text, minHeight: 600 }, children: [section] });
  const base = "/" + (slugOf(c.name) || "items");
  let path = `${base}/:item`;
  for (let n = 2; doc.pages.some((p) => p.path === path); n++) path = `${base}-${n}/:item`;
  const page: Page = { id: createId("page"), name: `${c.name}: each item`, path, rootId, collection: c.id };
  return { doc: { ...doc, pages: [...doc.pages, page], nodes: { ...doc.nodes, ...nodes } }, page };
}

/** The card design's blocks with one item's fields filled in (for drawing that item's card). */
export function fillCard(nodes: Record<string, DesignNode>, rootId: string, item: CollectionItem | { values: Record<string, string> }): Record<string, DesignNode> {
  const out = { ...nodes };
  const walk = (id: string) => {
    const n = out[id];
    if (!n) return;
    if (n.bind) {
      const props = { ...(n.props as Record<string, unknown>) };
      for (const [prop, key] of Object.entries(n.bind)) if (key) props[prop] = item.values[key] ?? "";
      out[id] = { ...n, props } as DesignNode;
    }
    n.children.forEach(walk);
  };
  walk(rootId);
  return out;
}

/** Adds a collection list (with a card design made from the collection's fields) into a container. */
export function placeCollectionList(doc: DesignDocument, collectionId: string, parentId: string, look: Parameters<typeof buildCardTemplate>[1], index?: number): { doc: DesignDocument; listId: string | null } {
  const c = findCollection(doc, collectionId);
  const parent = doc.nodes[parentId];
  if (!c || parent?.type !== "container") return { doc, listId: null };
  const card = buildCardTemplate(c, look);
  const list: CollectionNode = { id: createId("collection"), type: "collection", props: { collectionId, templateId: card.rootId, columns: 3, gap: 24, empty: "Nothing here yet." }, style: {}, children: [] };
  const children = [...parent.children];
  children.splice(index ?? children.length, 0, list.id);
  return { doc: { ...doc, nodes: { ...doc.nodes, ...card.nodes, [list.id]: list, [parentId]: { ...parent, children } as DesignNode } }, listId: list.id };
}

/** The collection a block's fields come from: its collection list's card design, or the item page it's on. */
export function bindingCollection(doc: DesignDocument, nodeId: string): Collection | undefined {
  const list = cardTemplateOf(doc, nodeId);
  if (list) return findCollection(doc, list.props.collectionId);
  let id: string | null = nodeId;
  for (let i = 0; id && i < 200; i++) {
    const page = doc.pages.find((p) => p.rootId === id);
    if (page) return page.collection ? findCollection(doc, page.collection) : undefined;
    id = findParentId(doc, id);
  }
  return undefined;
}
