import type { CSSProperties, ReactNode } from "react";
import { DesignRenderer } from "@kiki-studio/renderer";
import { optimizedSrcSet } from "@/lib/images";
import { API_URL } from "@/lib/config";
import { languageNative, matchItemPage, parseDocument, translateDoc, type DesignDocument, type PluginNode } from "@kiki-studio/schema";
import type { Design, DesignNode } from "@/lib/types";

// Draws a business's published KIKI Studio design on its store. Designs in Studio's format go through
// Studio's own renderer (exactly what the editor shows); older designs use the simple fallback below.

const num = (v: unknown) => (typeof v === "number" ? v : undefined);
const str = (v: unknown) => (typeof v === "string" ? v : undefined);

function nodeStyle(node: DesignNode): CSSProperties {
  const s = node.style ?? {};
  const p = node.props ?? {};
  const style: CSSProperties = {
    paddingTop: num(s.paddingY) ?? num(s.paddingTop),
    paddingBottom: num(s.paddingY) ?? num(s.paddingBottom),
    paddingLeft: num(s.paddingX) ?? num(s.paddingLeft),
    paddingRight: num(s.paddingX) ?? num(s.paddingRight),
    fontSize: num(s.fontSize),
    fontWeight: num(s.fontWeight),
    textAlign: str(s.textAlign) as CSSProperties["textAlign"],
    color: str(s.color),
    background: str(s.background) ?? str(s.backgroundColor),
    maxWidth: num(s.maxWidth),
    borderRadius: num(s.borderRadius),
  };
  if (node.type === "container") {
    Object.assign(style, {
      display: "flex",
      flexDirection: p.direction === "row" ? "row" : "column",
      gap: num(p.gap),
      alignItems: { start: "flex-start", center: "center", end: "flex-end" }[str(p.align) ?? ""] ?? undefined,
    });
  }
  return style;
}

function Node({ id, design }: { id: string; design: Design }): ReactNode {
  const node = design.nodes[id];
  if (!node) return null;
  const style = nodeStyle(node);
  const p = node.props ?? {};
  const children = (node.children ?? []).map((child) => <Node key={child} id={child} design={design} />);

  switch (node.type) {
    case "container":
    case "section":
      return <div style={style}>{children}</div>;
    case "heading": {
      const level = Math.min(Math.max(num(p.level) ?? 2, 1), 6);
      const Tag = `h${level}` as "h1";
      return <Tag style={{ margin: 0, ...style }}>{str(p.text)}</Tag>;
    }
    case "text":
      return <p style={{ margin: 0, lineHeight: 1.6, ...style }}>{str(p.text)}</p>;
    case "button":
    case "link":
      return (
        <a
          href={str(p.href) ?? "#"}
          style={{
            display: "inline-block",
            padding: node.type === "button" ? "12px 24px" : undefined,
            borderRadius: 8,
            background: node.type === "button" ? "var(--site-primary)" : undefined,
            color: node.type === "button" ? "#fff" : "var(--site-primary)",
            textDecoration: "none",
            fontWeight: 600,
            ...style,
          }}
        >
          {str(p.text) ?? str(p.label)}
        </a>
      );
    case "image":
      // eslint-disable-next-line @next/next/no-img-element
      return <img src={str(p.src)} alt={str(p.alt) ?? ""} style={{ maxWidth: "100%", ...style }} />;
    default:
      return children.length ? <div style={style}>{children}</div> : null;
  }
}

/**
 * Studio links pages as "#/about" (for exported sites); on the store they're real addresses under `base`.
 * In another language, links to the design's own pages stay in that language (/fr/about); KIKI's pages don't change.
 */
export function storeLink(base: string, lang?: string | null, design?: { pages: { path: string }[] }) {
  return (href: string) => {
    if (!href.startsWith("#/")) return href;
    const path = href.slice(1);
    const pagePath = path.split(/[?#]/)[0] || "/";
    const prefix = lang && design?.pages.some((p) => p.path === pagePath) ? `/${lang}` : "";
    return `${base}${prefix}${path === "/" ? "" : path}` || "/";
  };
}

/** The language an address is in: "/fr/about" → fr and "/about" (when the site has French); else the main language. */
export function splitLanguage(design: Design | undefined, segments: string[] | undefined): { lang: string | null; path: string } {
  const parts = segments ?? [];
  const lang = parts[0] && design?.languages?.others.includes(parts[0]) ? parts[0] : null;
  return { lang, path: "/" + (lang ? parts.slice(1) : parts).join("/") };
}

/** Links to this page in each of the site's languages (in the menu). */
export function LanguageSwitcher({ design, path, lang, base }: { design: Design; path: string; lang: string | null; base: string }) {
  const others = design.languages?.others ?? [];
  if (!others.length) return null;
  const main = design.languages?.main ?? "en";
  const href = (code: string) => `${base}${code === main ? "" : `/${code}`}${path === "/" ? "" : path}` || "/";
  return (
    <nav aria-label="Language" className="flex items-center gap-1 text-sm [&_a]:!text-inherit">
      {[main, ...others].map((code) => {
        const current = (lang ?? main) === code;
        return (
          <a key={code} href={href(code)} hrefLang={code} lang={code} aria-current={current ? "true" : undefined} title={languageNative(code)}
            className={`rounded px-1.5 py-0.5 uppercase ${current ? "font-bold underline underline-offset-4" : "opacity-70 hover:opacity-100"}`}>
            {code}
          </a>
        );
      })}
    </nav>
  );
}

/** The menu at the top of a design page (a Menu block placed directly on the page), if any. */
export function pageMenu(design: Design, path: string): string | null {
  const page = design.pages.find((pg) => pg.path === path);
  const root = page ? design.nodes[page.rootId] : undefined;
  return (root?.children ?? []).find((id) => design.nodes[id]?.type === "menu") ?? null;
}

/** Whether a page of the design places KIKI live blocks itself (then the store doesn't add its own sections). */
export function hasLiveBlocks(design: Design, path: string): boolean {
  const page = design.pages.find((pg) => pg.path === path);
  if (!page) return false;
  const seen = new Set<string>();
  const walk = (id: string): boolean => {
    if (seen.has(id)) return false;
    seen.add(id);
    const node = design.nodes[id];
    return !!node && (node.type === "plugin" || (node.children ?? []).some(walk));
  };
  return walk(page.rootId);
}

export function SiteRenderer({ design, path = "/", base = "", renderPlugin, menuExtras, formEndpoint, lang = null, abUrl, consentKey }: {
  design: Design; path?: string; base?: string; renderPlugin?: (node: PluginNode) => ReactNode; menuExtras?: ReactNode; formEndpoint?: string;
  /** Where the visitor's cookie choice is kept (videos and maps that ask first load once it's "granted"). */
  consentKey?: string;
  /** Another of the site's languages (its words are shown; the main language when null). */
  lang?: string | null;
  /** Where A/B test counts go (see abEndpoint). */
  abUrl?: string;
}) {
  const studio = parseDocument(design);
  // An item page ("/team/alex-rivera"): the collection's item page, showing that item
  const hit = studio.success && !design.pages.some((pg) => pg.path === path) ? matchItemPage(studio.data, path) : null;
  const page = hit ? hit.page : design.pages.find((pg) => pg.path === path);
  if (!page) return null;
  if (studio.success) {
    return (
      <div style={{ color: "#111827", background: "#fff" }}>
        <DesignRenderer doc={translateDoc(studio.data, lang)} pageId={page.id} item={hit?.item.id} renderPlugin={renderPlugin} formEndpoint={formEndpoint}
          lang={lang ?? studio.data.languages?.main} linkTo={storeLink(base, lang, studio.data)} abEndpoint={abUrl} consentKey={consentKey} imageSrcSet={optimizedSrcSet}
          menuExtras={<>{design.languages?.others.length ? <LanguageSwitcher design={design} path={path} lang={lang} base={base} /> : null}{menuExtras}</>} />
      </div>
    );
  }
  return (
    <div
      style={
        {
          "--site-primary": design.theme?.primaryColor ?? "#4f46e5",
          fontFamily: design.theme?.fontFamily ?? "system-ui, sans-serif",
          color: "#111827",
          background: "#fff",
        } as CSSProperties
      }
    >
      <Node id={page.rootId} design={design} />
    </div>
  );
}


/** The site's own menu (from its home page) as the store's header on every page, always across the top. */
export function SiteMenu({ design, menuId, base, extras, audio = false }: { design: Design; menuId: string; base: string; extras?: ReactNode; audio?: boolean }) {
  const studio = parseDocument(design);
  const node = studio.success ? studio.data.nodes[menuId] : undefined;
  if (!studio.success || node?.type !== "menu") return null;
  // Quick contact buttons come with the header only on KIKI's own pages (audio); design pages draw their own
  const header: DesignDocument = {
    ...studio.data,
    theme: audio ? studio.data.theme : { ...studio.data.theme, contactButtons: undefined },
    pages: [{ id: "header", name: "Header", path: "/", rootId: menuId }],
    nodes: { [menuId]: { ...node, props: { ...node.props, placement: "top" } } },
  };
  // On KIKI's own store pages (booking, shop…) the header also carries the site's music and sound effects
  const withPages = audio ? { ...header, pages: [{ ...header.pages[0]!, music: studio.data.pages.find((p) => p.path === "/")?.music }] } : header;
  return <DesignRenderer doc={withPages} menuExtras={extras} linkTo={storeLink(base)} audio={audio} />;
}

/** Where a store's A/B test views and goals are counted. */
export const abEndpoint = (host: string) => `${API_URL}/shop/ab?host=${encodeURIComponent(host)}`;

/** Where a store's contact forms send their messages (the business's KIKI inbox). */
export const messagesEndpoint = (host: string) => `${API_URL}/shop/messages?host=${encodeURIComponent(host)}`;

/** The site's shared footer (Home sections set to show at the bottom of every page), for KIKI's own store pages. */
export function SiteFooter({ design, base, formEndpoint, consentKey }: { design: Design; base: string; formEndpoint?: string; consentKey?: string }) {
  const studio = parseDocument(design);
  if (!studio.success) return null;
  const home = studio.data.pages[0];
  const ids = home ? (studio.data.nodes[home.rootId]?.children ?? []).filter((id) => {
    const n = studio.data.nodes[id];
    return n?.type === "container" && n.props.everyPage === "bottom";
  }) : [];
  if (!ids.length) return null;
  const rootId = "kiki-shared-footer";
  const doc: DesignDocument = {
    ...studio.data,
    theme: { ...studio.data.theme, contactButtons: undefined }, // the header (or the design page) has them
    pages: [{ id: "footer", name: "Footer", path: "/", rootId }],
    nodes: { ...studio.data.nodes, [rootId]: { id: rootId, type: "container", props: { direction: "column", gap: 0 }, style: {}, children: ids } },
  };
  return <DesignRenderer doc={doc} linkTo={storeLink(base)} formEndpoint={formEndpoint} audio={false} consentKey={consentKey} imageSrcSet={optimizedSrcSet} />;
}

/** Whether the site has a shared footer. */
export const hasSharedFooter = (design: Design) => {
  const home = design.pages[0];
  return !!home && (design.nodes[home.rootId]?.children ?? []).some((id) => (design.nodes[id]?.props as { everyPage?: string } | undefined)?.everyPage === "bottom");
};
