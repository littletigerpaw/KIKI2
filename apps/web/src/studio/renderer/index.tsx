import type { CSSProperties, HTMLAttributes, ReactNode } from "react";
import type { DesignDocument, DesignNode, PluginNode, Style } from "@kiki-studio/schema";

/** Extra attributes a host (like the editor) can attach to every rendered node. */
export type NodeAttributes = HTMLAttributes<HTMLElement> & { [key: `data-${string}`]: string | undefined };

export interface RenderOptions {
  /** Called for each node; the result is spread onto that node's element. */
  getNodeProps?: (node: DesignNode) => NodeAttributes;
  /** Shown inside an empty container (the editor uses this for a drop hint). */
  renderEmpty?: (node: DesignNode) => ReactNode;
  /** Draws the host app's plugin blocks (e.g. a live product grid). Without it they show as placeholders. */
  renderPlugin?: (node: PluginNode) => ReactNode;
}

/** What a plugin block looks like when no host draws it (plain KIKI Studio, exports). */
export function PluginPlaceholder({ node }: { node: PluginNode }) {
  return (
    <div style={{ border: "2px dashed #c7cbd4", borderRadius: 8, padding: 24, textAlign: "center", color: "#6b7280", fontSize: 14 }}>
      {node.props.kind} block
    </div>
  );
}

const ALIGN = { start: "flex-start", center: "center", end: "flex-end", stretch: "stretch" } as const;
const JUSTIFY = { start: "flex-start", center: "center", end: "flex-end", between: "space-between" } as const;

/** Converts a design Style into real CSS. */
export function toCss(style: Style): CSSProperties {
  const { padding, paddingX, paddingY, borderWidth, borderColor, maxWidth, minWidth, flex, ...rest } = style;
  const css: CSSProperties = { ...rest };

  if (paddingX !== undefined || paddingY !== undefined) {
    css.padding = `${paddingY ?? padding ?? 0}px ${paddingX ?? padding ?? 0}px`;
  } else if (padding !== undefined) {
    css.padding = padding;
  }
  if (borderWidth) css.border = `${borderWidth}px solid ${borderColor ?? "#e5e7eb"}`;
  if (maxWidth !== undefined) {
    css.maxWidth = maxWidth;
    css.width = "100%";
    css.margin = "0 auto"; // center the block
  }
  if (minWidth !== undefined) css.minWidth = `min(${minWidth}px, 100%)`; // never wider than the screen
  if (flex !== undefined) css.flex = `${flex} 1 0%`;
  return css;
}

interface RenderNodeProps extends RenderOptions {
  id: string;
  doc: DesignDocument;
  /** The parent section's alignment, so buttons know whether to size to their text. */
  parentAlign?: string;
}

export function RenderNode({ id, doc, getNodeProps, renderEmpty, renderPlugin, parentAlign }: RenderNodeProps) {
  const node = doc.nodes[id];
  if (!node) return null;

  const extra = getNodeProps?.(node) ?? {};
  const style = toCss(node.style);
  const options = { getNodeProps, renderEmpty, renderPlugin };

  switch (node.type) {
    case "container":
      return (
        <div
          {...extra}
          style={{
            display: "flex",
            flexDirection: node.props.direction,
            gap: node.props.gap,
            alignItems: node.props.align ? ALIGN[node.props.align] : undefined,
            justifyContent: node.props.justify ? JUSTIFY[node.props.justify] : undefined,
            flexWrap: node.props.wrap ? "wrap" : undefined,
            ...style,
          }}
        >
          {node.children.length === 0 && renderEmpty?.(node)}
          {node.children.map((childId) => (
            <RenderNode key={childId} id={childId} doc={doc} parentAlign={node.props.align} {...options} />
          ))}
        </div>
      );

    case "heading": {
      const Tag = `h${node.props.level}` as "h1" | "h2" | "h3";
      return (
        <Tag {...extra} style={{ margin: 0, ...style }}>
          {node.props.text}
        </Tag>
      );
    }

    case "text":
      return (
        <p {...extra} style={{ margin: 0, lineHeight: 1.6, ...style }}>
          {node.props.text}
        </p>
      );

    case "button":
      return (
        <a
          {...extra}
          href={node.props.href}
          style={{
            display: "inline-block",
            alignSelf: parentAlign ? undefined : "flex-start",
            textAlign: "center",
            textDecoration: "none",
            backgroundColor: doc.theme.primaryColor,
            color: "#ffffff",
            ...style,
          }}
        >
          {node.props.label}
        </a>
      );

    case "image":
      return (
        <img
          {...extra}
          src={node.props.src}
          alt={node.props.alt}
          loading="lazy"
          style={{
            maxWidth: "100%",
            display: "block",
            ...(node.style.height !== undefined ? { width: "100%", objectFit: "cover" } : {}),
            ...style,
          }}
        />
      );

    case "plugin":
      return (
        <div {...extra} data-plugin={node.props.kind} style={style}>
          {renderPlugin ? renderPlugin(node) : <PluginPlaceholder node={node} />}
        </div>
      );
  }
}

interface DesignRendererProps extends RenderOptions {
  doc: DesignDocument;
  /** Which page to draw; defaults to the first page. */
  pageId?: string;
}

/** Renders one page of a design document. */
export function DesignRenderer({ doc, pageId, ...options }: DesignRendererProps) {
  const page = doc.pages.find((p) => p.id === pageId) ?? doc.pages[0];
  if (!page) return null;
  return (
    <div style={{ fontFamily: doc.theme.fontFamily, minHeight: "100%" }}>
      <RenderNode id={page.rootId} doc={doc} {...options} />
    </div>
  );
}
