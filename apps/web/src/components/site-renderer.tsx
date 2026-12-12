import type { CSSProperties, ReactNode } from "react";
import { DesignRenderer } from "@kiki-studio/renderer";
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
function storeLinks(doc: DesignDocument, base: string): DesignDocument {
  const nodes = Object.fromEntries(Object.entries(doc.nodes).map(([id, n]) => {
    if (n.type !== "button" || !n.props.href.startsWith("#/")) return [id, n];
    const path = n.props.href.slice(1);
    return [id, { ...n, props: { ...n.props, href: `${base}${path === "/" ? "" : path}` || "/" } }];
  }));
  return { ...doc, nodes };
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

export function SiteRenderer({ design, path = "/", base = "", renderPlugin }: {
  design: Design; path?: string; base?: string; renderPlugin?: (node: PluginNode) => ReactNode;
}) {
  const page = design.pages.find((pg) => pg.path === path);
  if (!page) return null;
  const studio = parseDocument(design);
  if (studio.success) {
    return (
      <div style={{ color: "#111827", background: "#fff" }}>
        <DesignRenderer doc={storeLinks(studio.data, base)} pageId={page.id} renderPlugin={renderPlugin} />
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
