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
  const { padding, paddingX, paddingY, borderWidth, borderColor, maxWidth, minWidth, flex, mobile: _m, hideOnMobile: _hm, hideOnDesktop: _hd, ...rest } = style;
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

/** Pages narrower than this get the phone layout. */
export const PHONE_MAX = 640;
const ALIGNS = new Set(["left", "right", "center", "justify"]);
const px = (n: unknown) => (typeof n === "number" && Number.isFinite(n) ? `${Math.max(0, Math.round(n))}px` : null);

/**
 * The phone (and hide-on-computer) rules for a design. Pages adapt to their OWN width (CSS container
 * queries on the page wrapper), so the editor's phone preview, published sites and exports all match.
 * Inline styles can't do this, hence a style sheet keyed by each node's data-ks attribute.
 */
export function responsiveCss(doc: DesignDocument): string {
  const phone: string[] = [];
  const desktop: string[] = [];
  for (const node of Object.values(doc.nodes)) {
    const sel = `[data-ks="${node.id.replace(/[^a-zA-Z0-9_-]/g, "")}"]`;
    const s = node.style;
    const m = s.mobile ?? {};
    const rules: string[] = [];
    if (s.hideOnMobile) rules.push("display:none");
    // Text size: theirs, else big text shrinks automatically
    const fs = px(m.fontSize) ?? (typeof s.fontSize === "number" && s.fontSize > 32 ? px(Math.max(26, s.fontSize * 0.62)) : null);
    if (fs) rules.push(`font-size:${fs}`);
    if (m.textAlign && ALIGNS.has(m.textAlign)) rules.push(`text-align:${m.textAlign}`);
    // Spacing: theirs, else large spacing tightens automatically
    const py = m.paddingY ?? m.padding ?? (((s.paddingY ?? s.padding) ?? 0) > 48 ? ((s.paddingY ?? s.padding)! * 0.6) : undefined);
    const pxx = m.paddingX ?? m.padding ?? (((s.paddingX ?? s.padding) ?? 0) > 32 ? 20 : undefined);
    if (px(py)) rules.push(`padding-top:${px(py)};padding-bottom:${px(py)}`);
    if (px(pxx)) rules.push(`padding-left:${px(pxx)};padding-right:${px(pxx)}`);
    const h = px(m.height) ?? (typeof s.height === "number" && s.height > 320 ? px(s.height * 0.65) : null);
    if (h) rules.push(`height:${h}`);
    if (node.type === "container") {
      if (px(m.gap)) rules.push(`gap:${px(m.gap)}`);
      if (node.props.direction === "row" && node.props.stackOnMobile) {
        rules.push("flex-direction:column;align-items:stretch");
        phone.push(`${sel}>*{flex:0 0 auto!important;min-width:0!important;max-width:100%!important}`);
      }
    }
    if (rules.length) phone.push(`${sel}{${rules.map((r) => r.split(";").map((x) => `${x}!important`).join(";")).join(";")}}`);
    if (s.hideOnDesktop) desktop.push(`${sel}{display:none!important}`);
  }
  return [
    phone.length ? `@container ks (max-width:${PHONE_MAX}px){${phone.join("")}}` : "",
    desktop.length ? `@container ks (min-width:${PHONE_MAX + 1}px){${desktop.join("")}}` : "",
  ].join("");
}

/** The page wrapper's own style: it's the "container" the phone rules measure. */
export const PAGE_CONTAINER = { containerType: "inline-size", containerName: "ks" } as const;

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
          {...extra} data-ks={node.id}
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
        <Tag {...extra} data-ks={node.id} style={{ margin: 0, ...style }}>
          {node.props.text}
        </Tag>
      );
    }

    case "text":
      return (
        <p {...extra} data-ks={node.id} style={{ margin: 0, lineHeight: 1.6, ...style }}>
          {node.props.text}
        </p>
      );

    case "button":
      return (
        <a
          {...extra} data-ks={node.id}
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
          {...extra} data-ks={node.id}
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
        <div {...extra} data-ks={node.id} data-plugin={node.props.kind} style={style}>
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
    <div style={{ fontFamily: doc.theme.fontFamily, minHeight: "100%", ...PAGE_CONTAINER }}>
      <style>{responsiveCss(doc)}</style>
      <RenderNode id={page.rootId} doc={doc} {...options} />
    </div>
  );
}
