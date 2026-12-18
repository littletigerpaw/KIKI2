/**
 * What changed between two versions of a design, in plain words ("New page: Pricing", "Heading changed:
 * “Welcome” → “Hello”"), and which blocks to highlight. Blocks are matched by ID, so moved or restyled
 * blocks are recognised. Also: bringing back one page from an older version.
 */
import { createId } from "./ops";
import type { DesignDocument, DesignNode, Page } from "./schema";
import { textFields } from "./i18n";

export type ChangeKind = "added" | "removed" | "words" | "style" | "settings" | "moved" | "page" | "site";
export interface Change { kind: ChangeKind; pageId?: string; nodeId?: string; text: string }

const LABEL: Partial<Record<DesignNode["type"], string>> = {
  container: "Section", heading: "Heading", text: "Text", button: "Button", image: "Photo", menu: "Menu", form: "Form", faq: "FAQ",
  slideshow: "Slideshow", countdown: "Countdown", video: "Video", map: "Map", social: "Social links", divider: "Divider", spacer: "Spacer",
  progress: "Progress bar", stat: "Number", list: "List", ticker: "Scrolling text", gallery: "Gallery", quote: "Testimonial", logos: "Logo strip", steps: "Steps", table: "Table", compare: "Before / after", plugin: "Live block", component: "Component copy",
};
const label = (n: DesignNode) => LABEL[n.type] ?? "Block";
const short = (s: string, n = 48) => (s.length > n ? `${s.slice(0, n).trimEnd()}…` : s);
const firstWords = (n: DesignNode) => textFields(n)[0]?.value;
const named = (n: DesignNode) => { const w = firstWords(n); return w ? `${label(n)} “${short(w, 36)}”` : label(n); };

/** Which page each block is on (by its page or component original's id), and its parent. */
function placeOf(doc: DesignDocument): Map<string, { pageId: string; parent: string | null; index: number }> {
  const out = new Map<string, { pageId: string; parent: string | null; index: number }>();
  const roots = [...doc.pages.map((p) => ({ id: p.id, rootId: p.rootId })), ...(doc.components ?? []).map((c) => ({ id: c.id, rootId: c.rootId }))];
  for (const r of roots) {
    const walk = (id: string, parent: string | null, index: number) => {
      const n = doc.nodes[id];
      if (!n || out.has(id)) return;
      out.set(id, { pageId: r.id, parent, index });
      n.children.forEach((c, i) => walk(c, id, i));
    };
    walk(r.rootId, null, 0);
  }
  return out;
}

const without = (n: DesignNode) => {
  let props = n.props as Record<string, unknown>;
  for (const f of textFields(n)) {
    const path = f.key.split(".");
    const clone = (o: unknown, i: number): unknown => {
      if (i === path.length) return "";
      const k = path[i]!;
      if (Array.isArray(o)) { const a = [...o]; a[Number(k)] = clone(a[Number(k)], i + 1); return a; }
      const obj = (o ?? {}) as Record<string, unknown>;
      return { ...obj, [k]: clone(obj[k], i + 1) };
    };
    props = clone(props, 0) as Record<string, unknown>;
  }
  return JSON.stringify(props);
};

/** Everything that changed from `before` to `after`, most important first. */
export function diffDocuments(before: DesignDocument, after: DesignDocument): Change[] {
  const out: Change[] = [];
  // Site-wide
  if (before.name !== after.name) out.push({ kind: "site", text: `Site name: “${short(before.name)}” → “${short(after.name)}”` });
  if (before.theme.primaryColor.toLowerCase() !== after.theme.primaryColor.toLowerCase()) out.push({ kind: "site", text: `Brand color ${before.theme.primaryColor} → ${after.theme.primaryColor}` });
  if (before.theme.fontFamily !== after.theme.fontFamily || before.theme.headingFont !== after.theme.headingFont) out.push({ kind: "site", text: "Fonts changed" });
  if ((before.theme.motion ?? "") !== (after.theme.motion ?? "")) out.push({ kind: "site", text: `Motion: ${before.theme.motion ?? "none set"} → ${after.theme.motion ?? "none set"}` });
  if (JSON.stringify(before.languages ?? null) !== JSON.stringify(after.languages ?? null)) out.push({ kind: "site", text: "Languages changed" });
  if (JSON.stringify(before.translations ?? null) !== JSON.stringify(after.translations ?? null)) out.push({ kind: "site", text: "Translations changed" });
  if (JSON.stringify(before.theme.music ?? null) !== JSON.stringify(after.theme.music ?? null) || JSON.stringify(before.theme.sounds ?? null) !== JSON.stringify(after.theme.sounds ?? null)) out.push({ kind: "site", text: "Music or sounds changed" });

  // Pages
  const beforePages = new Map(before.pages.map((p) => [p.id, p]));
  const afterPages = new Map(after.pages.map((p) => [p.id, p]));
  for (const p of after.pages) {
    const was = beforePages.get(p.id);
    if (!was) out.push({ kind: "page", pageId: p.id, text: `New page: ${p.name} (${p.path})` });
    else {
      if (was.name !== p.name) out.push({ kind: "page", pageId: p.id, text: `Page renamed: ${was.name} → ${p.name}` });
      if (was.path !== p.path) out.push({ kind: "page", pageId: p.id, text: `${p.name}'s address: ${was.path} → ${p.path}` });
      if (JSON.stringify(was.seo ?? null) !== JSON.stringify(p.seo ?? null)) out.push({ kind: "page", pageId: p.id, text: `${p.name}: search and sharing changed` });
    }
  }
  for (const p of before.pages) if (!afterPages.has(p.id)) out.push({ kind: "page", pageId: p.id, text: `Page deleted: ${p.name} (${p.path})` });
  const beforeOrder = before.pages.filter((p) => afterPages.has(p.id)).map((p) => p.id).join();
  const afterOrder = after.pages.filter((p) => beforePages.has(p.id)).map((p) => p.id).join();
  if (beforeOrder !== afterOrder) out.push({ kind: "page", text: "Pages reordered" });
  const bc = new Map((before.components ?? []).map((c) => [c.id, c]));
  for (const c of after.components ?? []) if (!bc.has(c.id)) out.push({ kind: "site", text: `New component: ${c.name}` });
  for (const c of before.components ?? []) if (!(after.components ?? []).some((x) => x.id === c.id)) out.push({ kind: "site", text: `Component deleted: ${c.name}` });

  // Blocks
  const bPlace = placeOf(before), aPlace = placeOf(after);
  for (const [id, where] of aPlace) {
    const a = after.nodes[id]!;
    const b = before.nodes[id];
    const was = bPlace.get(id);
    if (!b || !was) {
      // Only the top of a new group of blocks is worth saying
      if (!where.parent || bPlace.has(where.parent)) out.push({ kind: "added", pageId: where.pageId, nodeId: id, text: `Added ${named(a)}` });
      continue;
    }
    if (b.type !== a.type) { out.push({ kind: "settings", pageId: where.pageId, nodeId: id, text: `${named(a)} replaced` }); continue; }
    const bw = textFields(b), aw = textFields(a);
    const changedWords = aw.filter((f) => bw.find((x) => x.key === f.key)?.value !== f.value);
    const removedWords = bw.filter((f) => !aw.some((x) => x.key === f.key));
    if (changedWords.length === 1 && !removedWords.length) {
      const old = bw.find((x) => x.key === changedWords[0]!.key)?.value;
      out.push({ kind: "words", pageId: where.pageId, nodeId: id, text: old ? `${changedWords[0]!.label}: “${short(old)}” → “${short(changedWords[0]!.value)}”` : `${changedWords[0]!.label} added: “${short(changedWords[0]!.value)}”` });
    } else if (changedWords.length || removedWords.length) out.push({ kind: "words", pageId: where.pageId, nodeId: id, text: `${named(a)}: words changed` });
    if (without(b) !== without(a)) out.push({ kind: "settings", pageId: where.pageId, nodeId: id, text: `${named(a)}: settings changed` });
    if (JSON.stringify(b.style) !== JSON.stringify(a.style)) out.push({ kind: "style", pageId: where.pageId, nodeId: id, text: `${named(a)}: look changed` });
    if (was.pageId !== where.pageId) out.push({ kind: "moved", pageId: where.pageId, nodeId: id, text: `${named(a)} moved to another page` });
    else if (was.parent !== where.parent) out.push({ kind: "moved", pageId: where.pageId, nodeId: id, text: `${named(a)} moved` });
    else if (was.index !== where.index && b.children.join() === a.children.join()) {
      // Reported once per container below (siblings shifting isn't news)
    }
  }
  for (const [id, where] of aPlace) {
    const a = after.nodes[id]!, b = before.nodes[id];
    if (!b || !bPlace.has(id)) continue;
    const kept = (list: string[], other: Set<string>) => list.filter((c) => other.has(c));
    const bKids = kept(b.children, new Set(a.children)), aKids = kept(a.children, new Set(b.children));
    if (bKids.join() !== aKids.join()) out.push({ kind: "moved", pageId: where.pageId, nodeId: id, text: `${named(a)}: blocks reordered` });
  }
  for (const [id, where] of bPlace) {
    if (aPlace.has(id) || !afterPages.has(where.pageId) && !(after.components ?? []).some((c) => c.id === where.pageId)) continue;
    if (where.parent && !bPlace.has(where.parent)) continue;
    if (where.parent && !aPlace.has(where.parent)) continue; // its whole section went
    out.push({ kind: "removed", pageId: where.pageId, text: `Removed ${named(before.nodes[id]!)}` });
  }
  const order: Record<ChangeKind, number> = { site: 0, page: 1, added: 2, removed: 3, words: 4, moved: 5, settings: 6, style: 7 };
  return out.sort((x, y) => order[x.kind] - order[y.kind]);
}

/**
 * The current design with one page as it was in an older version (a page deleted since comes back).
 * Its blocks get new IDs (so nothing clashes), with their translations; components it uses come back too.
 */
export function restorePage(current: DesignDocument, older: DesignDocument, pageId: string): { doc: DesignDocument; pageId: string } | null {
  const oldPage = older.pages.find((p) => p.id === pageId);
  if (!oldPage) return null;
  const nodes = { ...current.nodes };
  let components = [...(current.components ?? [])];
  const idMap = new Map<string, string>();
  const copy = (id: string): string => {
    const n = older.nodes[id]!;
    const newId = createId(n.type);
    idMap.set(id, newId);
    nodes[newId] = { ...n, id: newId, children: n.children.filter((c) => older.nodes[c]).map(copy) } as DesignNode;
    if (n.type === "component" && !components.some((c) => c.id === n.props.componentId)) {
      const original = (older.components ?? []).find((c) => c.id === n.props.componentId);
      if (original && older.nodes[original.rootId]) {
        components = [...components, { ...original, rootId: copy(original.rootId) }];
      }
    }
    return newId;
  };
  const rootId = copy(oldPage.rootId);
  // Drop the page's current blocks
  const now = current.pages.find((p) => p.id === pageId);
  if (now) {
    const drop = (id: string) => { const n = nodes[id]; if (!n) return; n.children.forEach(drop); delete nodes[id]; };
    drop(now.rootId);
  }
  const page: Page = { ...oldPage, rootId, path: now?.path ?? (current.pages.some((p) => p.path === oldPage.path) ? `${oldPage.path}-restored` : oldPage.path) };
  const pages = now ? current.pages.map((p) => (p.id === pageId ? page : p)) : [...current.pages, page];
  // Translations of the old blocks follow them to their new IDs
  let translations = current.translations;
  if (older.translations) {
    translations = { ...(current.translations ?? {}) };
    for (const [lang, t] of Object.entries(older.translations)) {
      const mine = { ...translations[lang], nodes: { ...(translations[lang]?.nodes ?? {}) }, pages: { ...(translations[lang]?.pages ?? {}) } };
      for (const [oldId, words] of Object.entries(t.nodes ?? {})) { const nid = idMap.get(oldId); if (nid) mine.nodes[nid] = words; }
      if (t.pages?.[pageId]) mine.pages[pageId] = t.pages[pageId]!;
      translations[lang] = mine;
    }
  }
  return { doc: { ...current, nodes, pages, components: components.length ? components : current.components, translations }, pageId };
}
