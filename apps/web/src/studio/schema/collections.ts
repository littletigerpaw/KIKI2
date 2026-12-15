/**
 * Collections: lists of things a site shows many of (team members, services, testimonials, projects…), edited like a
 * simple spreadsheet and shown by collection list blocks. Each list draws every item with ONE card design (kept off
 * the page, like a component original); the card's blocks say which field they show (node.bind).
 */
import { createId, findParentId } from "./ops";
import type { Collection, CollectionField, CollectionItem, CollectionNode, DesignDocument, DesignNode } from "./schema";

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

/** The card design's blocks with one item's fields filled in (for drawing that item's card). */
export function fillCard(nodes: Record<string, DesignNode>, rootId: string, item: CollectionItem): Record<string, DesignNode> {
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
