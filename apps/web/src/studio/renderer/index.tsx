import type { CSSProperties, HTMLAttributes, ReactNode } from "react";
import type { DesignDocument, DesignNode, MenuNode, PluginNode, Style } from "@kiki-studio/schema";

/** Extra attributes a host (like the editor) can attach to every rendered node. */
export type NodeAttributes = HTMLAttributes<HTMLElement> & { [key: `data-${string}`]: string | undefined };

export interface RenderOptions {
  /** Called for each node; the result is spread onto that node's element. */
  getNodeProps?: (node: DesignNode) => NodeAttributes;
  /** Shown inside an empty container (the editor uses this for a drop hint). */
  renderEmpty?: (node: DesignNode) => ReactNode;
  /** Draws the host app's plugin blocks (e.g. a live product grid). Without it they show as placeholders. */
  renderPlugin?: (node: PluginNode) => ReactNode;
  /** Extra things the host adds to the end of every menu (e.g. account and cart links). */
  menuExtras?: ReactNode;
  /** Turns a design link (pages are "#/about") into a real address, e.g. on a host's live site. */
  linkTo?: (href: string) => string;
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
  const hasMenu = Object.values(doc.nodes).some((n) => n.type === "menu");
  return [
    hasMenu ? MENU_CSS + sideMenuCss(doc) : "",
    phone.length ? `@container ks (max-width:${PHONE_MAX}px){${phone.join("")}}` : "",
    desktop.length ? `@container ks (min-width:${PHONE_MAX + 1}px){${desktop.join("")}}` : "",
  ].join("");
}

/** The site menu: 5 styles, top or side, drop-downs and a ☰ menu, all without scripts (CSS and <details>). */
function Menu({ node, doc, extra, extras, to }: { node: MenuNode; doc: DesignDocument; extra: NodeAttributes; extras?: ReactNode; to: (href: string) => string }) {
  const { brand, logo, items, cta, placement, variant, hamburger, sticky } = node.props;
  const { backgroundColor, color, ...rest } = toCss(node.style);
  const vars = { "--ksm-bg": backgroundColor ?? "#ffffff", "--ksm-fg": color ?? "#111827", "--ksm-accent": doc.theme.primaryColor } as CSSProperties;
  const button = cta && cta.label ? <a className="ksm-cta" href={to(cta.href)}>{cta.label}</a> : null;
  return (
    <nav
      {...extra}
      data-ks={node.id}
      className={["ksm", extra.className].filter(Boolean).join(" ")}
      data-variant={variant}
      data-place={placement}
      data-burger={hamburger}
      data-sticky={sticky && placement === "top" ? "" : undefined}
      aria-label="Main menu"
      style={{ ...vars, ...rest }}
    >
      <div className="ksm-bar">
        <a className="ksm-brand" href={to("#/")}>
          {logo && <img className="ksm-logo" src={logo} alt={brand ? "" : "Home"} />}
          {brand && <span>{brand}</span>}
        </a>
        <div className="ksm-wide">
          <ul className="ksm-links">
            {items.map((item, i) =>
              item.children?.length ? (
                <li key={i} className="ksm-drop" tabIndex={0}>
                  <span className="ksm-link">{item.label}<span className="ksm-caret" aria-hidden>▾</span></span>
                  <ul className="ksm-sub">
                    {item.children.map((c, j) => <li key={j}><a className="ksm-sublink" href={to(c.href)}>{c.label}</a></li>)}
                  </ul>
                </li>
              ) : (
                <li key={i}><a className="ksm-link" href={to(item.href)}>{item.label}</a></li>
              ),
            )}
          </ul>
          {button}
          {extras && <span className="ksm-extras">{extras}</span>}
        </div>
        {hamburger !== "never" && (
          <details className="ksm-burger">
            <summary className="ksm-toggle" aria-label="Menu"><span aria-hidden>☰</span></summary>
            <div className="ksm-panel">
              {items.map((item, i) =>
                item.children?.length ? (
                  <div key={i}>
                    <div className="ksm-group">{item.label}</div>
                    {item.children.map((c, j) => <a key={j} className="ksm-indent" href={to(c.href)}>{c.label}</a>)}
                  </div>
                ) : (
                  <a key={i} href={to(item.href)}>{item.label}</a>
                ),
              )}
              {button}
              {extras && <span className="ksm-extras">{extras}</span>}
            </div>
          </details>
        )}
      </div>
    </nav>
  );
}

/** How menus look and behave (only added to pages that have one). */
export const MENU_CSS = `.ksm{position:relative;z-index:30;font-size:15px;color:var(--ksm-fg);background:var(--ksm-bg)}
.ksm a{color:inherit;text-decoration:none}.ksm ul{list-style:none;margin:0;padding:0}
.ksm-bar{display:flex;align-items:center;gap:24px;padding:14px 24px;max-width:1200px;margin:0 auto}
.ksm-brand{display:flex;align-items:center;gap:10px;font-weight:700;font-size:20px;margin-right:auto}
.ksm-logo{height:36px;width:auto;display:block}
.ksm-wide{display:flex;align-items:center;gap:20px}.ksm-links{display:flex;align-items:center;gap:4px}
.ksm-extras{display:flex;align-items:center;gap:12px}
.ksm-link{display:inline-flex;align-items:center;gap:4px;padding:8px 12px;border-radius:8px;cursor:pointer;opacity:.85}.ksm-link:hover{opacity:1}
.ksm-caret{font-size:10px;opacity:.7}.ksm-drop{position:relative;outline:none}
.ksm-sub{display:none;position:absolute;top:100%;left:0;min-width:200px;padding:8px;background:var(--ksm-bg);color:var(--ksm-fg);border-radius:10px;box-shadow:0 12px 32px rgba(0,0,0,.15);border:1px solid rgba(127,127,127,.18);z-index:40}
.ksm-drop:hover>.ksm-sub,.ksm-drop:focus-within>.ksm-sub{display:block}
.ksm-sublink{display:block;padding:8px 12px;border-radius:6px}.ksm-sublink:hover{background:rgba(127,127,127,.12)}
.ksm-cta{display:inline-block;padding:10px 18px;border-radius:999px;background:var(--ksm-accent);color:#fff!important;font-weight:600;white-space:nowrap}
.ksm-burger{display:none;position:relative}
.ksm-toggle{list-style:none;cursor:pointer;font-size:24px;line-height:1;padding:6px 10px;border-radius:8px}.ksm-toggle::-webkit-details-marker{display:none}
.ksm-panel{position:absolute;right:0;top:calc(100% + 10px);min-width:240px;padding:12px;background:var(--ksm-bg);color:var(--ksm-fg);border-radius:12px;box-shadow:0 16px 40px rgba(0,0,0,.18);border:1px solid rgba(127,127,127,.18);display:flex;flex-direction:column;gap:2px}
.ksm-panel a{display:block;padding:10px 12px;border-radius:8px}.ksm-panel a:hover{background:rgba(127,127,127,.12)}
.ksm-panel .ksm-group{padding:10px 12px 4px;font-size:12px;font-weight:700;text-transform:uppercase;letter-spacing:.06em;opacity:.6}
.ksm-panel .ksm-indent{padding-left:24px}.ksm-panel .ksm-cta{text-align:center;margin-top:8px}
.ksm[data-burger=always] .ksm-wide{display:none}.ksm[data-burger=always] .ksm-burger{display:block}
.ksm[data-sticky]{position:sticky;top:0}
.ksm[data-variant=centered] .ksm-bar{flex-direction:column;gap:10px}.ksm[data-variant=centered] .ksm-brand{margin:0 auto}
.ksm[data-variant=centered] .ksm-burger{position:absolute;right:24px;top:14px}
.ksm[data-variant=pill]{background:transparent;padding:12px 16px}
.ksm[data-variant=pill] .ksm-bar{background:var(--ksm-bg);border-radius:999px;box-shadow:0 8px 30px rgba(0,0,0,.12);border:1px solid rgba(127,127,127,.15);padding:10px 14px 10px 24px}
.ksm[data-variant=pill] .ksm-link:hover{background:rgba(127,127,127,.12)}
.ksm[data-variant=underline]{border-bottom:1px solid rgba(127,127,127,.2)}
.ksm[data-variant=underline] .ksm-link{border-radius:0;padding:8px 2px;margin:0 10px;border-bottom:2px solid transparent;opacity:1}
.ksm[data-variant=underline] .ksm-link:hover{border-bottom-color:var(--ksm-accent)}
.ksm[data-variant=underline] .ksm-cta{border-radius:0;background:transparent;color:var(--ksm-accent)!important;border:2px solid var(--ksm-accent)}
.ksm[data-variant=bold]{background:var(--ksm-accent);color:#fff}.ksm[data-variant=bold] .ksm-cta{background:#fff;color:var(--ksm-accent)!important}
.ksm[data-variant=bold] .ksm-sub,.ksm[data-variant=bold] .ksm-panel{background:var(--ksm-accent);color:#fff}
.ksm[data-place=side]{height:100%}
.ksm[data-place=side] .ksm-bar{flex-direction:column;align-items:stretch;gap:24px;padding:28px 20px;max-width:none;height:100%}
.ksm[data-place=side] .ksm-brand{margin:0}.ksm[data-place=side] .ksm-wide,.ksm[data-place=side] .ksm-extras{flex-direction:column;align-items:stretch;gap:16px}
.ksm[data-place=side] .ksm-links{flex-direction:column;align-items:stretch}
.ksm[data-place=side] .ksm-sub{position:static;display:block;box-shadow:none;border:0;background:transparent;padding:0 0 0 12px;min-width:0}
.ksm[data-place=side] .ksm-caret{display:none}.ksm[data-place=side] .ksm-cta{text-align:center}
.ksm[data-place=side][data-variant=pill]{padding:16px}.ksm[data-place=side][data-variant=pill] .ksm-bar{border-radius:24px;padding:24px 16px}
.ksm[data-place=side][data-variant=underline]{border-bottom:0;border-right:1px solid rgba(127,127,127,.2)}
.ksm[data-place=side][data-variant=centered] .ksm-bar{align-items:center;text-align:center}.ksm[data-place=side] .ksm-burger{position:static}
@container ks (max-width:${PHONE_MAX}px){
.ksm[data-burger=phones] .ksm-wide{display:none}.ksm[data-burger=phones] .ksm-burger{display:block}
.ksm[data-burger=never] .ksm-bar,.ksm[data-burger=never] .ksm-links{flex-wrap:wrap}
.ksm-bar{padding:12px 16px}.ksm[data-place=side]{height:auto}
.ksm[data-place=side] .ksm-bar{flex-direction:row;align-items:center;padding:12px 16px;height:auto}
.ksm[data-place=side] .ksm-brand{margin-right:auto}.ksm[data-place=side] .ksm-burger{position:relative}
.ksm[data-variant=centered] .ksm-bar{flex-direction:row}.ksm[data-variant=centered] .ksm-brand{margin:0 auto 0 0}
.ksm[data-variant=centered] .ksm-burger{position:relative;right:auto;top:auto}}`;

/** Pages whose menu is first and set to "side": the menu becomes a column beside the page (on computers). */
function sideMenuCss(doc: DesignDocument): string {
  const rules: string[] = [];
  for (const page of doc.pages) {
    const root = doc.nodes[page.rootId];
    const first = root?.children[0] ? doc.nodes[root.children[0]] : undefined;
    if (!root || first?.type !== "menu" || first.props.placement !== "side") continue;
    const r = `[data-ks="${root.id.replace(/[^a-zA-Z0-9_-]/g, "")}"]`;
    const m = `[data-ks="${first.id.replace(/[^a-zA-Z0-9_-]/g, "")}"]`;
    rules.push(`${r}{display:grid!important;grid-template-columns:240px minmax(0,1fr);align-items:start}${r}>*{grid-column:2}`);
    rules.push(`${m}{grid-column:1;grid-row:1 / span ${root.children.length};position:sticky;top:0;align-self:start;height:100vh}`);
  }
  return rules.length ? `@container ks (min-width:${PHONE_MAX + 1}px){${rules.join("")}}` : "";
}

/** The page wrapper's own style: it's the "container" the phone rules measure. */
export const PAGE_CONTAINER = { containerType: "inline-size", containerName: "ks" } as const;

interface RenderNodeProps extends RenderOptions {
  id: string;
  doc: DesignDocument;
  /** The parent section's alignment, so buttons know whether to size to their text. */
  parentAlign?: string;
}

export function RenderNode({ id, doc, getNodeProps, renderEmpty, renderPlugin, menuExtras, linkTo, parentAlign }: RenderNodeProps) {
  const node = doc.nodes[id];
  if (!node) return null;

  const extra = getNodeProps?.(node) ?? {};
  const style = toCss(node.style);
  const options = { getNodeProps, renderEmpty, renderPlugin, menuExtras, linkTo };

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
          href={linkTo ? linkTo(node.props.href) : node.props.href}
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

    case "menu":
      return <Menu node={node} doc={doc} extra={extra} extras={menuExtras} to={linkTo ?? ((h) => h)} />;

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
