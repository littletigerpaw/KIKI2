import type { CSSProperties, ReactNode } from "react";
import type { Design, DesignNode } from "@/lib/types";

// Draws a KIKI Studio design. Milestone 3 replaces this with the full Studio renderer;
// for now it covers the starter blocks plus a few common ones.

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

export function SiteRenderer({ design, path = "/" }: { design: Design; path?: string }) {
  const page = design.pages.find((pg) => pg.path === path);
  if (!page) return null;
  return (
    <div
      style={
        {
          "--site-primary": design.theme?.primaryColor ?? "#4f46e5",
          fontFamily: design.theme?.fontFamily ?? "system-ui, sans-serif",
          color: "#111827",
          background: "#fff",
          minHeight: "100vh",
        } as CSSProperties
      }
    >
      <Node id={page.rootId} design={design} />
    </div>
  );
}
