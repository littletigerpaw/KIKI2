/**
 * Find and replace across the whole site: every block's words (component originals and list card designs too),
 * list items, page names and search texts, and if asked, links (web addresses, emails, phone links). The main
 * language only; other languages keep their own translations.
 */
import type { DesignDocument, DesignNode } from "./schema";
import { setAt, textFields } from "./i18n";

export interface FindOptions { matchCase?: boolean; wholeWord?: boolean; links?: boolean }

export interface TextMatch {
  where: "node" | "item" | "page";
  /** The block, "<collection>/<item>" or the page */
  id: string;
  /** The setting inside it ("text", "items.2.q", "values.phone", "seo.title"…) */
  key: string;
  /** What it is, in a few words ("Heading", "Team members: Phone", "Page name") */
  label: string;
  /** The whole text it's in */
  text: string;
  /** How many times it appears there */
  count: number;
}

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

function pattern(query: string, o: FindOptions): RegExp | null {
  if (!query) return null;
  const body = escape(query);
  return new RegExp(o.wholeWord ? `(?<![\\p{L}\\p{N}_])${body}(?![\\p{L}\\p{N}_])` : body, `g${o.matchCase ? "" : "i"}u`);
}

/** A block's links: the places a web address, email or phone link sits in its settings. */
function linkFields(n: DesignNode): { key: string; value: string; label: string }[] {
  const out: { key: string; value: string; label: string }[] = [];
  const add = (key: string, value: string | undefined, label: string) => { if (value && value !== "#") out.push({ key, value, label }); };
  switch (n.type) {
    case "button": add("href", n.props.href, "Button link"); break;
    case "menu":
      n.props.items.forEach((it, i) => { add(`items.${i}.href`, it.href, "Menu link"); it.children?.forEach((c, j) => add(`items.${i}.children.${j}.href`, c.href, "Menu link")); });
      add("cta.href", n.props.cta?.href, "Menu button link");
      break;
    case "slideshow": n.props.slides.forEach((sl, i) => add(`slides.${i}.href`, sl.href, "Slide link")); break;
    case "social": n.props.links.forEach((l, i) => add(`links.${i}.url`, l.url, "Social link")); break;
    case "icon": add("href", n.props.href, "Icon link"); break;
    case "plans": n.props.plans.forEach((pl, i) => add(`plans.${i}.button.href`, pl.button?.href, "Plan button link")); break;
    case "logos": n.props.logos.forEach((l, i) => add(`logos.${i}.href`, l.href, "Logo link")); break;
    case "component": for (const [id, o] of Object.entries(n.props.overrides ?? {})) add(`overrides.${id}.href`, o.href, "Copy's own link"); break;
    default: break;
  }
  return out;
}

/** Every place the words appear (at most `limit`), in page order then the rest. */
export function findText(doc: DesignDocument, query: string, o: FindOptions = {}, limit = 500): TextMatch[] {
  const re = pattern(query, o);
  if (!re) return [];
  const out: TextMatch[] = [];
  const count = (text: string) => (text.match(re) ?? []).length;
  const push = (m: Omit<TextMatch, "count">) => { if (out.length >= limit) return; const c = count(m.text); if (c) out.push({ ...m, count: c }); };
  const labels: Record<string, string> = { heading: "Heading", text: "Text", button: "Button" };
  for (const n of Object.values(doc.nodes)) {
    for (const f of textFields(n)) push({ where: "node", id: n.id, key: f.key, label: labels[n.type] ?? f.label, text: f.value });
    if (o.links) for (const f of linkFields(n)) push({ where: "node", id: n.id, key: f.key, label: f.label, text: f.value });
  }
  for (const c of doc.collections ?? []) {
    for (const it of c.items) {
      for (const f of c.fields) {
        if (f.type === "image" || (f.type === "link" && !o.links)) continue;
        const v = it.values[f.key];
        if (v) push({ where: "item", id: `${c.id}/${it.id}`, key: `values.${f.key}`, label: `${c.name}: ${f.label}`, text: v });
      }
    }
  }
  for (const p of doc.pages) {
    push({ where: "page", id: p.id, key: "name", label: "Page name", text: p.name });
    if (p.seo?.title) push({ where: "page", id: p.id, key: "seo.title", label: "Google title", text: p.seo.title });
    if (p.seo?.description) push({ where: "page", id: p.id, key: "seo.description", label: "Google description", text: p.seo.description });
  }
  return out;
}

/** Replaces the words everywhere they appear (or only in these matches). Returns the new design and how many. */
export function replaceText(doc: DesignDocument, query: string, replacement: string, o: FindOptions = {}, only?: TextMatch[]): { doc: DesignDocument; count: number } {
  const re = pattern(query, o);
  if (!re) return { doc, count: 0 };
  const matches = only ?? findText(doc, query, o, Infinity);
  if (!matches.length) return { doc, count: 0 };
  let count = 0;
  const swap = (text: string) => text.replace(re, () => { count++; return replacement; });
  const nodes = { ...doc.nodes };
  let collections = doc.collections;
  let pages = doc.pages;
  for (const m of matches) {
    if (m.where === "node") {
      const n = nodes[m.id];
      if (!n) continue;
      const current = m.key.split(".").reduce<unknown>((o2, k) => (o2 as Record<string, unknown> | undefined)?.[k], n.props);
      if (typeof current !== "string") continue;
      nodes[m.id] = { ...n, props: setAt(n.props, m.key, swap(current)) } as DesignNode;
    } else if (m.where === "item") {
      const [cid, iid] = m.id.split("/");
      const field = m.key.slice("values.".length);
      collections = collections?.map((c) => (c.id !== cid ? c : { ...c, items: c.items.map((it) => (it.id !== iid || typeof it.values[field] !== "string" ? it : { ...it, values: { ...it.values, [field]: swap(it.values[field]!) } })) }));
    } else {
      pages = pages.map((p) => {
        if (p.id !== m.id) return p;
        if (m.key === "name") return { ...p, name: swap(p.name).slice(0, 60) || p.name };
        const k = m.key === "seo.title" ? "title" : "description";
        const v = p.seo?.[k];
        return v ? { ...p, seo: { ...p.seo, [k]: swap(v).slice(0, k === "title" ? 70 : 170) } } : p;
      });
    }
  }
  return { doc: { ...doc, nodes, pages, ...(collections ? { collections } : {}) }, count };
}
