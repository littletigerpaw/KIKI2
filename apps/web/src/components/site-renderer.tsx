import type { CSSProperties, ReactNode } from "react";
import { DesignRenderer } from "@kiki-studio/renderer";
import { API_URL } from "@/lib/config";
import { parseDocument, type DesignDocument, type PluginNode } from "@kiki-studio/schema";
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

/** Studio links pages as "#/about" (for exported sites); on the store they're real addresses under `base`. */
export function storeLink(base: string) {
  return (href: string) => {
    if (!href.startsWith("#/")) return href;
    const path = href.slice(1);
    return `${base}${path === "/" ? "" : path}` || "/";
  };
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

export function SiteRenderer({ design, path = "/", base = "", renderPlugin, menuExtras, formEndpoint }: {
  design: Design; path?: string; base?: string; renderPlugin?: (node: PluginNode) => ReactNode; menuExtras?: ReactNode; formEndpoint?: string;
}) {
  const page = design.pages.find((pg) => pg.path === path);
  if (!page) return null;
  const studio = parseDocument(design);
  if (studio.success) {
    return (
      <div style={{ color: "#111827", background: "#fff" }}>
        <DesignRenderer doc={studio.data} pageId={page.id} renderPlugin={renderPlugin} menuExtras={menuExtras} linkTo={storeLink(base)} formEndpoint={formEndpoint} />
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
  const header: DesignDocument = {
    ...studio.data,
    pages: [{ id: "header", name: "Header", path: "/", rootId: menuId }],
    nodes: { [menuId]: { ...node, props: { ...node.props, placement: "top" } } },
  };
  // On KIKI's own store pages (booking, shop…) the header also carries the site's music and sound effects
  const withPages = audio ? { ...header, pages: [{ ...header.pages[0]!, music: studio.data.pages.find((p) => p.path === "/")?.music }] } : header;
  return <DesignRenderer doc={withPages} menuExtras={extras} linkTo={storeLink(base)} audio={audio} />;
}

/** Where a store's contact forms send their messages (the business's KIKI inbox). */
export const messagesEndpoint = (host: string) => `${API_URL}/shop/messages?host=${encodeURIComponent(host)}`;

/** The site's shared footer (Home sections set to show at the bottom of every page), for KIKI's own store pages. */
export function SiteFooter({ design, base, formEndpoint }: { design: Design; base: string; formEndpoint?: string }) {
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
    pages: [{ id: "footer", name: "Footer", path: "/", rootId }],
    nodes: { ...studio.data.nodes, [rootId]: { id: rootId, type: "container", props: { direction: "column", gap: 0 }, style: {}, children: ids } },
  };
  return <DesignRenderer doc={doc} linkTo={storeLink(base)} formEndpoint={formEndpoint} audio={false} />;
}

/** Whether the site has a shared footer. */
export const hasSharedFooter = (design: Design) => {
  const home = design.pages[0];
  return !!home && (design.nodes[home.rootId]?.children ?? []).some((id) => (design.nodes[id]?.props as { everyPage?: string } | undefined)?.everyPage === "bottom");
};
