/**
 * Languages: one design, its words in several languages. The design (layout, colors, photos) is shared;
 * translations replace only words, by block and field ("items.2.q"), so moving or restyling a block keeps
 * its translations. Anything not translated yet shows in the site's main language.
 */
import { CONTACT_WORDS } from "./contact";
import type { DesignDocument, DesignNode, Page } from "./schema";

export interface Language { code: string; name: string; native: string }

/** Languages offered (codes are what addresses use: /fr/about). */
export const LANGUAGES: Language[] = [
  { code: "en", name: "English", native: "English" },
  { code: "es", name: "Spanish", native: "Español" },
  { code: "fr", name: "French", native: "Français" },
  { code: "de", name: "German", native: "Deutsch" },
  { code: "it", name: "Italian", native: "Italiano" },
  { code: "pt", name: "Portuguese", native: "Português" },
  { code: "nl", name: "Dutch", native: "Nederlands" },
  { code: "sv", name: "Swedish", native: "Svenska" },
  { code: "da", name: "Danish", native: "Dansk" },
  { code: "no", name: "Norwegian", native: "Norsk" },
  { code: "fi", name: "Finnish", native: "Suomi" },
  { code: "pl", name: "Polish", native: "Polski" },
  { code: "cs", name: "Czech", native: "Čeština" },
  { code: "ro", name: "Romanian", native: "Română" },
  { code: "hu", name: "Hungarian", native: "Magyar" },
  { code: "el", name: "Greek", native: "Ελληνικά" },
  { code: "tr", name: "Turkish", native: "Türkçe" },
  { code: "ru", name: "Russian", native: "Русский" },
  { code: "uk", name: "Ukrainian", native: "Українська" },
  { code: "ar", name: "Arabic", native: "العربية" },
  { code: "he", name: "Hebrew", native: "עברית" },
  { code: "hi", name: "Hindi", native: "हिन्दी" },
  { code: "bn", name: "Bengali", native: "বাংলা" },
  { code: "ur", name: "Urdu", native: "اردو" },
  { code: "zh", name: "Chinese", native: "中文" },
  { code: "ja", name: "Japanese", native: "日本語" },
  { code: "ko", name: "Korean", native: "한국어" },
  { code: "vi", name: "Vietnamese", native: "Tiếng Việt" },
  { code: "th", name: "Thai", native: "ไทย" },
  { code: "id", name: "Indonesian", native: "Bahasa Indonesia" },
  { code: "ms", name: "Malay", native: "Bahasa Melayu" },
  { code: "tl", name: "Filipino", native: "Filipino" },
  { code: "sw", name: "Swahili", native: "Kiswahili" },
];
export const RTL_LANGUAGES = new Set(["ar", "he", "ur"]);
export const languageName = (code: string) => LANGUAGES.find((l) => l.code === code)?.name ?? code.toUpperCase();
export const languageNative = (code: string) => LANGUAGES.find((l) => l.code === code)?.native ?? code.toUpperCase();

export const mainLanguage = (doc: DesignDocument) => doc.languages?.main ?? "en";
export const otherLanguages = (doc: DesignDocument) => doc.languages?.others ?? [];

/** One piece of text a visitor sees: where it is in the block's settings, its words, and what it is. */
export interface TextField { key: string; value: string; label: string }

/** Every piece of visible text in a block. */
export function textFields(n: DesignNode): TextField[] {
  const f: TextField[] = [];
  const add = (key: string, value: string | undefined, label: string) => { if (value && value.trim()) f.push({ key, value, label }); };
  switch (n.type) {
    case "heading": add("text", n.props.text, "Heading"); break;
    case "text": add("text", n.props.text, "Text"); if (n.props.more) { add("more.label", n.props.more.label, "Read more words"); add("more.less", n.props.more.less, "Show less words"); } break;
    case "button": add("label", n.props.label, "Button"); break;
    case "image": if (!n.props.decorative) add("alt", n.props.alt, "Photo description"); break;
    case "menu":
      add("brand", n.props.brand, "Menu name");
      n.props.items.forEach((it, i) => { add(`items.${i}.label`, it.label, "Menu link"); it.children?.forEach((c, j) => add(`items.${i}.children.${j}.label`, c.label, "Menu link")); });
      add("cta.label", n.props.cta?.label, "Menu button");
      break;
    case "form":
      n.props.fields.forEach((fl, i) => { add(`fields.${i}.label`, fl.label, "Form question"); fl.options?.forEach((o, j) => add(`fields.${i}.options.${j}`, o, "Form choice")); });
      add("button", n.props.button, "Form button");
      add("success", n.props.success, "Form thank-you");
      break;
    case "faq": n.props.items.forEach((it, i) => { add(`items.${i}.q`, it.q, "Question"); add(`items.${i}.a`, it.a, "Answer"); }); break;
    case "slideshow": n.props.slides.forEach((s, i) => { add(`slides.${i}.alt`, s.alt, "Slide description"); add(`slides.${i}.caption`, s.caption, "Slide caption"); }); break;
    case "countdown": add("label", n.props.label, "Countdown words"); add("done", n.props.done, "Countdown finished"); break;
    case "container": n.props.tabs?.labels.forEach((l, i) => add(`tabs.labels.${i}`, l, "Tab name")); break;
    case "progress": add("label", n.props.label, "Progress label"); break;
    case "steps": n.props.items.forEach((it, i) => { add(`items.${i}.label`, it.label, "Step label"); add(`items.${i}.title`, it.title, "Step title"); add(`items.${i}.text`, it.text, "Step words"); }); break;
    case "share": add("label", n.props.label, "Share words"); break;
    case "map": n.props.places?.forEach((pl, i) => add(`places.${i}.name`, pl.name, "Location name")); break;
    case "toc": add("title", n.props.title, "Contents title"); break;
    case "icon": add("label", n.props.label, "Icon meaning"); break;
    case "plans":
      add("badge", n.props.badge, "Plan badge");
      n.props.plans.forEach((pl, i) => {
        add(`plans.${i}.name`, pl.name, "Plan name"); add(`plans.${i}.price`, pl.price, "Plan price"); add(`plans.${i}.period`, pl.period, "Plan: how often");
        add(`plans.${i}.blurb`, pl.blurb, "Plan words"); pl.features.forEach((f, j) => add(`plans.${i}.features.${j}`, f, "Plan: included"));
        if (pl.button) add(`plans.${i}.button.label`, pl.button.label, "Plan button");
        if (pl.yearly) { add(`plans.${i}.yearly.price`, pl.yearly.price, "Plan yearly price"); add(`plans.${i}.yearly.period`, pl.yearly.period, "Plan: how often (yearly)"); }
      });
      if (n.props.billing) { add("billing.month", n.props.billing.month, "Plans switch: monthly"); add("billing.year", n.props.billing.year, "Plans switch: yearly"); add("billing.save", n.props.billing.save, "Plans switch: saving"); }
      break;
    case "logos": n.props.logos.forEach((l, i) => add(`logos.${i}.alt`, l.alt, "Logo name")); break;
    case "quote": add("quote", n.props.quote, "Testimonial"); add("name", n.props.name, "Testimonial name"); add("role", n.props.role, "Testimonial: who they are"); break;
    case "gallery": n.props.photos.forEach((ph, i) => { add(`photos.${i}.alt`, ph.alt, "Gallery photo description"); add(`photos.${i}.caption`, ph.caption, "Gallery caption"); }); break;
    case "ticker": n.props.items.forEach((it, i) => add(`items.${i}`, it, "Scrolling words")); break;
    case "list": n.props.items.forEach((it, i) => add(`items.${i}`, it, "List line")); break;
    case "stat":
      add("prefix", n.props.prefix, "Before the number"); add("suffix", n.props.suffix, "After the number");
      add("label", n.props.label, "Number's words");
      break;
    case "compare":
      add("beforeAlt", n.props.beforeAlt, "Before photo description"); add("afterAlt", n.props.afterAlt, "After photo description");
      add("beforeLabel", n.props.beforeLabel, "Before label"); add("afterLabel", n.props.afterLabel, "After label");
      break;
    case "table":
      n.props.rows.forEach((r, i) => r.forEach((c, j) => add(`rows.${i}.${j}`, c, "Table cell")));
      add("caption", n.props.caption, "Table title");
      break;
    case "search": add("placeholder", n.props.placeholder, "Search box hint"); add("empty", n.props.empty, "Search: nothing found"); break;
    case "video": add("title", n.props.title, "Video title"); break;
    case "embed": add("title", n.props.title, "Embed description"); break;
    case "plugin": if (typeof n.props.settings.title === "string") add("settings.title", n.props.settings.title, "Title"); break;
    case "component":
      for (const [id, o] of Object.entries(n.props.overrides ?? {})) {
        add(`overrides.${id}.text`, o.text, "Copy's own words");
        add(`overrides.${id}.label`, o.label, "Copy's own button");
        add(`overrides.${id}.alt`, o.alt, "Copy's photo description");
      }
      break;
    default:
      break;
  }
  return f;
}

/** A copy of `obj` with the string at `key` ("items.2.q") replaced. */
export function setAt<T>(obj: T, key: string, value: string): T {
  const [head, ...rest] = key.split(".");
  const container = (obj ?? {}) as Record<string, unknown>;
  const current = container[head!];
  const next = rest.length ? setAt(current, rest.join("."), value) : value;
  if (Array.isArray(obj)) {
    const arr = [...obj];
    arr[Number(head)] = next;
    return arr as T;
  }
  return { ...container, [head!]: next } as T;
}

/** A block with its words in a language (fields without a translation keep the main language's words). */
export function translateNode(n: DesignNode, words: Record<string, string> | undefined): DesignNode {
  if (!words) return n;
  let props = n.props as unknown;
  const keys = new Set(textFields(n).map((f) => f.key));
  for (const [key, value] of Object.entries(words)) if (keys.has(key) && value.trim()) props = setAt(props, key, value);
  return props === n.props ? n : ({ ...n, props } as DesignNode);
}

/** The design with its words in a language (the main language, or none set up: unchanged). */
export function translateDoc(doc: DesignDocument, lang: string | null | undefined): DesignDocument {
  if (!lang || lang === mainLanguage(doc) || !otherLanguages(doc).includes(lang)) return doc;
  const t = doc.translations?.[lang];
  if (!t) return doc;
  const nodes: Record<string, DesignNode> = { ...doc.nodes };
  for (const [id, words] of Object.entries(t.nodes ?? {})) if (nodes[id]) nodes[id] = translateNode(nodes[id]!, words);
  const pages: Page[] = doc.pages.map((p) => {
    const pt = t.pages?.[p.id];
    if (!pt) return p;
    const seo = p.seo || pt.title || pt.description ? { ...p.seo, ...(pt.title ? { title: pt.title } : {}), ...(pt.description ? { description: pt.description } : {}) } : undefined;
    return { ...p, name: pt.name || p.name, seo };
  });
  // Collection items' words
  const itemWords = t.items ?? {};
  const collections = doc.collections && Object.keys(itemWords).length
    ? doc.collections.map((c) => ({ ...c, items: c.items.map((it) => {
        const w = itemWords[`${c.id}/${it.id}`];
        if (!w) return it;
        const values = { ...it.values };
        for (const [k, v] of Object.entries(w)) if (v.trim() && k in values) values[k] = v;
        return { ...it, values };
      }) }))
    : doc.collections;
  // Site-wide words: the quick contact buttons
  const site = t.site ?? {};
  const cb = doc.theme.contactButtons;
  const theme = cb && Object.keys(site).length
    ? { ...doc.theme, contactButtons: { ...cb, buttons: cb.buttons.map((b) => (site[`contact.${b.kind}`]?.trim() ? { ...b, label: site[`contact.${b.kind}`]!.slice(0, 40) } : b)) } }
    : doc.theme;
  return { ...doc, theme, nodes, pages, collections };
}

/** Everything that can be translated: each block's words, and pages' names and search texts. */
export interface Translatable { nodeId?: string; pageId?: string; itemRef?: string; site?: true; key: string; value: string; label: string }
export function translatable(doc: DesignDocument): Translatable[] {
  const out: Translatable[] = [];
  const seen = new Set<string>();
  const walk = (id: string) => {
    const n = doc.nodes[id];
    if (!n || seen.has(id)) return;
    seen.add(id);
    for (const f of textFields(n)) out.push({ nodeId: id, ...f });
    n.children.forEach(walk);
  };
  for (const p of doc.pages) {
    out.push({ pageId: p.id, key: "name", value: p.name, label: "Page name" });
    if (p.seo?.title) out.push({ pageId: p.id, key: "title", value: p.seo.title, label: "Search title" });
    if (p.seo?.description) out.push({ pageId: p.id, key: "description", value: p.seo.description, label: "Search description" });
    walk(p.rootId);
  }
  for (const c of doc.components ?? []) walk(c.rootId);
  for (const e of doc.experiments ?? []) walk(e.variantId); // B versions of A/B tests
  // Collection items: their text and long text fields (and the blocks of collection lists' card designs)
  for (const n of Object.values(doc.nodes)) if (n.type === "collection") walk(n.props.templateId);
  // The quick contact buttons' words (their own, or the usual "Call us"…)
  for (const b of doc.theme.contactButtons?.buttons ?? []) {
    out.push({ site: true, key: `contact.${b.kind}`, value: b.label?.trim() || CONTACT_WORDS[b.kind], label: "Quick contact button" });
  }
  for (const c of doc.collections ?? []) {
    const fields = c.fields.filter((f) => f.type === "text" || f.type === "longtext");
    for (const it of c.items) for (const f of fields) {
      const v = it.values[f.key];
      if (v?.trim()) out.push({ itemRef: `${c.id}/${it.id}`, key: f.key, value: v, label: `${c.name}: ${f.label}` });
    }
  }
  return out;
}

/** What's translated into a language so far. */
export function translationProgress(doc: DesignDocument, lang: string): { done: number; total: number; missing: ReturnType<typeof translatable> } {
  const t = doc.translations?.[lang];
  const all = translatable(doc);
  const missing = all.filter((x) => {
    const v = x.site ? t?.site?.[x.key] : x.nodeId ? t?.nodes?.[x.nodeId]?.[x.key] : x.itemRef ? t?.items?.[x.itemRef]?.[x.key] : t?.pages?.[x.pageId!]?.[x.key as "name" | "title" | "description"];
    return !v?.trim();
  });
  return { done: all.length - missing.length, total: all.length, missing };
}

type Translations = NonNullable<DesignDocument["translations"]>;

/** Saves translated words (empty words remove the translation, so the main language shows again). */
export function setTranslations(
  doc: DesignDocument, lang: string,
  items: { nodeId?: string; pageId?: string; itemRef?: string; site?: boolean; key: string; text: string }[],
): DesignDocument {
  const all: Translations = { ...(doc.translations ?? {}) };
  const t = { nodes: { ...(all[lang]?.nodes ?? {}) }, pages: { ...(all[lang]?.pages ?? {}) }, items: { ...(all[lang]?.items ?? {}) }, site: { ...(all[lang]?.site ?? {}) } };
  for (const it of items) {
    const text = it.text.slice(0, 5000);
    if (it.site) {
      if (text.trim()) t.site[it.key.slice(0, 60)] = text.slice(0, 200);
      else delete t.site[it.key];
    } else if (it.itemRef) {
      const words = { ...(t.items[it.itemRef] ?? {}) };
      if (text.trim()) words[it.key] = text;
      else delete words[it.key];
      if (Object.keys(words).length) t.items[it.itemRef] = words;
      else delete t.items[it.itemRef];
    } else if (it.nodeId) {
      const words = { ...(t.nodes[it.nodeId] ?? {}) };
      if (text.trim()) words[it.key] = text;
      else delete words[it.key];
      if (Object.keys(words).length) t.nodes[it.nodeId] = words;
      else delete t.nodes[it.nodeId];
    } else if (it.pageId && (it.key === "name" || it.key === "title" || it.key === "description")) {
      const words = { ...(t.pages[it.pageId] ?? {}) };
      if (text.trim()) words[it.key] = text.slice(0, it.key === "description" ? 170 : it.key === "title" ? 70 : 60);
      else delete words[it.key];
      if (Object.keys(words).length) t.pages[it.pageId] = words;
      else delete t.pages[it.pageId];
    }
  }
  all[lang] = { nodes: t.nodes, pages: t.pages, ...(Object.keys(t.items).length ? { items: t.items } : {}), ...(Object.keys(t.site).length ? { site: t.site } : {}) };
  return { ...doc, translations: all };
}

/** Sets which languages the site has (translations of languages taken off are kept, in case they come back). */
export function setLanguages(doc: DesignDocument, main: string, others: string[]): DesignDocument {
  const list = [...new Set(others.filter((c) => c && c !== main))].slice(0, 10);
  return { ...doc, languages: list.length || main !== "en" ? { main, others: list } : undefined };
}

/** A block's settings with every word blanked: two blocks that match like this differ only in words. */
export function withoutWords(n: DesignNode): string {
  let props = n.props as unknown;
  for (const f of textFields(n)) props = setAt(props, f.key, "");
  return JSON.stringify(props);
}

/** The page's address in a language: /fr/about (the main language has none). */
export function languagePath(doc: DesignDocument, lang: string, path: string): string {
  if (!lang || lang === mainLanguage(doc)) return path;
  return `/${lang}${path === "/" ? "" : path}`;
}

/**
 * A closable section's key: its ID and a short fingerprint of its words, so a visitor who closed it sees it again
 * once the words change (a new announcement), but not after a restyle.
 */
export function dismissKey(doc: DesignDocument, id: string): string {
  const words: string[] = [];
  const seen = new Set<string>();
  const walk = (nid: string) => {
    if (seen.has(nid)) return;
    seen.add(nid);
    const n = doc.nodes[nid];
    if (!n) return;
    for (const f of textFields(n)) words.push(f.value);
    if (n.type === "button") words.push(n.props.href);
    n.children.forEach(walk);
  };
  walk(id);
  let h = 5381;
  for (const ch of words.join("\u0001")) h = ((h * 33) ^ ch.charCodeAt(0)) >>> 0;
  return `${id.replace(/[^a-zA-Z0-9_-]/g, "")}-${h.toString(36)}`;
}
