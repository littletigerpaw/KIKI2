/**
 * The site checker: things worth fixing before publishing (accessibility, broken links, search).
 * Pure: give it a design, get a list of issues, each pointing at a page and (usually) a block.
 */
import type { DesignDocument, DesignNode } from "./schema";
import { languageName, translationProgress } from "./i18n";
import { planEmbed } from "./embeds";
import { iconByName } from "./icons";
import { pageHeadings } from "./contents";
import { sectionAnchors } from "./sitemap";
import { matchItemPage } from "./collections";
import { resolveColor } from "./swatches";
import { describeSchedule, hasSchedule, scheduleState } from "./schedule";
import { redirectProblems, resolveRedirect } from "./redirects";
import { CONTACT_WORDS, contactProblem } from "./contact";
import { DEFAULT_TEXT_STYLES, textStyles, type TextStyle } from "./typography";

/** A block's text size and weight as visitors see them (its own, else its text style's, else the browser's). */
function sizeOf(n: DesignNode, styles: Record<string, TextStyle>): { size: number; weight: number } {
  const ts = n.style.textStyle ? styles[n.style.textStyle] : undefined;
  return { size: n.style.fontSize ?? ts?.fontSize ?? (n.type === "heading" ? 28 : 16), weight: n.style.fontWeight ?? ts?.fontWeight ?? (n.type === "heading" ? 700 : 400) };
}

export type Severity = "error" | "warning" | "tip";
export interface Issue {
  severity: Severity;
  pageId: string;
  nodeId?: string;
  message: string; // plain words, e.g. "This image has no description"
}

function rgb(color: string | undefined): [number, number, number] | null {
  if (!color) return null;
  const c = color.trim();
  const hex = c.match(/^#([0-9a-f]{3}|[0-9a-f]{6})$/i);
  if (hex) {
    const h = hex[1]!.length === 3 ? hex[1]!.split("").map((x) => x + x).join("") : hex[1]!;
    return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16)) as [number, number, number];
  }
  const m = c.match(/^rgba?\(\s*(\d+)[\s,]+(\d+)[\s,]+(\d+)/i);
  if (m) return [Number(m[1]), Number(m[2]), Number(m[3])];
  if (c.toLowerCase() === "white") return [255, 255, 255];
  if (c.toLowerCase() === "black") return [0, 0, 0];
  return null;
}

/** The WCAG contrast ratio between two colors (1 to 21). */
export function contrast(a: [number, number, number], b: [number, number, number]): number {
  const lum = ([r, g, bl]: [number, number, number]) => {
    const f = (v: number) => {
      const s = v / 255;
      return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
    };
    return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(bl);
  };
  const [l1, l2] = [lum(a), lum(b)].sort((x, y) => y - x) as [number, number];
  return (l1 + 0.05) / (l2 + 0.05);
}

export function checkDocument(doc: DesignDocument, options: { knownPaths?: string[]; now?: Date } = {}): Issue[] {
  const now = options.now ?? new Date();
  const issues: Issue[] = [];
  const styles = textStyles(doc);
  const paths = new Set([...doc.pages.map((p) => p.path), ...(options.knownPaths ?? [])]);
  const popups = new Set(Object.values(doc.nodes).filter((n) => n.type === "container" && n.props.popup).map((n) => n.id));
  const badLink = (href: string) => {
    const h = href.trim();
    if (!h || h === "#") return "goes nowhere";
    if (h.startsWith("#/")) {
      const path = h.slice(1).split(/[?#]/)[0] || "/";
      if (!paths.has(path) && ![...paths].some((p) => p !== "/" && path.startsWith(p + "/")) && !matchItemPage(doc, path) && !resolveRedirect(doc, path)) return `goes to a page that doesn't exist (${path})`;
      const anchor = h.slice(1).split("#")[1];
      const target = doc.pages.find((p) => p.path === path);
      if (anchor && target && !sectionAnchors(doc, target.id).some((a) => a.anchor === anchor)) return `goes to a section that doesn't exist (#${anchor} on ${target.name})`;
    }
    return null;
  };

  /** Checks one tree (a page, or a component's original); returns its main headlines, counting those inside copies. */
  const checkTree = (owner: { id: string; rootId: string }): number => {
    const page = owner;
    const seen = new Set<string>();
    let h1 = 0;
    // Walk the page, knowing each block's background (its own, or the nearest one around it)
    const walk = (id: string, bg: [number, number, number] | null, overPhoto: boolean) => {
      if (seen.has(id)) return;
      seen.add(id);
      const n: DesignNode | undefined = doc.nodes[id];
      if (!n) return;
      const ownBg = rgb(resolveColor(doc, n.style.backgroundColor));
      const here = ownBg ?? bg;
      const photo = overPhoto || !!n.style.backgroundImage || !!n.style.gradient;
      const at = (severity: Severity, message: string) => issues.push({ severity, pageId: page.id, nodeId: n.id, message });

      const show = n.style.show;
      if (hasSchedule(show)) {
        if (show.from && show.until && show.until < show.from) at("error", "This block's schedule ends before it starts, so visitors never see it");
        else if (scheduleState(show, now) === "ended") at("tip", `This block's schedule ended (${describeSchedule(show)}), so visitors no longer see it: delete it or give it new dates`);
      }
      if (n.type === "image" && !n.props.decorative && !n.bind?.alt) {
        const alt = n.props.alt.trim();
        if (!alt) at("error", "This image has no description (alt text): screen readers and Google need one, or mark it decorative");
        else if (looksLikeFileName(alt)) at("warning", `"${alt.slice(0, 40)}" looks like a file name: describe what the photo shows instead`);
      }
      if (n.type === "slideshow") {
        const missing = n.props.slides.filter((s) => !s.alt.trim()).length;
        if (missing) at("error", `${missing} slide${missing === 1 ? " has" : "s have"} no description (alt text)`);
        for (const s of n.props.slides) {
          const bad = s.href ? badLink(s.href) : null;
          if (bad) at("error", `A slide's link ${bad}`);
        }
      }
      if (n.type === "faq" && n.props.items.some((i) => !i.q.trim() || !i.a.trim())) at("warning", "An FAQ question or answer is empty");
      if (n.type === "compare") {
        if (!n.props.before.trim() || !n.props.after.trim()) at("warning", "A before-and-after block is missing a photo");
        if (!n.props.beforeAlt.trim() || !n.props.afterAlt.trim()) at("error", "A before-and-after photo has no description (alt text)");
      }
      if (n.type === "steps") {
        if (!n.props.items.length) at("warning", "A steps block has no steps yet");
        else if (n.props.items.some((it) => !it.title.trim())) at("warning", "A step has no title");
      }
      if ((n.type === "button" || (n.type === "list" && n.props.marker === "icon")) && n.props.lineIcon !== undefined && !iconByName(n.props.lineIcon))
        at("warning", n.type === "button" ? "A button's icon is missing: choose another" : "A list's icon is missing: choose another");
      if (n.type === "list" && n.props.marker === "icon" && n.props.lineIcon === undefined) at("warning", "A list is set to show an icon but none is chosen");
      if (n.style.opacity !== undefined && n.style.opacity < 60 && (n.type === "text" || n.type === "heading" || n.type === "button"))
        at("warning", `This ${n.type === "button" ? "button" : "text"} is ${100 - Math.round(n.style.opacity)}% see-through, which makes it hard to read: raise its Opacity`);
      if (n.type === "toc" && !pageHeadings(doc, page.rootId, n.props.depth === "h2h3").length)
        at("warning", "The Contents block has nothing to list: give this page some headings (Heading 2, the size of section titles)");
      if (n.type === "icon") {
        if (!iconByName(n.props.name)) at("warning", "An icon block's icon is missing: choose one");
        const bad = n.props.href ? badLink(n.props.href) : null;
        if (bad) at("error", `An icon's link ${bad}`);
        else if (n.props.href && !n.props.label?.trim()) at("error", "A linked icon needs words for screen readers (what it does)");
      }
      if (n.type === "plans") {
        if (!n.props.plans.length) at("warning", "A price plans block has no plans yet");
        // One problem per plan at most, so a block of empty plans doesn't fill the list
        for (const pl of n.props.plans) {
          const name = pl.name.trim();
          const bad = pl.button?.label.trim() && pl.button.href.trim() ? badLink(pl.button.href) : null;
          if (!name) at("warning", "A price plan has no name");
          else if (!pl.price.trim()) at("warning", `The ${name} plan has no price`);
          else if (bad) at("error", `The ${name} plan's button link ${bad}`);
          else if (pl.button?.label.trim() && !pl.button.href.trim()) at("warning", `The ${name} plan's button doesn't go anywhere yet`);
        }
        if (n.props.billing && !n.props.plans.some((pl) => pl.yearly?.price.trim())) at("warning", "The price plans' Monthly / Yearly switch is on, but no plan has a yearly price yet, so it's hidden");
        else if (n.props.billing) { const no = n.props.plans.filter((pl) => pl.name.trim() && !pl.yearly?.price.trim()); if (no.length) at("tip", `${no.map((pl) => pl.name.trim()).join(", ")} ${no.length === 1 ? "has" : "have"} no yearly price, so ${no.length === 1 ? "it shows" : "they show"} the same price both ways`); }
        if (n.props.plans.filter((pl) => pl.featured).length > 1) at("tip", "More than one plan is picked out: picking one helps visitors choose");
      }
      if (n.type === "logos") {
        if (!n.props.logos.length) at("warning", "A logo strip has no logos yet");
        const unnamed = n.props.logos.filter((l) => !l.alt.trim()).length;
        if (unnamed) at("error", `${unnamed} logo${unnamed === 1 ? " has" : "s have"} no name (screen readers and Google read it)`);
        for (const l of n.props.logos) { const bad = l.href ? badLink(l.href) : null; if (bad) { at("error", `The ${l.alt || "logo"} logo's link ${bad}`); break; } }
      }
      if (n.type === "quote" && !n.props.quote.trim()) at("warning", "A testimonial has no words in it yet");
      if (n.type === "gallery") {
        if (!n.props.photos.length) at("warning", "A gallery has no photos yet");
        const missing = n.props.photos.filter((ph) => !ph.alt.trim()).length;
        if (missing) at("error", `${missing} gallery photo${missing === 1 ? " has" : "s have"} no description (alt text)`);
        for (const ph of n.props.photos) if (ph.alt.trim() && looksLikeFileName(ph.alt)) { at("warning", `"${ph.alt.slice(0, 40)}" looks like a file name: describe what the photo shows instead`); break; }
      }
      if (n.type === "ticker" && !n.props.items.some((i) => i.trim())) at("warning", "Scrolling text has no words in it yet");
      if (n.type === "list" && !n.props.items.some((i) => i.trim())) at("warning", "A list has nothing in it yet");
      if (n.type === "stat" && !n.props.label.trim()) at("warning", "A number has no words under it, so visitors won't know what it counts");
      if (n.type === "table" && n.props.rows.every((r) => r.every((c) => !c.trim()))) at("warning", "A table has no words in it yet");
      if (n.type === "countdown") {
        const end = Date.parse(n.props.to);
        if (!Number.isFinite(end)) at("error", "This countdown has no date");
        else if (end < Date.now()) at("warning", `This countdown's date has passed, so it shows “${n.props.done.slice(0, 40)}”`);
      }
      if (n.type === "button") {
        if (!n.props.label.trim() && !n.bind?.label) at("error", "This button has no text");
        const bad = n.bind?.href ? null : n.props.opens ? (popups.has(n.props.opens) ? null : "opens a pop-up that's been deleted") : badLink(n.props.href);
        if (bad) at("error", `The button “${n.props.label || "…"}” ${bad}`);
      }
      if (n.type === "menu") {
        for (const item of n.props.items) {
          for (const link of [item, ...(item.children ?? [])]) {
            const bad = item.children?.length && link === item ? null : badLink(link.href);
            if (bad) at("error", `The menu link “${link.label}” ${bad}`);
          }
        }
      }
      if (n.type === "form" && !n.props.fields.some((f) => f.type === "email")) at("error", "This form has no email question, so you can't reply");
      if (n.type === "form") for (const f of n.props.fields) if ((f.type === "choice" || f.type === "multi") && (f.options ?? []).length < 2) { at("warning", `The form question "${f.label.slice(0, 40)}" needs at least 2 choices`); break; }
      if (n.type === "video" && !n.props.url.trim()) at("warning", "This video has no link");
      if (n.type === "map" && (n.props.places?.length ?? 0) >= 2) {
        const missing = n.props.places!.filter((pl) => !pl.address.trim()).length;
        if (missing) at("warning", `${missing} location${missing === 1 ? " on a map has" : "s on a map have"} no address`);
      } else if (n.type === "map" && !n.props.address.trim()) at("warning", "This map has no address");
      if (n.type === "collection") {
        const col = doc.collections?.find((c) => c.id === n.props.collectionId);
        if (!col) at("warning", "This collection list doesn't show a collection yet: choose one in its settings");
        else if (!col.items.length) at("tip", `“${col.name}” has no items yet, so its list is empty`);
      }
      if (n.type === "embed") {
        const plan = planEmbed(n.props.code);
        if (plan.kind === "none") at("warning", n.props.code.trim() ? `This embed can't be shown: ${plan.provider}` : "This embed is empty: paste a link or embed code");
        if (!n.props.title.trim()) at("warning", "Describe this embed (e.g. “Booking calendar”) for screen readers");
      }
      if (n.type === "heading" && n.props.level === 1) h1++;
      if (n.type === "component") {
        const original = doc.components?.find((c) => c.id === n.props.componentId);
        if (!original) at("error", "This copy's component was deleted");
        else h1 += headlinesIn(original.rootId, new Set([original.id]));
      }
      if ((n.type === "heading" || n.type === "text" || n.type === "button") && sizeOf(n, styles).size < 12) at("warning", "This text is very small (under 12px) and hard to read");
      if ((n.type === "heading" || n.type === "text") && !photo) {
        const fg = rgb(resolveColor(doc, n.style.color));
        if (fg && here) {
          const { size, weight } = sizeOf(n, styles);
          const large = size >= 24 || (weight >= 700 && size >= 18.66);
          const ratio = contrast(fg, here);
          if (ratio < (large ? 3 : 4.5)) at("warning", `This text is hard to read on its background (contrast ${ratio.toFixed(1)}:1; aim for ${large ? "3" : "4.5"}:1 or more)`);
        }
      }
      n.children.forEach((c) => walk(c, here, photo));
    };
    walk(page.rootId, rgb(resolveColor(doc, doc.nodes[page.rootId]?.style.backgroundColor)) ?? [255, 255, 255], false);
    return h1;
  };
  const headlinesIn = (id: string, inside: Set<string>): number => {
    const n = doc.nodes[id];
    if (!n) return 0;
    if (n.type === "component") {
      const c = doc.components?.find((x) => x.id === n.props.componentId);
      return c && !inside.has(c.id) ? headlinesIn(c.rootId, new Set([...inside, c.id])) : 0;
    }
    return (n.type === "heading" && n.props.level === 1 ? 1 : 0) + n.children.reduce((sum, c) => sum + headlinesIn(c, inside), 0);
  };

  // Each component's original once ("Show me" opens it); copies use its design
  for (const c of doc.components ?? []) checkTree(c);
  for (const page of doc.pages) {
    const h1 = checkTree(page);
    if (h1 === 0) issues.push({ severity: "warning", pageId: page.id, message: "This page has no main headline (a Title-size heading); Google and screen readers use it" });
    if (h1 > 1) issues.push({ severity: "warning", pageId: page.id, message: `This page has ${h1} main headlines; keep one and make the others Section-size` });
    if (page !== doc.pages[0] && options.knownPaths?.some((r) => r !== "/" && (page.path === r || page.path.startsWith(r + "/"))))
      issues.push({ severity: "error", pageId: page.id, message: `This page's address ${page.path} is already used by a built-in page of your site, so visitors can't reach it. Change the address (Project → This page)` });
    if (page.id === doc.notFoundPage) continue; // the Not found page isn't for Google
    if (!page.seo?.title && !page.collection) issues.push({ severity: "tip", pageId: page.id, message: "Add a title for Google (Project → This page → Search and sharing)" });
    if (!page.seo?.description && !page.collection) issues.push({ severity: "tip", pageId: page.id, message: "Add a description for Google and link previews" });
  }
  for (const lang of doc.languages?.others ?? []) {
    const p = translationProgress(doc, lang);
    const left = p.total - p.done;
    if (left) issues.push({ severity: "tip", pageId: doc.pages[0]!.id, message: `${languageName(lang)}: ${left} thing${left === 1 ? "" : "s"} not translated yet, so ${left === 1 ? "it shows" : "they show"} in your main language (🌐 → Translate the rest)` });
  }
  // Outside content loading without asking (cookies from YouTube, Google Maps…)
  const outside = Object.values(doc.nodes).filter((n) => (n.type === "video" && /youtu|vimeo/.test(n.props.url)) || (n.type === "map" && (n.props.address.trim() || n.props.places?.some((pl) => pl.address.trim()))) || (n.type === "embed" && n.props.code.trim()));
  if (outside.length && !doc.theme.privacy?.askFirst)
    issues.push({ severity: "tip", pageId: doc.pages[0]!.id, message: `${outside.length} video, map or embed block${outside.length === 1 ? " loads" : "s load"} content from other companies that can set cookies. If you have visitors in Europe, the UK or California, turn on Project → Privacy → Ask visitors first` });
  for (const b of doc.theme.contactButtons?.buttons ?? []) {
    const bad = b.kind === "link" && b.value.trim().startsWith("#/") ? badLink(b.value) : null;
    const problem = contactProblem(b) ?? (bad ? `The “${b.label || CONTACT_WORDS.link}” button ${bad}` : undefined);
    if (problem) issues.push({ severity: "error", pageId: doc.pages[0]!.id, message: `${problem} (Project → Quick contact buttons)` });
  }
  for (const r of redirectProblems(doc, options.knownPaths)) issues.push({ severity: r.severity, pageId: doc.pages[0]!.id, message: r.message });
  const order: Record<Severity, number> = { error: 0, warning: 1, tip: 2 };
  return issues.sort((a, b) => order[a.severity] - order[b.severity]);
}

/** "IMG_1234.jpg", "DSC0042", "photo-1.png": alt text that is really a file name. */
export function looksLikeFileName(text: string): boolean {
  return /\.(jpe?g|png|webp|gif|heic|avif|svg)$/i.test(text) || /^(img|dsc|dscn|pxl|photo|image|screenshot)[\s_-]?\d/i.test(text) || /^[\w-]*\d{4,}[\w-]*$/.test(text);
}

/** A first guess at alt text from a file name ("yoga-class_sunrise.jpg" → "Yoga class sunrise"), or "" when the name says nothing. */
export function altFromFileName(name: string): string {
  const base = name.replace(/\.[a-z0-9]+$/i, "");
  if (looksLikeFileName(base) || /^[0-9a-f-]{12,}$/i.test(base)) return "";
  const words = base.replace(/[_-]+/g, " ").replace(/([a-z])([A-Z])/g, "$1 $2").replace(/\s+/g, " ").trim();
  if (words.length < 3 || !/[a-z]{3}/i.test(words)) return "";
  return words.charAt(0).toUpperCase() + words.slice(1).toLowerCase();
}

const hex = (c: [number, number, number]) => "#" + c.map((v) => Math.round(Math.min(255, Math.max(0, v))).toString(16).padStart(2, "0")).join("");

/**
 * Makes every heading and text block under `rootId` readable on its own background (WCAG AA, as the checker
 * measures it): a failing color is nudged lighter or darker until it passes, else becomes black or white.
 * Text over photos and gradients is left alone. Returns new nodes (the given ones aren't changed).
 */
export function makeReadable(nodes: Record<string, DesignNode>, rootId: string, background: string | undefined,
  /** Turns site colors ("$text") into colors, when the nodes may use them. */
  resolve: (v: string | undefined) => string | undefined = (v) => v): Record<string, DesignNode> {
  const out = { ...nodes };
  const fix = (id: string, bg: [number, number, number] | null, photo: boolean) => {
    const n = out[id];
    if (!n) return;
    const here = rgb(resolve(n.style.backgroundColor)) ?? bg;
    const overPhoto = photo || !!n.style.backgroundImage || !!n.style.gradient;
    const fg = rgb(resolve(n.style.color));
    if ((n.type === "heading" || n.type === "text") && fg && here && !overPhoto) {
      const { size, weight } = sizeOf(n, DEFAULT_TEXT_STYLES);
      const need = size >= 24 || (weight >= 700 && size >= 18.66) ? 3.1 : 4.6;
      if (contrast(fg, here) < need) {
        const darkBg = contrast([255, 255, 255], here) > contrast([0, 0, 0], here);
        let c = fg;
        for (let i = 0; i < 40 && contrast(c, here) < need; i++) c = c.map((v) => (darkBg ? v + (255 - v) * 0.1 : v * 0.9)) as [number, number, number];
        if (contrast(c, here) < need) c = darkBg ? [255, 255, 255] : [17, 17, 17];
        out[id] = { ...n, style: { ...n.style, color: hex(c) } } as DesignNode;
      }
    }
    n.children.forEach((ch) => fix(ch, here, overPhoto));
  };
  fix(rootId, rgb(resolve(background)) ?? [255, 255, 255], false);
  return out;
}
