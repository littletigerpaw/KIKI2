import { Fragment, type CSSProperties, type HTMLAttributes, type ReactNode } from "react";
import { edgeColor, edgePaths, type Edge } from "@kiki-studio/schema";
import { RTL_LANGUAGES, iconByName, pageHeadings, type ContentsItem, resolveColor, resolveStyle, designFontsHref, embedDocument, fillCard, findCollection, itemSlugs, itemValues, listItems, planEmbed, runningExperiments, safeFont, scheduledNodes, searchIndex, formSteps, dismissKey, contrast, parseColor, textStyleCss, textStyles, viewOfCopy, type ComponentNode } from "@kiki-studio/schema";
import { FILTER_CSS, filterClass, Compare, Contents, Share, Countdown, Faq, Gallery, Icon, IconSvg, Logos, Plans, Quote, Steps, ListBlock, Ticker, Slideshow, Stat, Table, WIDGET_CSS, WIDGETS_SCRIPT, hasWidgets } from "./widgets";

export { FILTER_VALUES, IconSvg, WIDGETS_SCRIPT, hasWidgets, timeLeft } from "./widgets";
export { CONTACT_CSS, ContactButtons, hasContactButtons } from "./contact";
import { CONTACT_CSS, ContactButtons, hasContactButtons } from "./contact";
import type { Animation, ButtonNode, DesignDocument, DesignNode, FormNode, MenuNode, PluginNode, SocialNetwork, SocialNode, Style } from "@kiki-studio/schema";
type HeadingNode = Extract<DesignNode, { type: "heading" }>;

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
  /** In the editor: pop-ups show in the page (so they can be edited) and there's no loading screen. */
  editing?: boolean;
  /** Music and sound effects (default on). Hosts turn it off for extra pieces, like a header drawn on its own. */
  audio?: boolean;
  /** Where contact forms send their messages (the host's inbox, which gets JSON). Without it, forms say so. */
  formEndpoint?: string;
  /** In the editor and its preview: which version of each A/B test to show ("b" shows B in place of the block). */
  abView?: Record<string, "a" | "b">;
  /** Where A/B test views and goals are counted (the host; it gets JSON as text/plain). Without it nothing is counted. */
  abEndpoint?: string;
  /**
   * Draw the page's script tags (default true). Off when drawing in the browser (an editor's preview, thumbnails):
   * React can't run scripts it draws there and reports each one, so the host runs them itself (their data stays
   * on hidden elements: data-ks-when, data-ks-consent, data-ks-search-index…).
   */
  scripts?: boolean;
  /**
   * Smaller copies of a photo for phones and narrow columns (e.g. the host's image optimizer): a srcset value,
   * or nothing to use the photo as it is. The layout's own width estimate goes in `sizes`.
   */
  imageSrcSet?: (src: string) => string | undefined;
  /** How wide each photo shows, as a share of the screen (filled in by DesignRenderer from the layout). */
  imageShare?: Map<string, number>;
  /** The page's headings for its Contents block, with their anchors (filled in by DesignRenderer when it has one). */
  contents?: { items: ContentsItem[]; ids: Map<string, string> };
  /** Where the visitor's cookie choice is kept (localStorage key; "granted" loads outside content). Default "ks-consent". */
  consentKey?: string;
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

/** A web address that's safe inside CSS url("…") (http(s), or a path). */
export function safeUrl(url: string | undefined): string | null {
  if (!url) return null;
  const u = url.trim();
  if (!/^(https?:\/\/|\/)/i.test(u)) return null;
  return u.replace(/["\\\n\r()]/g, (c) => encodeURIComponent(c));
}
const safeColor = (c: string | undefined) => !!c && /^(#[0-9a-fA-F]{3,8}|[a-zA-Z]+|rgba?\([0-9.,\s%]+\))$/.test(c.trim());

/** A background pattern as repeating CSS gradients in the text color (currentColor), each with its tile size. */
export function patternLayers(p: NonNullable<Style["pattern"]>): [string, string, string, string][] {
  const c = `color-mix(in srgb,currentColor ${{ light: 9, medium: 16, strong: 26 }[p.strength] ?? 9}%,transparent)`;
  const k = { small: 0.7, medium: 1, large: 1.6 }[p.size ?? "medium"] ?? 1;
  const t = (n: number) => `${Math.round(n * k)}px`;
  switch (p.kind) {
    case "dots": return [[`radial-gradient(${c} 1.3px,transparent 1.8px)`, `${t(18)} ${t(18)}`, "0 0", "repeat"]];
    case "polka": return [[`radial-gradient(${c} 22%,transparent 24%)`, `${t(36)} ${t(36)}`, "0 0", "repeat"], [`radial-gradient(${c} 22%,transparent 24%)`, `${t(36)} ${t(36)}`, `${t(18)} ${t(18)}`, "repeat"]];
    case "grid": return [[`linear-gradient(${c} 1px,transparent 1px)`, `${t(28)} ${t(28)}`, "0 0", "repeat"], [`linear-gradient(90deg,${c} 1px,transparent 1px)`, `${t(28)} ${t(28)}`, "0 0", "repeat"]];
    case "lines": return [[`repeating-linear-gradient(0deg,${c} 0 1px,transparent 1px ${t(16)})`, "auto", "0 0", "repeat"]];
    case "diagonal": return [[`repeating-linear-gradient(45deg,${c} 0 1px,transparent 1px ${t(12)})`, "auto", "0 0", "repeat"]];
    case "checks": return [[`conic-gradient(${c} 25%,transparent 0 50%,${c} 0 75%,transparent 0)`, `${t(28)} ${t(28)}`, "0 0", "repeat"]];
    default: return [];
  }
}

/** Converts a design Style into real CSS. */
export function toCss(style: Style): CSSProperties {
  const { padding, paddingX, paddingY, borderWidth, borderColor, borderStyle, borderSides, textShadow, shadow: _sw, opacity: _op, glass, maxWidth, minWidth, flex, mobile: _m, hideOnMobile: _hm, hideOnDesktop: _hd, show: _sh, animate: _a, hover: _ho, scroll: _sc, textStyle: _ts, letterSpacing,
    backgroundImage, backgroundFocus, overlay, gradient, pattern, backgroundVideo: _bv, videoOnPhones: _vp, edges: _e, ...rest } = style;
  const css: CSSProperties = { ...rest };
  if (letterSpacing !== undefined) css.letterSpacing = `${letterSpacing}em`;
  // Photo (with its darkening overlay) and/or gradient backgrounds, layered over the background color
  // Each layer with its size and position (a pattern repeats on top; a photo covers; gradients fill)
  const layers: [image: string, size: string, position: string, repeat: string][] = [];
  const pat = pattern ? patternLayers(pattern) : [];
  layers.push(...pat);
  const photo = safeUrl(backgroundImage);
  const focus = backgroundFocus ? `${backgroundFocus.x}% ${backgroundFocus.y}%` : "center";
  if (photo && overlay) layers.push([`linear-gradient(rgba(0,0,0,${Math.min(90, overlay) / 100}),rgba(0,0,0,${Math.min(90, overlay) / 100}))`, "auto", "0 0", "repeat"]);
  if (photo) layers.push([`url("${photo}")`, "cover", focus, "no-repeat"]);
  if (gradient && safeColor(gradient.from) && safeColor(gradient.to)) layers.push([`linear-gradient(${Math.round(gradient.angle)}deg,${gradient.from},${gradient.to})`, "auto", "0 0", "repeat"]);
  if (layers.length) {
    css.backgroundImage = layers.map((l) => l[0]).join(",");
    if (photo || pat.length) {
      css.backgroundSize = layers.map((l) => l[1]).join(",");
      css.backgroundPosition = layers.map((l) => l[2]).join(",");
      css.backgroundRepeat = layers.map((l) => l[3]).join(",");
    }
  }

  if (paddingX !== undefined || paddingY !== undefined) {
    css.padding = `${paddingY ?? padding ?? 0}px ${paddingX ?? padding ?? 0}px`;
  } else if (padding !== undefined) {
    css.padding = padding;
  }
  if (borderWidth) {
    // All sides, or only some (a line under a heading, a stripe down the side of a quote)
    const line = `${borderWidth}px ${borderStyle ?? "solid"} ${borderColor ?? "#e5e7eb"}`;
    const sides = { all: ["", ], top: ["Top"], bottom: ["Bottom"], left: ["Left"], right: ["Right"], topbottom: ["Top", "Bottom"], leftright: ["Left", "Right"] }[borderSides ?? "all"] ?? [""];
    if (sides[0] === "") css.border = line;
    else for (const s of sides) (css as Record<string, string>)[`border${s}`] = line;
  }
  // Words readable over photos: a soft shadow, a strong one, or a glow in the text's own color
  if (textShadow) css.textShadow = { soft: "0 1px 3px rgba(0,0,0,.35)", strong: "0 2px 6px rgba(0,0,0,.6),0 1px 2px rgba(0,0,0,.5)", glow: "0 0 18px color-mix(in srgb,currentColor 55%,transparent)" }[textShadow];
  // Frosted glass: the background color half see-through, with what's behind it blurred
  if (glass) {
    const bg = typeof rest.backgroundColor === "string" && rest.backgroundColor ? rest.backgroundColor : "#ffffff";
    css.backgroundColor = `color-mix(in srgb, ${bg} 55%, transparent)`;
    css.backdropFilter = "blur(14px) saturate(1.4)";
    css.WebkitBackdropFilter = "blur(14px) saturate(1.4)";
  }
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
  doc = withCopies(doc);
  const styles = textStyles(doc);
  const styled: string[] = []; // blocks using a site text style (their own inline settings still win)
  const phone: string[] = [];
  const desktop: string[] = [];
  for (const node of Object.values(doc.nodes)) {
    const sel = `[data-ks="${node.id.replace(/[^a-zA-Z0-9_-]/g, "")}"]`;
    const s = node.style;
    const m = s.mobile ?? {};
    const rules: string[] = [];
    const ts = s.textStyle ? styles[s.textStyle] : undefined;
    if (ts) {
      styled.push(`${sel}{${textStyleCss(ts)}}`);
      if (ts.mobileSize && m.fontSize === undefined && s.fontSize === undefined) rules.push(`font-size:${ts.mobileSize}px`);
    }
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
    if (node.type === "collection" && node.props.columns > 1) phone.push(`${sel}{grid-template-columns:minmax(0,1fr)!important}`);
    if (node.type === "container") {
      if (px(m.gap)) rules.push(`gap:${px(m.gap)}`);
      if (node.props.slider && node.children.length > 1 && !node.props.tabs) {
        // Sliders don't stack on phones: they show about one card, with the next peeking in
        phone.push(`${sel}{--kssl-n:${node.props.slider.perView > 1 ? 1.15 : 1}!important}`);
      } else if (node.props.direction === "row" && node.props.stackOnMobile) {
        rules.push("flex-direction:column;align-items:stretch");
        phone.push(`${sel}>*{flex:0 0 auto!important;min-width:0!important;max-width:100%!important}`);
      }
    }
    if (rules.length) phone.push(`${sel}{${rules.map((r) => r.split(";").map((x) => `${x}!important`).join(";")).join(";")}}`);
    if (s.hideOnDesktop) desktop.push(`${sel}{display:none!important}`);
  }
  const hasMenu = Object.values(doc.nodes).some((n) => n.type === "menu");
  const heading = safeFont(doc.theme.headingFont);
  return [
    BASE_CSS,
    heading ? `h1[data-ks],h2[data-ks],h3[data-ks]{font-family:${heading}}` : "",
    styled.join(""),
    animationCss(doc),
    effectsCss(doc),
    Object.values(doc.nodes).some((n) => (n.type === "image" || n.type === "gallery") && n.props.filter) ? FILTER_CSS : "",
    abCss(doc),
    hasMenu ? MENU_CSS + sideMenuCss(doc) : "",
    Object.values(doc.nodes).some((n) => n.type === "faq" || n.type === "slideshow" || n.type === "countdown" || n.type === "table" || n.type === "compare" || n.type === "stat" || n.type === "list" || n.type === "ticker" || n.type === "gallery" || n.type === "quote" || n.type === "logos" || n.type === "steps" || n.type === "plans" || n.type === "icon" || (n.type === "container" && !!n.props.slider) || (n.type === "video" && !!n.props.autoplay) || n.type === "toc" || n.type === "share") ? WIDGET_CSS : "",
    phone.length ? `@container ks (max-width:${PHONE_MAX}px){${phone.join("")}}` : "",
    desktop.length ? `@container ks (min-width:${PHONE_MAX + 1}px){${desktop.join("")}}` : "",
  ].join("");
}

const safeId = (id: string) => id.replace(/[^a-zA-Z0-9_-]/g, "");
/** Text on a color: white when it reads well (4.5:1, the site check's measure), else near-black, else black. */
const textOn = (hex: string) => {
  const h = hex.replace("#", "");
  const full = h.length === 3 ? h.split("").map((x) => x + x).join("") : h;
  const rgb = [0, 2, 4].map((i) => parseInt(full.slice(i, i + 2), 16) || 0) as [number, number, number];
  if (contrast(rgb, [255, 255, 255]) >= 4.5) return "#ffffff";
  return contrast(rgb, [17, 17, 17]) >= 4.5 ? "#111111" : "#000000";
};

/** Buttons: 6 looks, 3 shapes, 3 sizes, an icon, hover effects, full width, or opening a pop-up. Buttons made
 * before looks existed (no `variant`) keep their exact old style. */
function Button({ node, doc, extra, style, parentAlign, href }: { node: ButtonNode; doc: DesignDocument; extra: NodeAttributes; style: CSSProperties; parentAlign?: string; href: string }) {
  const p = node.props;
  const brand = doc.theme.primaryColor;
  const looks: Record<string, CSSProperties> = {
    solid: { backgroundColor: brand, color: textOn(brand) },
    outline: { backgroundColor: "transparent", color: brand, boxShadow: `inset 0 0 0 2px ${brand}` },
    soft: { backgroundColor: `color-mix(in srgb, ${brand} 14%, transparent)`, color: brand },
    ghost: { backgroundColor: "transparent", color: brand },
    gradient: { backgroundImage: `linear-gradient(135deg, ${brand}, color-mix(in srgb, ${brand} 50%, #ec4899))`, color: "#ffffff" },
    link: { backgroundColor: "transparent", color: brand, padding: 0, textDecoration: "underline", textUnderlineOffset: 4 },
  };
  const sizes = { small: { padding: "8px 14px", fontSize: 14 }, medium: { padding: "12px 22px", fontSize: 16 }, large: { padding: "16px 30px", fontSize: 18 } };
  const styled = p.variant !== undefined;
  const css: CSSProperties = {
    display: p.fullWidth ? "flex" : "inline-flex",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    alignSelf: p.fullWidth ? "stretch" : parentAlign ? undefined : "flex-start",
    width: p.fullWidth ? "100%" : undefined,
    textAlign: "center",
    textDecoration: "none",
    fontWeight: styled ? 600 : undefined,
    ...(styled
      ? { ...(p.variant !== "link" ? sizes[p.size ?? "medium"] : {}), borderRadius: p.shape === "pill" ? 999 : p.shape === "square" ? 0 : 8, ...looks[p.variant!] }
      : { backgroundColor: brand, color: "#ffffff" }),
    ...style,
  };
  // A built-in line icon (crisp, in the button's text color) or an emoji/symbol
  const mark = p.lineIcon && iconByName(p.lineIcon) ? <IconSvg name={p.lineIcon} size="1.15em" /> : p.icon ? <span aria-hidden>{p.icon}</span> : null;
  const inner = (
    <>
      {mark && !p.iconAfter && mark}
      {p.label}
      {mark && p.iconAfter && mark}
    </>
  );
  const common = { ...extra, "data-ks": node.id, "data-sound": p.sound, "data-hover": p.hover && p.hover !== "none" ? p.hover : undefined, className: ["ksb", extra.className].filter(Boolean).join(" "), style: css };
  if (p.opens) {
    return <button type="button" {...common} popoverTarget={`kp-${safeId(p.opens)}`} style={{ ...css, border: css.border ?? 0, cursor: "pointer", font: "inherit" }}>{inner}</button>;
  }
  return <a {...common} href={href}>{inner}</a>;
}

/** A contact form. Its answers go to the host's inbox (FORM_SCRIPT); a hidden field catches bots. */
function Form({ node, doc, extra, style, editing, endpoint }: { node: FormNode; doc: DesignDocument; extra: NodeAttributes; style: CSSProperties; editing: boolean; endpoint?: string }) {
  const p = node.props;
  const name = (f: FormNode["props"]["fields"][number]) => (["name", "email", "phone", "message"].includes(f.type) ? f.type : `f:${f.label}`);
  const steps = formSteps(p.fields);
  const many = steps.length > 1;
  const button = (label: string, cls: string, type: "submit" | "button" = "button") => (
    <button type={type} className={`ksb ${cls}`} style={{ background: doc.theme.primaryColor, color: textOn(doc.theme.primaryColor) }}>{label}</button>
  );
  const question = (f: FormNode["props"]["fields"][number]) => {
    const id = `ksf-${safeId(node.id)}-${safeId(f.id)}`;
    const req = f.required ? <span aria-hidden className="ksf-req"> *</span> : null;
    // A question asked only for some answers: the script shows it then (and leaves it out of what's sent otherwise)
    const cond = f.showIf ? { "data-show-if": `ksf-${safeId(node.id)}-${safeId(f.showIf.field)}`, "data-equals": f.showIf.equals } : {};
    if (f.type === "checkbox") {
      return <label key={f.id} className="ksf-check" {...cond}><input id={id} type="checkbox" name={name(f)} required={f.required} value="Yes" /> {f.label}{req}</label>;
    }
    // Pick several: tick boxes sent together as one answer ("Haircut, Color"); "required" means at least one
    if (f.type === "multi") {
      return (
        <fieldset key={f.id} id={id} className="ksf-field ksf-group" data-required={f.required ? "1" : undefined} {...cond}>
          <legend>{f.label}{req}</legend>
          <div className="ksf-opts">
            {(f.options ?? []).map((o) => <label key={o} className="ksf-check"><input type="checkbox" name={`m:${f.label}`} value={o} /> {o}</label>)}
          </div>
        </fieldset>
      );
    }
    // A star rating, 1 to 5: radio buttons (keyboard and screen readers work), drawn as stars
    if (f.type === "rating") {
      return (
        <fieldset key={f.id} id={id} className="ksf-field ksf-group" {...cond}>
          <legend>{f.label}{req}</legend>
          <div className="ksf-stars">
            {[5, 4, 3, 2, 1].map((n) => (
              <Fragment key={n}>
                <input type="radio" id={`${id}-${n}`} name={name(f)} value={`${n} of 5 stars`} required={f.required} />
                <label htmlFor={`${id}-${n}`} title={`${n} star${n === 1 ? "" : "s"}`}><span aria-hidden>★</span><span className="ksf-sr">{n} star{n === 1 ? "" : "s"}</span></label>
              </Fragment>
            ))}
          </div>
        </fieldset>
      );
    }
    return (
      <label key={f.id} className="ksf-field" htmlFor={id} {...cond}>
        <span>{f.label}{req}</span>
        {f.type === "message" ? (
          <textarea id={id} name={name(f)} required={f.required} rows={5} maxLength={5000} />
        ) : f.type === "choice" ? (
          <select id={id} name={name(f)} required={f.required} defaultValue="">
            <option value="" disabled>Choose…</option>
            {(f.options ?? []).map((o) => <option key={o}>{o}</option>)}
          </select>
        ) : (
          <input id={id} name={name(f)} required={f.required} maxLength={f.type === "phone" ? 40 : 300}
            {...(f.type === "number" ? { inputMode: "decimal" as const, step: "any" } : {})}
            type={f.type === "email" ? "email" : f.type === "phone" ? "tel" : f.type === "date" ? "date" : f.type === "time" ? "time" : f.type === "number" ? "number" : "text"}
            autoComplete={f.type === "name" ? "name" : f.type === "email" ? "email" : f.type === "phone" ? "tel" : "off"} />
        )}
      </label>
    );
  };
  return (
    <form {...(extra as object)} data-ks={node.id} className={["ksf", many ? "ksf-steps" : "", extra.className].filter(Boolean).join(" ")} style={{ width: "100%", ...style }}
      data-endpoint={editing ? undefined : endpoint} data-form={p.title} data-success={p.success} onSubmit={editing ? (e) => e.preventDefault() : undefined}>
      <fieldset disabled={editing} style={{ border: 0, padding: 0, margin: 0, display: "flex", flexDirection: "column", gap: 14 }}>
        {many ? steps.map((st, i) => (
          // Without JavaScript every step shows (one long form); the script shows one at a time
          <div key={i} className="ksf-step" data-step={i} role="group" aria-label={st.title || `Step ${i + 1}`}>
            <p className="ksf-progress"><span>Step {i + 1} of {steps.length}</span>{st.title ? <> · <strong>{st.title}</strong></> : null}
              <i aria-hidden><b style={{ width: `${((i + 1) / steps.length) * 100}%`, background: doc.theme.primaryColor }} /></i></p>
            {st.fields.map(question)}
            <div className="ksf-nav">
              {i > 0 && <button type="button" className="ksf-back">← Back</button>}
              {i < steps.length - 1 ? button("Next →", "ksf-next") : button(p.button, "ksf-send", "submit")}
            </div>
          </div>
        )) : (
          <>
            {steps[0]?.fields.map(question)}
            {button(p.button, "ksf-send", "submit")}
          </>
        )}
        <input name="website" tabIndex={-1} autoComplete="off" aria-hidden className="ksf-trap" />
        <p className="ksf-status" role="status" aria-live="polite" />
      </fieldset>
    </form>
  );
}

/** Sends contact forms to the host's inbox and shows the thank-you message in place. */
export const FORM_SCRIPT = `(function(){if(window.__ksForms)return;window.__ksForms=1;
function asked(f){f.querySelectorAll("[data-show-if]").forEach(function(q){var src=document.getElementById(q.getAttribute("data-show-if")),want=q.getAttribute("data-equals");
var srcShown=src&&!src.disabled;var multi=src&&src.tagName==="FIELDSET";var v=multi?"":src?(src.type==="checkbox"?(src.checked?"Yes":""):src.value):"";
var hit=multi?Array.prototype.some.call(src.querySelectorAll("input:checked"),function(x){return x.value===want}):v===want;var on=!src||(srcShown&&!src.hidden&&hit);
q.hidden=!on;q.querySelectorAll("input,select,textarea").forEach(function(el){el.disabled=!on})})}
function settle(f){for(var i=0;i<4;i++)asked(f)}
function step(f,n){var all=f.querySelectorAll(".ksf-step");if(!all.length)return;f.setAttribute("data-at",n);all.forEach(function(s,i){s.hidden=i!==n});
var first=all[n]&&all[n].querySelector("input:not([type=hidden]):not(:disabled),select:not(:disabled),textarea:not(:disabled)");if(first&&f.getAttribute("data-moved"))first.focus()}
function okGroups(s){var bad=null;s.querySelectorAll(".ksf-group[data-required]").forEach(function(g){var e=g.querySelector(".ksf-group-error");if(e)e.remove();
if(bad||g.hidden||g.disabled)return;var boxes=g.querySelectorAll("input:not(:disabled)");if(!boxes.length||g.querySelector("input:checked"))return;bad=g;
var m=document.createElement("p");m.className="ksf-group-error";m.setAttribute("role","alert");m.textContent="Please pick at least one.";g.appendChild(m);boxes[0].focus()});return!bad}
function okStep(f){var at=+(f.getAttribute("data-at")||0),s=f.querySelectorAll(".ksf-step")[at];if(!s)return true;
var els=s.querySelectorAll("input,select,textarea");for(var i=0;i<els.length;i++){var el=els[i];if(el.disabled||el.name==="website")continue;if(!el.checkValidity()){el.reportValidity();return false}}return okGroups(s)}
function init(){document.querySelectorAll("form.ksf").forEach(function(f){if(f.getAttribute("data-ksf"))return;f.setAttribute("data-ksf","1");settle(f);if(f.classList.contains("ksf-steps"))step(f,0)})}
document.addEventListener("change",function(e){var f=e.target.closest&&e.target.closest("form.ksf");if(f)settle(f)});
document.addEventListener("input",function(e){var f=e.target.closest&&e.target.closest("form.ksf");if(f)settle(f)});
document.addEventListener("click",function(e){var b=e.target.closest&&e.target.closest(".ksf-next,.ksf-back");if(!b)return;var f=b.closest("form.ksf");e.preventDefault();
var at=+(f.getAttribute("data-at")||0);if(b.classList.contains("ksf-next")){if(!okStep(f))return;at++}else at--;f.setAttribute("data-moved","1");step(f,Math.max(0,at))});
new MutationObserver(init).observe(document.documentElement,{childList:true,subtree:true});if(document.readyState==="loading")document.addEventListener("DOMContentLoaded",init);else init();
document.addEventListener("submit",function(e){var f=e.target;
if(!f||!f.classList||!f.classList.contains("ksf"))return;e.preventDefault();var st=f.querySelector(".ksf-status"),btn=f.querySelector(".ksf-send");
var url=f.getAttribute("data-endpoint");if(!url){st.textContent="This form isn't connected yet.";return}
var body={name:"",email:"",phone:null,message:"",fields:[],form:f.getAttribute("data-form")||"",page:location.pathname,website:""};
if(f.classList.contains("ksf-steps")&&!okStep(f)){e.preventDefault();return}if(!okGroups(f))return;var picks={};
Array.prototype.forEach.call(f.elements,function(el){if(!el.name||el.disabled)return;if(el.type==="radio"&&!el.checked)return;
if(el.name.indexOf("m:")===0){var k=el.name.slice(2);if(!(k in picks)){picks[k]=[k,[]];body.fields.push(picks[k])}if(el.checked)picks[k][1].push(el.value);return}
var v=el.type==="checkbox"?(el.checked?"Yes":"No"):String(el.value||"").trim();
if(el.name==="website")body.website=v;else if(el.name==="name"||el.name==="email"||el.name==="message")body[el.name]=v;else if(el.name==="phone")body.phone=v||null;
else if(el.name.indexOf("f:")===0)body.fields.push([el.name.slice(2),v])});
body.fields=body.fields.map(function(r){return Array.isArray(r[1])?[r[0],r[1].join(", ")]:r}).filter(function(r){return r[1]!==""});
btn.disabled=true;st.textContent="Sending…";
fetch(url,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(body)}).then(function(r){return r.json().catch(function(){return{}}).then(function(j){return{ok:r.ok,j:j}})})
.then(function(r){if(r.ok){f.innerHTML='<p class="ksf-done" role="status"></p>';f.querySelector(".ksf-done").textContent=f.getAttribute("data-success")||"Thanks!"}
else{btn.disabled=false;st.textContent=(r.j&&typeof r.j.detail==="string")?r.j.detail:"Couldn't send that. Please check the form and try again."}})
.catch(function(){btn.disabled=false;st.textContent="Couldn't send that. Check your connection and try again."})},true)})();`;

/** YouTube / Vimeo links become their privacy-friendly players; .mp4/.webm links play as files. */
export function videoEmbed(url: string, o: { start?: number; autoplay?: boolean } = {}): { kind: "embed" | "file"; src: string } | null {
  const u = url.trim();
  const start = o.start && o.start > 0 ? Math.round(o.start) : 0;
  const yt = u.match(/(?:youtube\.com\/(?:watch\?(?:.*&)?v=|embed\/|shorts\/|live\/)|youtu\.be\/)([A-Za-z0-9_-]{6,})/);
  // Playing by itself: muted (browsers only allow silent autoplay) and looping (YouTube loops a one-video playlist)
  if (yt) return { kind: "embed", src: `https://www.youtube-nocookie.com/embed/${yt[1]}?rel=0${start ? `&start=${start}` : ""}${o.autoplay ? `&autoplay=1&mute=1&loop=1&playlist=${yt[1]}&playsinline=1` : ""}` };
  const vimeo = u.match(/vimeo\.com\/(?:video\/)?(\d+)/);
  if (vimeo) return { kind: "embed", src: `https://player.vimeo.com/video/${vimeo[1]}?dnt=1${o.autoplay ? "&autoplay=1&muted=1&loop=1" : ""}${start ? `#t=${start}s` : ""}` };
  if (/^https?:\/\/.+\.(mp4|webm|mov)(\?.*)?$/i.test(u)) return { kind: "file", src: start ? `${u.split("#")[0]}#t=${start}` : u };
  return null;
}

const SOCIAL: Record<SocialNetwork, [label: string, short: string, color: string]> = {
  instagram: ["Instagram", "IG", "#E4405F"], facebook: ["Facebook", "f", "#1877F2"], tiktok: ["TikTok", "TT", "#111111"],
  x: ["X", "X", "#111111"], youtube: ["YouTube", "▶", "#FF0000"], linkedin: ["LinkedIn", "in", "#0A66C2"],
  whatsapp: ["WhatsApp", "WA", "#25D366"], pinterest: ["Pinterest", "P", "#E60023"], email: ["Email", "✉", "#475569"],
  phone: ["Call", "☎", "#16a34a"], website: ["Website", "↗", "#4f46e5"],
};

/** Links to social profiles, as round icons or labelled pills, in brand colors, one color, or outlines. */
function Social({ node, doc, extra, style }: { node: SocialNode; doc: DesignDocument; extra: NodeAttributes; style: CSSProperties }) {
  const { links, look, shape } = node.props;
  const href = (network: SocialNetwork, url: string) =>
    network === "email" && !url.startsWith("mailto:") ? `mailto:${url}` : network === "phone" && !url.startsWith("tel:") ? `tel:${url.replace(/[^+\d]/g, "")}` : url;
  return (
    <div {...extra} data-ks={node.id} className={["kss", extra.className].filter(Boolean).join(" ")} style={{ display: "flex", flexWrap: "wrap", gap: 10, ...style }}>
      {links.map((l, i) => {
        const [label, short, brand] = SOCIAL[l.network] ?? ["Link", "↗", doc.theme.primaryColor];
        const color = look === "brand" ? brand : doc.theme.primaryColor;
        const css: CSSProperties = look === "outline"
          ? { color, boxShadow: `inset 0 0 0 2px ${color}`, background: "transparent" }
          : { color: "#ffffff", background: color };
        return (
          <a key={i} href={href(l.network, l.url)} target={l.network === "email" || l.network === "phone" ? undefined : "_blank"} rel="noreferrer"
            aria-label={label} title={label} className="ksb kss-link" data-shape={shape}
            style={{ ...css, display: "inline-flex", alignItems: "center", justifyContent: "center", gap: 8, textDecoration: "none", fontWeight: 700,
              ...(shape === "circle" ? { width: 44, height: 44, borderRadius: 999, fontSize: 15 } : { height: 44, padding: "0 16px", borderRadius: 999, fontSize: 14 }) }}>
            <span aria-hidden>{short}</span>{shape === "pill" && <span>{label}</span>}
          </a>
        );
      })}
    </div>
  );
}

/** The site menu: 5 styles, top or side, drop-downs and a ☰ menu, all without scripts (CSS and <details>). */
function Menu({ node, doc, extra, extras, to }: { node: MenuNode; doc: DesignDocument; extra: NodeAttributes; extras?: ReactNode; to: (href: string) => string }) {
  const { brand, logo, items, cta, placement, variant, hamburger, sticky } = node.props;
  const { backgroundColor, color, ...rest } = toCss(resolveStyle(doc, node.style));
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

/** The page's music and sound effects: settings for the script, the ♪ button, and the script. */
function AudioPieces({ doc, pageId, scripts }: { doc: DesignDocument; pageId: string; scripts: boolean }) {
  const music = pageMusic(doc, pageId);
  const sounds = doc.theme.sounds && (doc.theme.sounds.click || doc.theme.sounds.hover || doc.theme.sounds.popup) ? doc.theme.sounds : null;
  if (!music && !sounds) return null;
  const m = doc.theme.music;
  const cfg = { music: music ? { src: music, volume: m?.volume ?? 40, loop: m?.loop ?? true, start: m?.start ?? "tap" } : null, sounds };
  return (
    <>
      <div hidden data-ks-audio={JSON.stringify(cfg)} />
      <button type="button" className="ksa-btn" data-music={music ? "" : undefined} data-on="0" aria-pressed="false" aria-label="Turn sound on">
        <span className="ksa-icon" aria-hidden>{music ? "♪" : "🔊"}</span><i aria-hidden /><i aria-hidden /><i aria-hidden />
      </button>
      {scripts && <script dangerouslySetInnerHTML={{ __html: AUDIO_SCRIPT }} />}
    </>
  );
}

/** The Home page's sections set to show on every page (e.g. a shared footer): for any page but Home itself. */
export function shared(doc: DesignDocument, pageId: string, where: "top" | "bottom"): string[] {
  const home = doc.pages[0];
  if (!home || home.id === pageId || !doc.pages.some((p) => p.id === pageId)) return []; // not on a component's original
  return (doc.nodes[home.rootId]?.children ?? []).filter((id) => {
    const n = doc.nodes[id];
    return n?.type === "container" && n.props.everyPage === where;
  });
}

function SharedSection({ id, doc, options }: { id: string; doc: DesignDocument; options: RenderOptions }) {
  if (!options.editing) return <RenderNode id={id} doc={doc} {...options} />;
  // In the editor: a reminder that it's edited on Home (and changes show on every page)
  return (
    <div style={{ position: "relative" }}>
      <div className="ksx-tag">Shown on every page · edit it on Home</div>
      <div style={{ pointerEvents: "none", opacity: 0.85 }}><RenderNode id={id} doc={doc} {...options} getNodeProps={undefined} /></div>
    </div>
  );
}

export const hasAutoPopups = (doc: DesignDocument) =>
  Object.values(doc.nodes).some((n) => n.type === "container" && n.props.popup && n.props.popup.opens !== "button");

/** Opens pop-ups set to open by themselves (after a delay, or when the visitor heads to leave). Once per visit if asked. */
export const POPUP_SCRIPT = `(function(){document.querySelectorAll(".ksp[data-opens]").forEach(function(p){var k="ks-popup-"+p.id;
try{if(p.dataset.once&&sessionStorage.getItem(k))return}catch(e){}
function show(){try{if(!p.matches(":popover-open"))p.showPopover();if(p.dataset.once)sessionStorage.setItem(k,"1")}catch(e){}}
if(p.dataset.opens==="delay")setTimeout(show,(+p.dataset.delay||0)*1000);
else document.addEventListener("mouseout",function h(e){if(!e.relatedTarget&&e.clientY<12){show();document.removeEventListener("mouseout",h)}})})})();`;

/** The sound effects, made in the browser with the Web Audio API (no sound files, nothing to license).
 * Defines window.__ksSynth(name, volume 0..1). Editors can run it to preview sounds. */
export const SYNTH_JS = `window.__ksSynth=window.__ksSynth||(function(){var ctx=null;
function ac(){if(!ctx){var C=window.AudioContext||window.webkitAudioContext;if(!C)return null;ctx=new C()}if(ctx.state==="suspended")ctx.resume();return ctx}
function tone(c,o){var t=c.currentTime+(o.delay||0),g=c.createGain(),s=c.createOscillator();s.type=o.type||"sine";s.frequency.setValueAtTime(o.f1,t);
if(o.f2)s.frequency.exponentialRampToValueAtTime(o.f2,t+o.dur);g.gain.setValueAtTime(0.0001,t);g.gain.exponentialRampToValueAtTime(Math.max(0.0002,o.vol),t+0.008);
g.gain.exponentialRampToValueAtTime(0.0001,t+o.dur);s.connect(g);g.connect(c.destination);s.start(t);s.stop(t+o.dur+0.02)}
function noise(c,o){var t=c.currentTime,len=Math.floor(c.sampleRate*o.dur),b=c.createBuffer(1,len,c.sampleRate),d=b.getChannelData(0);for(var i=0;i<len;i++)d[i]=Math.random()*2-1;
var n=c.createBufferSource();n.buffer=b;var f=c.createBiquadFilter();f.type="bandpass";f.Q.value=1.2;f.frequency.setValueAtTime(o.f1,t);f.frequency.exponentialRampToValueAtTime(o.f2,t+o.dur);
var g=c.createGain();g.gain.setValueAtTime(0.0001,t);g.gain.exponentialRampToValueAtTime(Math.max(0.0002,o.vol),t+o.dur*0.3);g.gain.exponentialRampToValueAtTime(0.0001,t+o.dur);
n.connect(f);f.connect(g);g.connect(c.destination);n.start(t);n.stop(t+o.dur)}
var S={pop:function(c,v){tone(c,{f1:520,f2:1100,dur:0.09,vol:0.35*v})},tick:function(c,v){tone(c,{type:"square",f1:2200,dur:0.018,vol:0.08*v})},
click:function(c,v){tone(c,{type:"triangle",f1:1300,f2:700,dur:0.045,vol:0.3*v})},
chime:function(c,v){tone(c,{f1:880,dur:0.6,vol:0.22*v});tone(c,{f1:1320,dur:0.5,vol:0.12*v,delay:0.04})},
bubble:function(c,v){tone(c,{f1:260,f2:880,dur:0.14,vol:0.3*v})},whoosh:function(c,v){noise(c,{f1:400,f2:2400,dur:0.32,vol:0.25*v})},
success:function(c,v){[523,659,784].forEach(function(f,i){tone(c,{type:"triangle",f1:f,dur:0.18,vol:0.22*v,delay:i*0.08})})},
soft:function(c,v){tone(c,{f1:440,f2:420,dur:0.07,vol:0.18*v})}};
return function(name,vol){var c=ac();if(!c||!S[name])return;S[name](c,vol==null?0.5:vol)}})();`;

/** Music and sound effects on a live page: music starts on the first tap (or only from the ♪ button, which
 * always pauses it and is remembered), carries on across pages, and click / hover / pop-up sounds play. */
export const AUDIO_SCRIPT = SYNTH_JS + `(function(){var el=document.querySelector("[data-ks-audio]");if(!el||window.__ksAudio)return;window.__ksAudio=1;
var cfg={};try{cfg=JSON.parse(el.getAttribute("data-ks-audio"))}catch(e){return}
var muted=false;try{muted=localStorage.getItem("ks-sound-off")==="1"}catch(e){}
var btn=document.querySelector(".ksa-btn"),sv=cfg.sounds?(cfg.sounds.volume==null?50:cfg.sounds.volume)/100:0;
function play(n,v){if(!muted&&n&&n!=="none")window.__ksSynth(n,v)}
if(cfg.sounds){document.addEventListener("click",function(e){var t=e.target&&e.target.closest&&e.target.closest("[data-sound],a,button,summary");
if(!t||t===btn)return;play(t.getAttribute("data-sound")||cfg.sounds.click,sv)},true);
if(cfg.sounds.hover&&window.matchMedia&&matchMedia("(hover:hover)").matches)document.addEventListener("mouseover",function(e){var t=e.target&&e.target.closest&&e.target.closest(".ksb");
if(t&&!t.__ksh){t.__ksh=1;play(cfg.sounds.hover,sv*0.6);t.addEventListener("mouseleave",function(){t.__ksh=0},{once:true})}});
if(cfg.sounds.popup)document.addEventListener("toggle",function(e){if(e.newState==="open"&&e.target&&e.target.classList&&e.target.classList.contains("ksp"))play(cfg.sounds.popup,sv)},true)}
var a=null;function ui(){if(!btn)return;var on=a?!a.paused:!muted;btn.dataset.on=on?"1":"0";btn.setAttribute("aria-pressed",String(on));btn.setAttribute("aria-label",on?"Turn sound off":"Turn sound on")}
if(cfg.music&&cfg.music.src){a=new Audio(cfg.music.src);a.loop=cfg.music.loop!==false;a.volume=Math.max(0,Math.min(1,(cfg.music.volume==null?40:cfg.music.volume)/100));a.preload="auto";
var key="ks-music:"+cfg.music.src;try{var at=+sessionStorage.getItem(key);if(at)a.currentTime=at}catch(e){}
addEventListener("pagehide",function(){try{sessionStorage.setItem(key,String(a.currentTime))}catch(e){}});
a.addEventListener("play",ui);a.addEventListener("pause",ui);
var go=function(){if(!muted&&a.paused)a.play().then(ui).catch(function(){})};
if(cfg.music.start!=="button"){go();var first=function(){go();removeEventListener("pointerdown",first,true);removeEventListener("keydown",first,true)};
addEventListener("pointerdown",first,true);addEventListener("keydown",first,true)}}
if(btn)btn.addEventListener("click",function(e){e.stopPropagation();if(a){if(a.paused){muted=false;a.play().then(ui).catch(function(){})}else{a.pause();muted=true}}else{muted=!muted}
try{localStorage.setItem("ks-sound-off",muted?"1":"0")}catch(x){}ui()});
ui()})();`;

/** The music for a page: its own song, none, or the site's (if it plays there). */
export function pageMusic(doc: DesignDocument, pageId: string): string | null {
  const page = doc.pages.find((p) => p.id === pageId);
  if (!page || page.music === "off") return null;
  if (page.music && typeof page.music === "object") return safeUrl(page.music.src);
  const m = doc.theme.music;
  if (!m || !m.src || (m.pages !== "all" && !m.pages.includes(pageId))) return null;
  return safeUrl(m.src);
}

/** Buttons, pop-ups, progress bars, loading screens and animations (one small style sheet). */
export const BASE_CSS = `@media (prefers-reduced-motion:no-preference){html{scroll-behavior:smooth}}[id]{scroll-margin-top:84px}
.ksb{transition:transform .15s ease,box-shadow .15s ease,filter .15s ease;-webkit-tap-highlight-color:transparent;touch-action:manipulation}
.ksb:active{transform:scale(.97)}
@media (hover:hover){.ksb[data-hover=lift]:hover{transform:translateY(-2px);box-shadow:0 10px 24px rgba(0,0,0,.18)}.ksb[data-hover=grow]:hover{transform:scale(1.05)}
.ksb[data-hover=glow]:hover{box-shadow:0 0 0 4px color-mix(in srgb,currentColor 22%,transparent),0 8px 24px color-mix(in srgb,currentColor 20%,transparent)}.ksb[data-hover=shine]:hover{filter:brightness(1.1) saturate(1.1)}}
.ksp{border:0;padding:0;margin:auto;width:min(92vw,var(--kpw,560px));max-height:90vh;overflow:auto;border-radius:16px;box-shadow:0 24px 80px rgba(0,0,0,.35);background:transparent;color:inherit;font-family:inherit}
.ksp::backdrop{background:rgba(15,23,42,.55)}.ksp[data-size=small]{--kpw:380px}.ksp[data-size=large]{--kpw:880px}
.ksp[data-size=full]{width:100vw;max-width:100vw;height:100vh;max-height:100vh;border-radius:0}
.ksp[data-pos=bottom]{margin:auto auto 0;border-radius:16px 16px 0 0}.ksp[data-pos=corner]{margin:auto 20px 20px auto;--kpw:360px}.ksp[data-pos=corner]::backdrop{background:transparent}
.ksp:popover-open{animation:ks-pop .3s cubic-bezier(.2,.7,.2,1)}@keyframes ks-pop{from{opacity:0;transform:translateY(16px) scale(.97)}}
.ksp-close{position:sticky;float:right;top:10px;margin:10px 10px -54px 0;z-index:2;width:44px;height:44px;border-radius:999px;border:0;background:rgba(255,255,255,.92);color:#111;font-size:18px;cursor:pointer;box-shadow:0 2px 8px rgba(0,0,0,.15)}
.ksx-missing{padding:16px;border:1px dashed #f59e0b;border-radius:8px;color:#b45309;background:#fffbeb;font:600 13px/1.4 system-ui,sans-serif}
.ksx-tag{position:absolute;top:6px;right:8px;z-index:2;font:600 11px/1.4 system-ui,sans-serif;color:#3730a3;background:#e0e7ff;border-radius:6px;padding:3px 8px}
.ksp-tag{align-self:stretch;font:600 12px/1.4 system-ui,sans-serif;color:#b45309;background:#fef3c7;border:1px dashed #f59e0b;border-radius:6px;padding:6px 10px}
.ksg{display:flex;flex-direction:column;gap:8px}.ksg-top{display:flex;justify-content:space-between;font-weight:600}
.ksg-track{height:10px;border-radius:999px;background:rgba(127,127,127,.2);overflow:hidden}.ksg-fill{height:100%;border-radius:999px;transform-origin:left;animation:ks-fill 1.2s cubic-bezier(.2,.7,.2,1) both}
@keyframes ks-fill{from{transform:scaleX(0)}}
@supports (animation-timeline:view()){.ksg-fill{animation:ks-fill linear both;animation-timeline:view();animation-range:entry 10% cover 40%}}
.ksl-bar{position:fixed;top:0;left:0;height:3px;z-index:9999;width:100%;transform-origin:left;animation:ks-load 1.1s cubic-bezier(.2,.7,.2,1) forwards,ks-gone .3s 1.1s forwards;pointer-events:none}
@keyframes ks-load{from{transform:scaleX(0)}to{transform:scaleX(1)}}@keyframes ks-gone{to{opacity:0;visibility:hidden}}
.ksl-splash{position:fixed;inset:0;z-index:9999;display:flex;flex-direction:column;gap:18px;align-items:center;justify-content:center;background:#fff;font-size:28px;font-weight:700;animation:ks-gone .45s .7s forwards;pointer-events:none}
.ksl-splash i{display:block;width:120px;height:3px;border-radius:9px;transform-origin:left;animation:ks-load .7s ease forwards}
@keyframes ks-fade{from{opacity:0}}@keyframes ks-slide-up{from{opacity:0;transform:translateY(48px)}}@keyframes ks-slide-down{from{opacity:0;transform:translateY(-48px)}}
@keyframes ks-slide-left{from{opacity:0;transform:translateX(48px)}}@keyframes ks-slide-right{from{opacity:0;transform:translateX(-48px)}}
@keyframes ks-zoom{from{opacity:0;transform:scale(.88)}}@keyframes ks-blur{from{opacity:0;filter:blur(12px)}}@keyframes ks-out{to{opacity:0}}
.ksf-field{display:flex;flex-direction:column;gap:6px;font-weight:600;font-size:14px}
.ksf input:not([type=checkbox]):not([type=radio]),.ksf textarea,.ksf select{width:100%;font:inherit;font-weight:400;font-size:16px;padding:12px 14px;border-radius:10px;border:1px solid rgba(127,127,127,.35);background:rgba(255,255,255,.95);color:#111;min-height:46px}
.ksf input:focus,.ksf textarea:focus,.ksf select:focus{outline:2px solid currentColor;outline-offset:1px}
.kst{display:flex;flex-direction:column;gap:20px}
.kst-r{position:absolute;opacity:0;width:1px;height:1px;pointer-events:none}
.kst-list{display:flex;flex-wrap:wrap;gap:4px 8px;border-bottom:1px solid rgba(127,127,127,.25)}
.kst-list label{cursor:pointer;padding:10px 14px;border-bottom:3px solid transparent;margin-bottom:-1px;font-weight:600;opacity:.85}
.kst-list label:hover{opacity:1}
.kst-pills .kst-list{border-bottom:0;gap:8px}.kst-pills .kst-list label{border:0;border-radius:999px;background:rgba(127,127,127,.12);padding:9px 18px;margin:0}
.kst-p{display:none}
.kst-r:nth-of-type(1):checked~.kst-panels>.kst-p:nth-child(1){display:block}.kst-r:nth-of-type(1):checked~.kst-list>label:nth-child(1){border-color:var(--kst-accent);font-weight:700;opacity:1}.kst-pills .kst-r:nth-of-type(1):checked~.kst-list>label:nth-child(1){background:var(--kst-accent);color:var(--kst-on)}.kst-r:nth-of-type(1):focus-visible~.kst-list>label:nth-child(1){outline:3px solid var(--kst-accent);outline-offset:2px}.kst-r:nth-of-type(2):checked~.kst-panels>.kst-p:nth-child(2){display:block}.kst-r:nth-of-type(2):checked~.kst-list>label:nth-child(2){border-color:var(--kst-accent);font-weight:700;opacity:1}.kst-pills .kst-r:nth-of-type(2):checked~.kst-list>label:nth-child(2){background:var(--kst-accent);color:var(--kst-on)}.kst-r:nth-of-type(2):focus-visible~.kst-list>label:nth-child(2){outline:3px solid var(--kst-accent);outline-offset:2px}.kst-r:nth-of-type(3):checked~.kst-panels>.kst-p:nth-child(3){display:block}.kst-r:nth-of-type(3):checked~.kst-list>label:nth-child(3){border-color:var(--kst-accent);font-weight:700;opacity:1}.kst-pills .kst-r:nth-of-type(3):checked~.kst-list>label:nth-child(3){background:var(--kst-accent);color:var(--kst-on)}.kst-r:nth-of-type(3):focus-visible~.kst-list>label:nth-child(3){outline:3px solid var(--kst-accent);outline-offset:2px}.kst-r:nth-of-type(4):checked~.kst-panels>.kst-p:nth-child(4){display:block}.kst-r:nth-of-type(4):checked~.kst-list>label:nth-child(4){border-color:var(--kst-accent);font-weight:700;opacity:1}.kst-pills .kst-r:nth-of-type(4):checked~.kst-list>label:nth-child(4){background:var(--kst-accent);color:var(--kst-on)}.kst-r:nth-of-type(4):focus-visible~.kst-list>label:nth-child(4){outline:3px solid var(--kst-accent);outline-offset:2px}.kst-r:nth-of-type(5):checked~.kst-panels>.kst-p:nth-child(5){display:block}.kst-r:nth-of-type(5):checked~.kst-list>label:nth-child(5){border-color:var(--kst-accent);font-weight:700;opacity:1}.kst-pills .kst-r:nth-of-type(5):checked~.kst-list>label:nth-child(5){background:var(--kst-accent);color:var(--kst-on)}.kst-r:nth-of-type(5):focus-visible~.kst-list>label:nth-child(5){outline:3px solid var(--kst-accent);outline-offset:2px}.kst-r:nth-of-type(6):checked~.kst-panels>.kst-p:nth-child(6){display:block}.kst-r:nth-of-type(6):checked~.kst-list>label:nth-child(6){border-color:var(--kst-accent);font-weight:700;opacity:1}.kst-pills .kst-r:nth-of-type(6):checked~.kst-list>label:nth-child(6){background:var(--kst-accent);color:var(--kst-on)}.kst-r:nth-of-type(6):focus-visible~.kst-list>label:nth-child(6){outline:3px solid var(--kst-accent);outline-offset:2px}.kst-r:nth-of-type(7):checked~.kst-panels>.kst-p:nth-child(7){display:block}.kst-r:nth-of-type(7):checked~.kst-list>label:nth-child(7){border-color:var(--kst-accent);font-weight:700;opacity:1}.kst-pills .kst-r:nth-of-type(7):checked~.kst-list>label:nth-child(7){background:var(--kst-accent);color:var(--kst-on)}.kst-r:nth-of-type(7):focus-visible~.kst-list>label:nth-child(7){outline:3px solid var(--kst-accent);outline-offset:2px}.kst-r:nth-of-type(8):checked~.kst-panels>.kst-p:nth-child(8){display:block}.kst-r:nth-of-type(8):checked~.kst-list>label:nth-child(8){border-color:var(--kst-accent);font-weight:700;opacity:1}.kst-pills .kst-r:nth-of-type(8):checked~.kst-list>label:nth-child(8){background:var(--kst-accent);color:var(--kst-on)}.kst-r:nth-of-type(8):focus-visible~.kst-list>label:nth-child(8){outline:3px solid var(--kst-accent);outline-offset:2px}.kst-r:nth-of-type(9):checked~.kst-panels>.kst-p:nth-child(9){display:block}.kst-r:nth-of-type(9):checked~.kst-list>label:nth-child(9){border-color:var(--kst-accent);font-weight:700;opacity:1}.kst-pills .kst-r:nth-of-type(9):checked~.kst-list>label:nth-child(9){background:var(--kst-accent);color:var(--kst-on)}.kst-r:nth-of-type(9):focus-visible~.kst-list>label:nth-child(9){outline:3px solid var(--kst-accent);outline-offset:2px}.kst-r:nth-of-type(10):checked~.kst-panels>.kst-p:nth-child(10){display:block}.kst-r:nth-of-type(10):checked~.kst-list>label:nth-child(10){border-color:var(--kst-accent);font-weight:700;opacity:1}.kst-pills .kst-r:nth-of-type(10):checked~.kst-list>label:nth-child(10){background:var(--kst-accent);color:var(--kst-on)}.kst-r:nth-of-type(10):focus-visible~.kst-list>label:nth-child(10){outline:3px solid var(--kst-accent);outline-offset:2px}.kst-r:nth-of-type(11):checked~.kst-panels>.kst-p:nth-child(11){display:block}.kst-r:nth-of-type(11):checked~.kst-list>label:nth-child(11){border-color:var(--kst-accent);font-weight:700;opacity:1}.kst-pills .kst-r:nth-of-type(11):checked~.kst-list>label:nth-child(11){background:var(--kst-accent);color:var(--kst-on)}.kst-r:nth-of-type(11):focus-visible~.kst-list>label:nth-child(11){outline:3px solid var(--kst-accent);outline-offset:2px}.kst-r:nth-of-type(12):checked~.kst-panels>.kst-p:nth-child(12){display:block}.kst-r:nth-of-type(12):checked~.kst-list>label:nth-child(12){border-color:var(--kst-accent);font-weight:700;opacity:1}.kst-pills .kst-r:nth-of-type(12):checked~.kst-list>label:nth-child(12){background:var(--kst-accent);color:var(--kst-on)}.kst-r:nth-of-type(12):focus-visible~.kst-list>label:nth-child(12){outline:3px solid var(--kst-accent);outline-offset:2px}
.ksbg-v{position:absolute;inset:0;z-index:-1;overflow:hidden;border-radius:inherit;pointer-events:none}.ksbg-v video{display:block;width:100%;height:100%;object-fit:cover}.ksbg-v i{position:absolute;inset:0}
.ksbg-e{position:absolute;left:0;width:100%;z-index:-1;display:block;pointer-events:none}
@media (prefers-reduced-motion:reduce){.ksbg-v{display:none}}@container ks (max-width:${PHONE_MAX}px){.ksbg-v:not([data-phones]){display:none}}
.ksd-close{position:absolute;top:50%;right:10px;transform:translateY(-50%);width:32px;height:32px;border:0;border-radius:99px;background:transparent;color:inherit;font:inherit;font-size:16px;line-height:1;cursor:pointer;opacity:.75}
.ksd-close:hover,.ksd-close:focus-visible{opacity:1;background:rgba(127,127,127,.2)}
.ksf [hidden]{display:none!important}
.ksf-step{display:flex;flex-direction:column;gap:14px}.ksf-step+.ksf-step{margin-top:18px}
.ksf-progress{margin:0;font-size:13px;opacity:.85;display:flex;flex-wrap:wrap;align-items:center;gap:4px}
.ksf-progress i{flex-basis:100%;height:6px;border-radius:99px;background:rgba(127,127,127,.2);overflow:hidden;margin-top:6px}.ksf-progress b{display:block;height:100%;border-radius:99px}
.ksf-nav{display:flex;gap:10px;align-items:center;flex-wrap:wrap}
.ksf-next{padding:14px 26px;border:0;border-radius:10px;font:inherit;font-weight:600;cursor:pointer;min-height:48px}
.ksf-back{padding:12px 18px;border:1px solid rgba(127,127,127,.4);border-radius:10px;background:transparent;color:inherit;font:inherit;cursor:pointer;min-height:48px}
.ksmp{display:grid;grid-template-columns:minmax(220px,320px) 1fr;gap:16px;align-items:stretch}.ksmp.ksmp{height:auto!important}.ksmp-r{position:absolute;opacity:0;width:1px;height:1px;margin:0;pointer-events:none}
.ksmp-list{list-style:none;margin:0;padding:0;display:flex;flex-direction:column;gap:8px;max-height:var(--ksmp-h);overflow:auto}
.ksmp-item{margin:0;border-radius:12px;border:1px solid color-mix(in srgb,currentColor 15%,transparent);padding:12px 14px;display:flex;flex-direction:column;gap:6px}
.ksmp-place{display:flex;flex-direction:column;gap:2px;cursor:pointer}.ksmp-place span{opacity:.75;font-size:.92em}
.ksmp-dir{font-size:13px;font-weight:700;color:var(--ks-brand);text-decoration:none;align-self:flex-start}.ksmp-dir[href]:hover{text-decoration:underline}
.ksmp-maps{position:relative;min-height:var(--ksmp-h);border-radius:inherit;overflow:hidden}.ksmp-m{display:none;position:absolute;inset:0}
@container ks (max-width:640px){.ksmp{grid-template-columns:1fr}.ksmp-list{max-height:none}.ksmp-maps{min-height:min(var(--ksmp-h),320px)}}
${Array.from({ length: 12 }, (_, i) => `.ksmp-r:nth-of-type(${i + 1}):checked~.ksmp-maps>.ksmp-m:nth-child(${i + 1}){display:block}.ksmp-r:nth-of-type(${i + 1}):checked~.ksmp-list>.ksmp-item:nth-child(${i + 1}){border-color:var(--ks-brand);box-shadow:inset 0 0 0 1px var(--ks-brand)}.ksmp-r:nth-of-type(${i + 1}):focus-visible~.ksmp-list>.ksmp-item:nth-child(${i + 1}){outline:2px solid var(--ks-brand);outline-offset:2px}`).join("")}
.kshv-2{position:absolute;inset:0;width:100%;height:100%;object-fit:cover;opacity:0;transition:opacity .4s ease;pointer-events:none}
@media (hover:hover){.kshv:hover .kshv-2,.kshv:focus-visible .kshv-2{opacity:1}}
.ksrm-t{position:absolute;opacity:0;width:1px;height:1px;margin:0;pointer-events:none}.ksrm-x{display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:var(--ksrm-n);line-clamp:var(--ksrm-n);overflow:hidden}
.ksrm-t:checked~.ksrm-x{display:block;-webkit-line-clamp:unset;line-clamp:none;overflow:visible}
.ksrm-b{display:inline-block;margin-top:8px;font-weight:700;cursor:pointer;text-decoration:underline;text-underline-offset:3px;color:inherit}.ksrm-b:hover{opacity:.8}
.ksrm-less,.ksrm-t:checked~.ksrm-b .ksrm-more{display:none}.ksrm-t:checked~.ksrm-b .ksrm-less{display:inline}.ksrm-t:focus-visible~.ksrm-b{outline:2px solid currentColor;outline-offset:3px;border-radius:2px}
.ksf-check{display:flex;gap:10px;align-items:center;font-size:15px}.ksf-check input{width:20px;height:20px}
.ksf-group{border:0;padding:0;margin:0;min-inline-size:0}.ksf-group legend{padding:0;margin-bottom:8px;font-weight:600;font-size:14px}.ksf-opts{display:grid;grid-template-columns:repeat(auto-fill,minmax(180px,1fr));gap:8px 16px}
.ksf-stars{position:relative;display:inline-flex;flex-direction:row-reverse;justify-content:flex-end;gap:2px}.ksf-stars input{position:absolute;left:0;top:0;opacity:0;width:1px;height:1px;margin:0;pointer-events:none}
.ksf-stars label{font-size:30px;line-height:1;color:rgba(127,127,127,.4);cursor:pointer;transition:color .12s}.ksf-stars input:checked~label,.ksf-stars label:hover,.ksf-stars label:hover~label{color:#f59e0b}
.ksf-stars input:focus-visible+label{outline:2px solid currentColor;outline-offset:2px;border-radius:4px}.ksf-sr{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0);white-space:nowrap}
.ksf-group-error{margin:6px 0 0;font-size:13px;color:#e11d48}
.ksf-req{color:#e11d48}.ksf-trap{position:absolute!important;left:-9999px!important;width:1px!important;height:1px!important;opacity:0!important}
.ksf-send{align-self:flex-start;padding:14px 26px;border:0;border-radius:10px;font:inherit;font-weight:600;cursor:pointer;min-height:48px}.ksf-send:disabled{opacity:.6}
.ksf-status{margin:0;font-size:14px;min-height:1em}.ksf-done{margin:0;font-size:18px;font-weight:600;padding:18px 0}
.ksa-btn{position:fixed;left:16px;bottom:16px;z-index:60;width:48px;height:48px;border-radius:999px;border:0;cursor:pointer;display:flex;align-items:center;justify-content:center;gap:2px;
background:rgba(255,255,255,.95);color:#111;box-shadow:0 6px 20px rgba(0,0,0,.2);font-size:20px;-webkit-tap-highlight-color:transparent}
.ksa-btn i{display:none;width:3px;height:14px;border-radius:2px;background:currentColor;transform-origin:bottom;animation:ks-eq 1s ease-in-out infinite}
.ksa-btn i:nth-child(2){animation-delay:-.4s}.ksa-btn i:nth-child(3){animation-delay:-.7s}
.ksa-btn[data-on="1"][data-music] i{display:block}.ksa-btn[data-on="1"][data-music] .ksa-icon{display:none}
.ksa-btn[data-on="0"] .ksa-icon{opacity:.45;text-decoration:line-through}
@keyframes ks-eq{0%,100%{transform:scaleY(.3)}50%{transform:scaleY(1)}}
@keyframes ks-parallax{from{background-position-y:0%}to{background-position-y:100%}}
.ks-js .ksh-typing .ksh-c{opacity:0}.ks-js .ksh-typing.is-in .ksh-c{animation:ks-type .01s steps(1) both}@keyframes ks-type{to{opacity:1}}
.ks-js .ksh-words .ksh-w{opacity:0}.ksh-w{display:inline-block}.ks-js .ksh-words.is-in .ksh-w{animation:ks-rise .7s cubic-bezier(.2,.7,.2,1) both}
@keyframes ks-rise{from{opacity:0;transform:translateY(.45em)}to{opacity:1;transform:none}}
.ksh-mark{background:linear-gradient(transparent 58%,color-mix(in srgb,var(--ks-brand) 38%,transparent) 58%) no-repeat 0 0/100% 100%;transition:background-size 1.1s .25s cubic-bezier(.2,.7,.2,1);-webkit-box-decoration-break:clone;box-decoration-break:clone}
.ks-js .ksh-highlight:not(.is-in) .ksh-mark{background-size:0% 100%}
.ksh-gradient{background:linear-gradient(90deg,var(--ks-brand),color-mix(in srgb,var(--ks-brand) 45%,#ec4899),color-mix(in srgb,var(--ks-brand) 55%,#f59e0b),var(--ks-brand));background-size:300% auto;-webkit-background-clip:text;background-clip:text;-webkit-text-fill-color:transparent;animation:ks-grad 8s linear infinite}
@keyframes ks-grad{to{background-position:300% center}}
@media (prefers-reduced-motion:reduce){[data-ks],.ksp,.ksl-bar,.ksl-splash,.ksg-fill,.ksh-c,.ksh-w{animation:none!important;transition:none!important}.ksl-bar,.ksl-splash{display:none}.ksh-c,.ksh-w{opacity:1!important}.ksh-mark{background-size:100% 100%!important}}`;

/**
 * Each animated block's own rule: plays as it scrolls into view where browsers support it, else on page load.
 * A container set to "one after another" (stagger) plays the animation on each block inside it instead.
 * Background photos set to parallax move slower than the page as it scrolls (where browsers support it).
 */
function animationCss(doc: DesignDocument): string {
  const load: string[] = [];
  const scroll: string[] = [];
  const entrance = (sel: string, a: Animation, delay: number, startAt: number, parallax: boolean) => {
    const name = `ks-${a.effect}`;
    load.push(`${sel}{animation:${name} ${Math.round(a.duration ?? 700)}ms cubic-bezier(.2,.7,.2,1) ${Math.round(delay)}ms both}`);
    const anims = [`${name} linear both`], ranges = [`entry ${startAt}% entry ${Math.min(100, startAt + 70)}%`];
    if (a.out) { anims.push("ks-out linear forwards"); ranges.push("exit 30% exit 100%"); }
    if (parallax) { anims.push("ks-parallax linear both"); ranges.push("cover 0% cover 100%"); }
    scroll.push(`${sel}{animation:${anims.join(",")};animation-timeline:${anims.map(() => "view()").join(",")};animation-range:${ranges.join(",")}}`);
  };
  for (const node of Object.values(doc.nodes)) {
    const a = node.style.animate;
    const sel = `[data-ks="${safeId(node.id)}"]`;
    const parallax = node.style.scroll === "parallax" && !!safeUrl(node.style.backgroundImage);
    if (a?.stagger && node.type === "container") {
      node.children.forEach((child, i) => {
        if (doc.nodes[child]?.style.animate) return; // a block's own animation wins
        const childParallax = doc.nodes[child]?.style.scroll === "parallax" && !!safeUrl(doc.nodes[child]?.style.backgroundImage);
        entrance(`[data-ks="${safeId(child)}"]`, a, (a.delay ?? 0) + i * a.stagger!, Math.min(40, i * 8), childParallax);
      });
      if (parallax) scroll.push(`${sel}{animation:ks-parallax linear both;animation-timeline:view();animation-range:cover 0% cover 100%}`);
    } else if (a) {
      entrance(sel, a, a.delay ?? 0, 0, parallax);
    } else if (parallax && !isStaggeredChild(doc, node.id)) {
      scroll.push(`${sel}{animation:ks-parallax linear both;animation-timeline:view();animation-range:cover 0% cover 100%}`);
    }
  }
  return (load.length ? load.join("") : "") + (scroll.length ? `@supports (animation-timeline:view()){${scroll.join("")}}` : "");
}

function isStaggeredChild(doc: DesignDocument, id: string): boolean {
  return Object.values(doc.nodes).some((n) => n.type === "container" && !!n.style.animate?.stagger && n.children.includes(id));
}

/** Drop shadows (in the style sheet, not inline, so hover effects can still change them). */
const SHADOW_CSS: Record<string, (brand: string) => string> = {
  soft: () => "0 1px 3px rgba(0,0,0,.1),0 1px 2px rgba(0,0,0,.06)",
  medium: () => "0 8px 20px -6px rgba(0,0,0,.16),0 2px 6px -2px rgba(0,0,0,.08)",
  large: () => "0 24px 48px -14px rgba(0,0,0,.28),0 8px 16px -8px rgba(0,0,0,.12)",
  color: (b) => `0 16px 40px -10px color-mix(in srgb,${b} 55%,transparent)`,
};

const HOVER_CSS: Record<string, (brand: string) => string> = {
  lift: () => "transform:translateY(-6px);box-shadow:0 18px 40px rgba(0,0,0,.16)",
  grow: () => "transform:scale(1.03)",
  shadow: () => "box-shadow:0 20px 48px rgba(0,0,0,.2)",
  glow: (b) => `box-shadow:0 0 0 3px color-mix(in srgb,${b} 40%,transparent),0 14px 40px color-mix(in srgb,${b} 30%,transparent)`,
  tilt: () => "box-shadow:0 22px 50px rgba(0,0,0,.18)",
  dim: () => "opacity:.82",
};

/** Hover effects for any block (computers, and only for people who haven't turned off motion) and sticky blocks. */
function effectsCss(doc: DesignDocument): string {
  const hover: string[] = [];
  const always: string[] = [];
  const brand = /^#[0-9a-f]{3,8}$/i.test(doc.theme.primaryColor) ? doc.theme.primaryColor : "#4f46e5";
  const parentOf = new Map<string, DesignNode>();
  for (const n of Object.values(doc.nodes)) for (const c of n.children) parentOf.set(c, n);
  for (const node of Object.values(doc.nodes)) {
    const sel = `[data-ks="${safeId(node.id)}"]`;
    const sh = node.style.shadow && SHADOW_CSS[node.style.shadow];
    const op = node.style.opacity;
    if (sh || (op !== undefined && op < 100)) always.push(`${sel}{${sh ? `box-shadow:${sh(brand)};` : ""}${op !== undefined && op < 100 ? `opacity:${Math.max(10, Math.round(op)) / 100}` : ""}}`);
    const h = node.style.hover;
    if (h && HOVER_CSS[h]) {
      hover.push(h === "tilt"
        ? `${sel}{transform:perspective(900px) rotateX(var(--ks-rx,0deg)) rotateY(var(--ks-ry,0deg));transition:transform .2s ease-out,box-shadow .3s ease;will-change:transform}`
        : `${sel}{transition:transform .3s cubic-bezier(.2,.7,.2,1),box-shadow .3s ease,opacity .3s ease}`);
      hover.push(`${sel}:hover{${HOVER_CSS[h](brand)}}`);
    }
    if (node.style.scroll === "sticky") {
      const parent = parentOf.get(node.id);
      const inRow = parent?.type === "container" && parent.props.direction === "row";
      always.push(`${sel}{position:sticky;top:0;z-index:5${inRow ? ";align-self:flex-start" : ""}}`);
    }
  }
  return always.join("") + (hover.length ? `@media (hover:hover) and (prefers-reduced-motion:no-preference){${hover.join("")}}` : "");
}

/** Scheduled blocks: hidden unless the schedule script says they show now (so without JavaScript they stay hidden). */
export function scheduleCss(doc: DesignDocument): string {
  return scheduledNodes(withCopies(doc)).map(({ id }) => {
    const x = safeId(id);
    return `html:not(.ksw-${x}) [data-ks="${x}"]{display:none!important}`;
  }).join("");
}

/**
 * Shows each scheduled block whose time it is (in its time zone), before the page draws, and checks again every
 * minute so a happy-hour notice comes and goes while the page is open. Same rules as isShowing in the schema.
 */
/** The schedules SCHEDULE_SCRIPT reads (from its data-ks-when attribute). */
export const scheduleJson = (doc: DesignDocument) => JSON.stringify(scheduledNodes(withCopies(doc)).map(({ id, show }) => ({ ...show, id: safeId(id) })));

export const SCHEDULE_SCRIPT = `(function(){var s=document.querySelector("[data-ks-when]"),c;if(!s)return;try{c=JSON.parse(s.getAttribute("data-ks-when"))}catch(e){return}
var D=["Sun","Mon","Tue","Wed","Thu","Fri","Sat"];
function clock(tz){var o={year:"numeric",month:"2-digit",day:"2-digit",hour:"2-digit",minute:"2-digit",weekday:"short",hourCycle:"h23"},p;
try{p=new Intl.DateTimeFormat("en-US",Object.assign({timeZone:tz||undefined},o)).formatToParts(new Date())}catch(e){p=new Intl.DateTimeFormat("en-US",o).formatToParts(new Date())}
var g={};p.forEach(function(x){g[x.type]=x.value});return{date:g.year+"-"+g.month+"-"+g.day,time:(g.hour==="24"?"00":g.hour)+":"+g.minute,day:D.indexOf(g.weekday)}}
function on(w){var c=clock(w.tz);if(w.from&&c.date<w.from)return false;if(w.until&&c.date>w.until)return false;
var d=w.days&&w.days.length?w.days:null;
if(w.start&&w.end&&w.start!==w.end){var o=w.end<w.start,i=o?(c.time>=w.start||c.time<w.end):(c.time>=w.start&&c.time<w.end);if(!i)return false;
var day=o&&c.time<w.end?(c.day+6)%7:c.day;return!d||d.indexOf(day)>=0}
return!d||d.indexOf(c.day)>=0}
function run(){var h=document.documentElement.classList;c.forEach(function(w){if(on(w))h.add("ksw-"+w.id);else h.remove("ksw-"+w.id)})}
run();if(window.__ksWhen)clearInterval(window.__ksWhen);window.__ksWhen=setInterval(run,60000)})();`;

/** A/B tests: B hidden unless the visitor got B (then A hidden). Without the script, everyone sees A. */
function abCss(doc: DesignDocument): string {
  return runningExperiments(doc).map((e) => {
    const x = safeId(e.id);
    return `html:not(.ksab-${x}) [data-ksx="${x}"][data-ksv="b"],html.ksab-${x} [data-ksx="${x}"][data-ksv="a"]{display:none!important}`;
  }).join("");
}

/**
 * Picks each visitor's version (half each, kept for later visits) before the page draws, then counts a view
 * when the test is on the page and the goal once (clicking in the block, sending a form, or reaching a page).
 * Reads its settings from the JSON placed before it ({to, here, exps}).
 */
export const AB_SCRIPT = `(function(){var s=document.currentScript,c;try{c=JSON.parse(s.getAttribute("data-ks-ab"))}catch(e){return}
var ls=null;try{ls=window.localStorage}catch(e){}
function get(k){try{return ls?ls.getItem(k):null}catch(e){return null}}function put(k,v){try{if(ls)ls.setItem(k,v)}catch(e){}}
c.exps.forEach(function(x){var v=get("ks-ab-"+x.id);if(v!=="a"&&v!=="b"){v=Math.random()<.5?"a":"b";put("ks-ab-"+x.id,v)}x.v=v;
if(v==="b")document.documentElement.classList.add("ksab-"+x.id)});
if(window.__ksAb)return;window.__ksAb=1;
function send(x,ev){var k="ks-ab-"+ev+"-"+x.id;if(get(k))return;put(k,"1");if(!c.to)return;
try{fetch(c.to,{method:"POST",keepalive:true,headers:{"Content-Type":"text/plain"},body:JSON.stringify({exp:x.id,variant:x.v,event:ev})})}catch(e){}}
function ready(){c.exps.forEach(function(x){var on=document.querySelector('[data-ksx="'+x.id+'"]');if(on)send(x,"view");
if(!get("ks-ab-view-"+x.id))return;
if(x.goal==="page"&&x.page&&c.here===x.page)send(x,"convert");
if(x.goal==="click"&&on)document.addEventListener("click",function(e){var t=e.target&&e.target.closest&&e.target.closest("a,button");if(t&&t.closest('[data-ksx="'+x.id+'"]'))send(x,"convert")});
if(x.goal==="form")document.addEventListener("submit",function(){send(x,"convert")},true)})}
if(document.readyState==="loading")document.addEventListener("DOMContentLoaded",ready);else ready()})();`;

/** Whether a page needs the motion script (tilting cards, headline effects). */
/** The tilting blocks, for the motion script (an attribute on a hidden element). */
export const tiltIds = (doc: DesignDocument) => Object.values(withCopies(doc).nodes).filter((n) => n.style.hover === "tilt").map((n) => safeId(n.id));

export const hasMotion = (doc: DesignDocument) =>
  Object.values(withCopies(doc).nodes).some((n) => n.style.hover === "tilt" || (n.type === "heading" && !!n.props.effect));

/**
 * Tilting cards follow the pointer; headline effects play as they come into view. Safe to run more than once,
 * and it keeps watching, so pages drawn later (previews) work too. Does nothing for people who turn off motion.
 */
export const MOTION_SCRIPT = `(function(){if(window.__ksMotion)return;window.__ksMotion=1;
var still=window.matchMedia&&matchMedia("(prefers-reduced-motion: reduce)").matches;
if(still)return;document.documentElement.classList.add("ks-js");
var io="IntersectionObserver" in window?new IntersectionObserver(function(es){es.forEach(function(e){if(e.isIntersecting){e.target.classList.add("is-in");io.unobserve(e.target)}})},{threshold:.35}):null;
function scan(){document.querySelectorAll(".ksh:not([data-ksw])").forEach(function(h){h.setAttribute("data-ksw","");if(io)io.observe(h);else h.classList.add("is-in")});
var cfg=document.querySelectorAll("[data-ks-tilt]");cfg.forEach(function(c){var ids=[];try{ids=JSON.parse(c.getAttribute("data-ks-tilt"))}catch(e){}
ids.forEach(function(id){document.querySelectorAll('[data-ks="'+id+'"]').forEach(function(el){if(el.__kst)return;el.__kst=1;
el.addEventListener("pointermove",function(e){if(e.pointerType!=="mouse")return;var r=el.getBoundingClientRect(),x=(e.clientX-r.left)/r.width-.5,y=(e.clientY-r.top)/r.height-.5;
el.style.setProperty("--ks-ry",(x*10).toFixed(2)+"deg");el.style.setProperty("--ks-rx",(-y*10).toFixed(2)+"deg")});
el.addEventListener("pointerleave",function(){el.style.setProperty("--ks-ry","0deg");el.style.setProperty("--ks-rx","0deg")})})})})}
scan();if("MutationObserver" in window){var t;new MutationObserver(function(){clearTimeout(t);t=setTimeout(scan,60)}).observe(document.body,{childList:true,subtree:true})}})();`;

/** Headline effects: typed out letter by letter, words rising in, a highlighter stroke, or a moving gradient. */
function HeadingText({ text, effect, editing }: { text: string; effect: NonNullable<HeadingNode["props"]["effect"]>; editing?: boolean }) {
  if (editing || effect === "gradient") return <>{text}</>;
  if (effect === "highlight") return <span className="ksh-mark">{text}</span>;
  if (effect === "typing") {
    const chars = [...text];
    const step = Math.max(18, Math.min(55, 1800 / Math.max(1, chars.length)));
    return <span aria-hidden>{chars.map((ch, i) => <span key={i} className="ksh-c" style={{ animationDelay: `${Math.round(i * step)}ms` }}>{ch}</span>)}</span>;
  }
  const parts = text.split(/(\s+)/);
  let w = 0;
  return (
    <span aria-hidden>
      {parts.map((part, i) => (/^\s+$/.test(part) || !part ? part : <span key={i} className="ksh-w" style={{ animationDelay: `${(w++) * 90}ms` }}>{part}</span>))}
    </span>
  );
}

/**
 * For style sheets: each component copy as the block it draws (the original's top block with the copy's own
 * spacing and motion on top), so phone sizes, animations and hover effects work on every copy.
 */
export function withCopies(doc: DesignDocument): DesignDocument {
  if (!doc.components?.length) return doc;
  let nodes: Record<string, DesignNode> | null = null;
  for (const n of Object.values(doc.nodes)) {
    if (n.type !== "component") continue;
    const view = viewOfCopy(doc, n);
    if (!view) continue;
    nodes ??= { ...doc.nodes };
    nodes[n.id] = view.nodes[n.id]!;
  }
  return nodes ? { ...doc, nodes } : doc;
}

/** The page wrapper's own style: it's the "container" the phone rules measure. */
export const PAGE_CONTAINER = { containerType: "inline-size", containerName: "ks" } as const;

interface RenderNodeProps extends RenderOptions {
  id: string;
  doc: DesignDocument;
  /** The parent section's alignment, so buttons know whether to size to their text. */
  parentAlign?: string;
  /** The parent section's direction ("row" = side by side), for where a block's own position puts it. */
  parentDir?: string;
}

/**
 * A block's own position across its section (Style → Position): auto margins push it to the start, middle or end,
 * in a column or a row, left-to-right or right-to-left, and win over a max width's centering.
 */
export function placeCss(place: Style["place"], parentDir?: string): CSSProperties {
  if (!place) return {};
  const margins: CSSProperties = place === "start" ? { marginInlineStart: 0, marginInlineEnd: "auto" }
    : place === "end" ? { marginInlineStart: "auto", marginInlineEnd: 0 } : { marginInlineStart: "auto", marginInlineEnd: "auto" };
  return parentDir === "row" ? margins : { ...margins, alignSelf: place === "start" ? "flex-start" : place === "end" ? "flex-end" : "center" };
}

/**
 * A block, or an A/B test: on the live site both versions are drawn (marked for the test's style rules and
 * script, which show one); in the editor the version picked in abView.
 */
export function RenderNode(props: RenderNodeProps & { abSkip?: boolean }) {
  const { id, doc, abSkip } = props;
  const exp = abSkip ? undefined : doc.experiments?.find((e) => e.nodeId === id);
  if (!exp || !doc.nodes[exp.variantId]) return <RenderBlock {...props} />;
  if (props.editing || props.abView) return props.abView?.[exp.id] === "b" ? <RenderBlock {...props} id={exp.variantId} /> : <RenderBlock {...props} />;
  const outer = props.getNodeProps;
  const tag = (which: "a" | "b", top: string) => (n: DesignNode): NodeAttributes =>
    n.id === top ? { ...(outer?.(n) ?? {}), "data-ksx": safeId(exp.id), "data-ksv": which } : (outer?.(n) ?? {});
  return (
    <>
      <RenderBlock {...props} getNodeProps={tag("a", id)} />
      <RenderBlock {...props} id={exp.variantId} getNodeProps={tag("b", exp.variantId)} />
    </>
  );
}

const attr = (v: string) => v.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;");

/**
 * What's drawn behind a section's blocks: a looping video (silent; the background photo shows while it loads, for
 * people who turn off motion and, unless allowed, on phones) and shaped top/bottom edges. They sit at z-index -1
 * inside the section (which isolates them), so they're above its background and below its blocks.
 */
function sectionLayers(doc: DesignDocument, id: string): ReactNode {
  const node = doc.nodes[id];
  if (!node) return null;
  const s = node.style;
  const video = safeUrl(s.backgroundVideo);
  const edges = (["top", "bottom"] as const).filter((side) => s.edges?.[side]);
  if (!video && !edges.length) return null;
  const photo = safeUrl(s.backgroundImage);
  const focus = s.backgroundFocus ? `${s.backgroundFocus.x}% ${s.backgroundFocus.y}%` : "center";
  const dark = s.overlay ? Math.min(90, s.overlay) / 100 : 0;
  return (
    <>
      {video && (
        // As HTML so "muted" is in the page itself (React leaves it out when drawing on a server, and browsers only
        // play videos by themselves when they're muted)
        <div className="ksbg-v" aria-hidden data-phones={s.videoOnPhones ? "" : undefined}
          dangerouslySetInnerHTML={{ __html: `<video src="${attr(video)}"${photo ? ` poster="${attr(photo)}"` : ""} autoplay muted loop playsinline preload="metadata" disablepictureinpicture style="object-position:${focus}"></video>${dark ? `<i style="background:rgba(0,0,0,${dark})"></i>` : ""}` }} />
      )}
      {edges.map((side) => <EdgeShape key={side} side={side} edge={s.edges![side]!} color={edgeColor(doc, id, side, s.edges![side]!)} />)}
    </>
  );
}

function EdgeShape({ side, edge, color }: { side: "top" | "bottom"; edge: Edge; color: string }) {
  const h = Math.max(8, Math.min(240, Math.round(edge.height)));
  const flips = [side === "top" ? "scaleY(-1)" : "", edge.flip ? "scaleX(-1)" : ""].filter(Boolean).join(" ");
  return (
    <svg className="ksbg-e" aria-hidden viewBox="0 0 1200 120" preserveAspectRatio="none"
      style={{ [side]: -1, height: `min(${h}px, ${(h / 12).toFixed(2)}cqw)`, transform: flips || undefined }}>
      {edgePaths(edge.shape).map(([d, opacity], i) => <path key={i} d={d} fill={color} opacity={opacity < 1 ? opacity : undefined} />)}
    </svg>
  );
}

function RenderBlock({ id, doc, getNodeProps, renderEmpty, renderPlugin, menuExtras, linkTo, editing, formEndpoint, parentAlign, parentDir, abView, abEndpoint, consentKey, scripts, imageSrcSet, imageShare, contents }: RenderNodeProps) {
  const node = doc.nodes[id];
  if (!node) return null;

  const extra = getNodeProps?.(node) ?? {};
  const style = { ...toCss(resolveStyle(doc, node.style)), ...placeCss(node.style.place, parentDir) }; // site colors ("$brand") become their colors
  const options = { getNodeProps, renderEmpty, renderPlugin, menuExtras, linkTo, editing, formEndpoint, abView, abEndpoint, consentKey, scripts, imageSrcSet, imageShare, contents };
  const ask = !editing && !!doc.theme.privacy?.askFirst; // outside content waits for the visitor's OK (not in the editor)

  switch (node.type) {
    case "container": {
      const popup = node.props.popup;
      const closable = !!node.props.dismiss && !popup;
      const tabs = node.children.length > 1 ? node.props.tabs : undefined;
      const slider = !tabs && !popup && node.children.length > 1 ? node.props.slider : undefined;
      const tabLabel = (i: number) => tabs?.labels[i]?.trim() || `Tab ${i + 1}`;
      const layers = sectionLayers(doc, node.id);
      const box = (
        <div
          id={!node.props.popup && node.props.anchor ? node.props.anchor : undefined}
          {...extra} data-ks={node.id} data-ks-dismiss={closable ? dismissKey(doc, node.id) : undefined}
          {...(slider ? { className: [extra.className, "kssl"].filter(Boolean).join(" "), role: "region", "aria-label": node.props.anchor ? undefined : "Slider", tabIndex: editing ? undefined : 0 } : {})}
          style={{
            ...((closable || layers) && node.style.scroll !== "sticky" ? { position: "relative" as const } : {}),
            ...(layers ? { isolation: "isolate" as const } : {}),
            display: "flex",
            flexDirection: node.props.direction,
            gap: node.props.gap,
            alignItems: node.props.align ? ALIGN[node.props.align] : undefined,
            justifyContent: node.props.justify ? JUSTIFY[node.props.justify] : undefined,
            flexWrap: node.props.wrap ? "wrap" : undefined,
            ...(slider ? { "--kssl-n": Math.max(1, Math.min(4, slider.perView)), "--kssl-gap": `${node.props.gap}px`, flexDirection: "row" as const } : {}),
            ...style,
          } as CSSProperties}
        >
          {layers}
          {node.children.length === 0 && renderEmpty?.(node)}
          {tabs && editing && (
            <div className="ksp-tag kst-tag">Tabs: {node.children.map((_, i) => tabLabel(i)).join(" · ")} (each block inside is one tab)</div>
          )}
          {popup && editing && (
            <div className="ksp-tag">Pop-up: {popup.name || "untitled"} · {popup.opens === "delay" ? `opens after ${popup.delay ?? 0}s` : popup.opens === "leave" ? "opens when leaving" : "opens from a button"}</div>
          )}
          {tabs && !editing ? (
            // Tabs with no script: one radio button per tab (arrow keys move between them), labels as the tab bar,
            // and CSS showing the panel of the checked one (see .kst in the base styles)
            <div className={`kst kst-${tabs.look ?? "underline"}`} style={{ width: "100%" }}>
              {node.children.map((_, i) => (
                <input key={i} type="radio" className="kst-r" name={`kst-${safeId(node.id)}`} id={`kst-${safeId(node.id)}-${i}`} defaultChecked={i === 0}
                  aria-controls={`kstp-${safeId(node.id)}-${i}`} />
              ))}
              <div className="kst-list">
                {node.children.map((_, i) => <label key={i} htmlFor={`kst-${safeId(node.id)}-${i}`} style={{ "--kst-accent": doc.theme.primaryColor, "--kst-on": textOn(doc.theme.primaryColor) } as CSSProperties}>{tabLabel(i)}</label>)}
              </div>
              <div className="kst-panels">
                {node.children.map((childId, i) => (
                  <div key={childId} className="kst-p" id={`kstp-${safeId(node.id)}-${i}`} role="region" aria-label={tabLabel(i)}>
                    <RenderNode id={childId} doc={doc} parentAlign={node.props.align} parentDir={node.props.direction} {...options} />
                  </div>
                ))}
              </div>
            </div>
          ) : node.children.map((childId) => (
            <RenderNode key={childId} id={childId} doc={doc} parentAlign={node.props.align} parentDir={node.props.direction} {...options} />
          ))}
          {closable && (editing
            // In the editor (and its galleries, which are buttons themselves) just the look of it
            ? <span className="ksd-close" aria-hidden style={{ pointerEvents: "none", display: "flex", alignItems: "center", justifyContent: "center" }}>✕</span>
            : <button type="button" className="ksd-close" data-ks-close="" aria-label="Close">✕</button>)}
        </div>
      );
      // A slider's arrows sit outside the part that scrolls (the widgets script moves it a card at a time)
      if (slider && slider.arrows && !editing) {
        return (
          <div className="kssl-wrap" style={{ width: "100%", position: "relative" }}>
            {box}
            <button type="button" className="kssl-go kssl-prev" data-kssl="-1" aria-label="Previous" disabled>‹</button>
            <button type="button" className="kssl-go kssl-next" data-kssl="1" aria-label="Next">›</button>
          </div>
        );
      }
      if (!popup || editing) return box;
      // A real pop-up: the browser's own popover (opens from buttons, closes with ✕, a tap outside or Esc)
      return (
        <div popover="auto" id={`kp-${safeId(node.id)}`} className="ksp" data-size={popup.size} data-pos={popup.position}
          data-opens={popup.opens === "button" ? undefined : popup.opens} data-delay={popup.delay ?? 0} data-once={popup.once ? "1" : undefined}>
          <button type="button" className="ksp-close" popoverTarget={`kp-${safeId(node.id)}`} popoverTargetAction="hide" aria-label="Close">✕</button>
          {box}
        </div>
      );
    }

    case "spacer":
      return <div {...extra} data-ks={node.id} aria-hidden style={{ height: node.props.height, ...style }} />;

    case "divider":
      return (
        <div {...extra} data-ks={node.id} style={style}>
          <hr style={{ border: 0, margin: "0 auto", width: `${node.props.width}%`, borderTop: `${node.props.thickness}px ${node.props.lineStyle} ${safeColor(resolveColor(doc, node.props.color)) ? resolveColor(doc, node.props.color) : "rgba(127,127,127,.35)"}` }} />
        </div>
      );

    case "video": {
      const p = node.props;
      const embed = videoEmbed(p.url, { start: p.start, autoplay: p.autoplay && !editing });
      const ratio = p.ratio ? p.ratio.replace(":", " / ") : undefined;
      const poster = safeUrl(p.poster) ?? undefined;
      return (
        <div {...extra} data-ks={node.id} style={{ width: "100%", ...style }}>
          {embed?.kind === "file" ? (
            <div className="ksv" style={{ position: "relative", aspectRatio: ratio, borderRadius: "inherit", overflow: "hidden" }}>
              <video src={embed.src} poster={poster} playsInline preload={p.autoplay ? "auto" : "metadata"} title={p.title || undefined}
                controls={!p.autoplay || !!p.controls} {...(p.autoplay ? { autoPlay: !editing, muted: true, loop: true, "data-ksv-auto": "" } : {})}
                style={{ width: "100%", height: ratio ? "100%" : undefined, objectFit: ratio ? "cover" : undefined, borderRadius: "inherit", display: "block" }} />
              {p.autoplay && !p.controls && !editing && <button type="button" className="ksv-toggle" data-ksv-toggle="" aria-label="Pause the video">❚❚</button>}
            </div>
          ) : embed ? (
            <div style={{ position: "relative", aspectRatio: ratio ?? "16 / 9", borderRadius: "inherit", overflow: "hidden" }}>
              <Gated ask={ask} provider={providerOf(embed.src)} icon="▶">
                <iframe {...frameSrc(ask, embed.src)} title={p.title || "Video"} loading="lazy" allowFullScreen
                  allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
                  style={{ position: "absolute", inset: 0, width: "100%", height: "100%", border: 0 }} />
              </Gated>
            </div>
          ) : (
            <div style={{ aspectRatio: ratio ?? "16 / 9", display: "flex", alignItems: "center", justifyContent: "center", background: "rgba(127,127,127,.12)", color: "#6b7280", fontSize: 14 }}>
              Paste a YouTube or Vimeo link, or upload a video
            </div>
          )}
        </div>
      );
    }

    case "collection":
      return <CollectionList node={node} doc={doc} options={options} extra={extra} style={style} />;

    case "embed":
      return <Embed node={node} extra={extra} style={style} editing={editing} ask={ask} />;

    case "map": {
      const places = (node.props.places ?? []).filter((pl) => pl.address.trim());
      const mapUrl = (address: string) => `https://maps.google.com/maps?q=${encodeURIComponent(address)}&z=${Math.round(node.props.zoom)}&output=embed`;
      if ((node.props.places?.length ?? 0) >= 2) {
        // Several locations: one radio per place (no script: CSS shows the checked one's map; arrow keys move between them)
        const nm = `ksmp-${safeId(node.id)}`;
        return (
          <div {...extra} data-ks={node.id} className={[extra.className, "ksmp"].filter(Boolean).join(" ")} style={{ width: "100%", ...style, height: undefined, "--ksmp-h": `${node.style.height ?? 380}px`, "--ks-brand": doc.theme.primaryColor } as CSSProperties}>
            {places.map((pl, i) => <input key={i} type="radio" className="ksmp-r" name={nm} id={`${nm}-${i}`} defaultChecked={i === 0} aria-label={pl.name || pl.address} />)}
            <ul className="ksmp-list" role="list">
              {places.map((pl, i) => (
                <li key={i} className="ksmp-item">
                  <label htmlFor={`${nm}-${i}`} className="ksmp-place">{pl.name && <strong>{pl.name}</strong>}<span>{pl.address}</span></label>
                  <a className="ksmp-dir" href={editing ? undefined : `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(pl.address)}`} target="_blank" rel="noopener">Directions ↗</a>
                </li>
              ))}
            </ul>
            <div className="ksmp-maps">
              {places.map((pl, i) => (
                <div key={i} className="ksmp-m">
                  <Gated ask={ask} provider="Google Maps" icon="🗺">
                    <iframe title={`Map: ${pl.name || pl.address}`} loading="lazy" referrerPolicy="no-referrer-when-downgrade" {...frameSrc(ask, mapUrl(pl.address))}
                      style={{ width: "100%", height: "100%", border: 0, display: "block" }} />
                  </Gated>
                </div>
              ))}
            </div>
          </div>
        );
      }
      return (
        <div {...extra} data-ks={node.id} style={{ width: "100%", overflow: "hidden", height: node.style.height ?? 360, ...style }}>
          {node.props.address.trim() ? (
            <Gated ask={ask} provider="Google Maps" icon="🗺">
              <iframe title={`Map: ${node.props.address}`} loading="lazy" referrerPolicy="no-referrer-when-downgrade"
                {...frameSrc(ask, mapUrl(node.props.address))}
                style={{ width: "100%", height: "100%", border: 0, display: "block" }} />
            </Gated>
          ) : null}
        </div>
      );
    }

    case "social":
      return <Social node={node} doc={doc} extra={extra} style={style} />;

    case "steps":
      return <Steps node={node} doc={doc} extra={extra} style={style} />;

    case "share":
      return <Share node={node} doc={doc} extra={extra} style={style} editing={!!editing} />;

    case "toc":
      return <Contents node={node} doc={doc} extra={extra} style={style} editing={!!editing} items={contents?.items ?? []} />;

    case "icon":
      return <Icon node={node} doc={doc} extra={extra} style={style} editing={!!editing} linkTo={linkTo} />;

    case "plans":
      return <Plans node={node} doc={doc} extra={extra} style={style} editing={!!editing} linkTo={linkTo} />;

    case "logos":
      return <Logos node={node} extra={extra} style={style} editing={!!editing} linkTo={linkTo} />;

    case "quote":
      return <Quote node={node} doc={doc} extra={extra} style={style} srcSet={!editing ? imageSrcSet : undefined} />;

    case "gallery":
      return <Gallery node={node} extra={extra} style={style} editing={!!editing} srcSet={!editing ? imageSrcSet : undefined} share={imageShare?.get(node.id) ?? 1} />;

    case "ticker":
      return <Ticker node={node} extra={extra} style={style} editing={!!editing} />;

    case "list":
      return <ListBlock node={node} doc={doc} extra={extra} style={style} />;

    case "stat":
      return <Stat node={node} doc={doc} extra={extra} style={style} editing={!!editing} />;

    case "table":
      return <Table node={node} doc={doc} extra={extra} style={style} />;

    case "compare": {
      const vw = Math.max(10, Math.round((imageShare?.get(node.id) ?? 1) * 100));
      const sizes = `(max-width: 640px) 100vw, ${node.style.maxWidth ? `min(${vw}vw, ${Math.round(node.style.maxWidth)}px)` : `${vw}vw`}`;
      return <Compare node={node} extra={extra} style={style} editing={!!editing} srcSet={!editing ? imageSrcSet : undefined} sizes={sizes} />;
    }

    case "faq":
      return <Faq node={node} doc={doc} extra={extra} style={style} editing={!!editing} searchData={scripts !== false} />;

    case "slideshow":
      return <Slideshow node={node} doc={doc} extra={extra} style={style} linkTo={linkTo} editing={!!editing} />;

    case "countdown":
      return <Countdown node={node} doc={doc} extra={extra} style={style} editing={!!editing} />;

    case "form":
      return <Form node={node} doc={doc} extra={extra} style={style} editing={!!editing} endpoint={formEndpoint} />;

    case "search":
      return (
        <div {...extra} data-ks={node.id} style={{ width: "100%", position: "relative", ...style }}>
          <form role="search" data-ks-search="" data-ks-empty={node.props.empty || "Nothing found"} action="#" style={{ margin: 0 }}>
            <input type="search" name="q" placeholder={node.props.placeholder} aria-label={node.props.placeholder || "Search"} autoComplete="off"
              readOnly={!!editing} tabIndex={editing ? -1 : undefined}
              style={{ width: "100%", font: "inherit", color: "inherit", padding: "10px 14px 10px 38px", borderRadius: "inherit", border: "1px solid rgba(127,127,127,.35)", background: "rgba(255,255,255,.9) no-repeat 12px center / 16px url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='%236b7280' stroke-width='2'%3E%3Ccircle cx='11' cy='11' r='7'/%3E%3Cpath d='m20 20-3.5-3.5'/%3E%3C/svg%3E\")" }} />
            <ul role="listbox" aria-label="Search results" hidden
              style={{ position: "absolute", left: 0, right: 0, top: "calc(100% + 4px)", zIndex: 30, listStyle: "none", margin: 0, padding: 6, background: "#fff", color: "#111827", borderRadius: 10, boxShadow: "0 10px 30px rgba(0,0,0,.15)", maxHeight: 380, overflowY: "auto", textAlign: "left" }} />
          </form>
        </div>
      );

    case "progress":
      return (
        <div {...extra} data-ks={node.id} className={["ksg", extra.className].filter(Boolean).join(" ")} style={style}>
          <div className="ksg-top"><span>{node.props.label}</span>{node.props.showValue && <span>{Math.round(node.props.value)}%</span>}</div>
          <div className="ksg-track"><div className="ksg-fill" style={{ width: `${Math.min(100, Math.max(0, node.props.value))}%`, background: doc.theme.primaryColor }} /></div>
        </div>
      );

    case "heading": {
      const Tag = `h${node.props.level}` as "h1" | "h2" | "h3";
      const fx = node.props.effect;
      const hid = contents?.ids.get(node.id); // an address the page's Contents block links to
      if (!fx) {
        return (
          <Tag {...extra} id={hid} data-ks={node.id} style={{ margin: 0, ...style }}>
            {node.props.text}
          </Tag>
        );
      }
      const split = !editing && (fx === "typing" || fx === "words");
      return (
        <Tag {...extra} id={hid} data-ks={node.id} aria-label={split ? node.props.text : undefined}
          className={[`ksh ksh-${fx}`, extra.className].filter(Boolean).join(" ")}
          style={{ margin: 0, "--ks-brand": doc.theme.primaryColor, ...style } as CSSProperties}>
          <HeadingText text={node.props.text} effect={fx} editing={editing} />
        </Tag>
      );
    }

    case "text": {
      const more = node.props.more;
      // Folded long text (on the site and in Preview; the editor shows it all so it can be edited): a hidden tick box
      // opens it, so it needs no script, and screen readers read all of it anyway
      if (more && !editing) {
        const tid = `ksrm-${safeId(node.id)}`;
        return (
          <div {...extra} data-ks={node.id} className={[extra.className, "ksrm"].filter(Boolean).join(" ")} style={{ lineHeight: 1.6, ...style }}>
            <input type="checkbox" id={tid} className="ksrm-t" />
            <p className="ksrm-x" style={{ margin: 0, "--ksrm-n": Math.max(1, Math.min(20, more.lines)) } as CSSProperties}>{node.props.text}</p>
            <label htmlFor={tid} className="ksrm-b"><span className="ksrm-more">{more.label || "Read more"}</span><span className="ksrm-less">{more.less || "Show less"}</span></label>
          </div>
        );
      }
      return (
        <p {...extra} data-ks={node.id} style={{ margin: 0, lineHeight: 1.6, ...style }}>
          {node.props.text}
        </p>
      );
    }

    case "button":
      return <Button node={node} doc={doc} extra={extra} style={style} parentAlign={parentAlign} href={linkTo ? linkTo(node.props.href) : node.props.href} />;

    case "image": {
      const p = node.props;
      const circle = p.ratio === "circle";
      const ratio = p.ratio ? (circle ? "1 / 1" : p.ratio.replace(":", " / ")) : undefined;
      const pos = p.focus ? `${p.focus.x}% ${p.focus.y}%` : undefined;
      const sized = !!ratio || node.style.height !== undefined;
      const fit = p.fit ?? (sized ? "cover" : undefined);
      const zoom = p.zoom && p.zoom > 100 ? p.zoom / 100 : 0;
      const shape: CSSProperties = { aspectRatio: ratio, borderRadius: circle ? "50%" : undefined };
      const fx = filterClass(p.filter, p.colorOnHover);
      const alt = p.decorative ? "" : p.alt;
      // Smaller copies where the host has them; `sizes` from how wide the photo shows (phones: full width)
      const srcSet = !editing && imageSrcSet ? imageSrcSet(p.src) : undefined;
      const share = imageShare?.get(node.id) ?? 1;
      const vw = Math.max(10, Math.round(share * 100));
      const sizes = srcSet ? `(max-width: 640px) 100vw, ${node.style.maxWidth ? `min(${vw}vw, ${Math.round(node.style.maxWidth)}px)` : `${vw}vw`}` : undefined;
      // Enlargeable: a button for keyboards and screen readers; LIGHTBOX_SCRIPT opens it
      const big = p.lightbox && !editing
        ? { "data-ks-zoom": p.src, "data-ks-caption": alt, role: "button", tabIndex: 0, "aria-label": `Enlarge photo${alt ? `: ${alt}` : ""}`, "aria-haspopup": "dialog" as const }
        : {};
      // A second photo that fades in when pointed at (on the site; the editor shows the first)
      const second = !editing && p.hoverSrc && safeUrl(p.hoverSrc) ? p.hoverSrc : undefined;
      if (zoom || second) {
        // Zoomed in: the photo is scaled inside a frame that hides the edges, keeping the focus point in view
        return (
          <div {...extra} {...big} data-ks={node.id} className={[extra.className, fx, second ? "kshv" : ""].filter(Boolean).join(" ") || undefined}
            style={{ overflow: "hidden", maxWidth: "100%", display: "block", ...(second ? { position: "relative" as const } : {}), ...(sized ? { width: "100%" } : {}), ...shape, ...style, ...(circle ? { borderRadius: "50%" } : {}) }}>
            <img src={p.src} srcSet={srcSet} sizes={sizes} alt={alt} loading="lazy" draggable={false}
              style={{ display: "block", width: "100%", height: sized ? "100%" : "auto", objectFit: fit ?? "cover", objectPosition: pos, ...(zoom ? { transform: `scale(${zoom})`, transformOrigin: pos ?? "center" } : {}) }} />
            {second && <img className="kshv-2" src={second} srcSet={!editing && imageSrcSet ? imageSrcSet(second) : undefined} sizes={sizes} alt="" aria-hidden loading="lazy" draggable={false} style={{ objectPosition: pos }} />}
          </div>
        );
      }
      return (
        <img
          {...extra} {...big} data-ks={node.id}
          className={[extra.className, fx].filter(Boolean).join(" ") || undefined}
          src={p.src}
          srcSet={srcSet}
          sizes={sizes}
          alt={alt}
          loading="lazy"
          style={{
            maxWidth: "100%",
            display: "block",
            ...(sized ? { width: "100%", objectFit: fit } : {}),
            objectPosition: pos,
            ...shape,
            ...style,
            ...(circle ? { borderRadius: "50%" } : {}),
          }}
        />
      );
    }

    case "menu":
      return <Menu node={node} doc={doc} extra={extra} extras={menuExtras} to={linkTo ?? ((h) => h)} />;

    case "component":
      return <Copy node={node} doc={doc} options={options} extra={extra} parentAlign={parentAlign} parentDir={parentDir} />;

    case "plugin":
      return (
        <div {...extra} data-ks={node.id} data-plugin={node.props.kind} style={style}>
          {renderPlugin ? renderPlugin(node) : <PluginPlaceholder node={node} />}
        </div>
      );
  }
}

/**
 * A copy of a reusable component: the original drawn in its place, with this copy's words, links and photos.
 * In the editor the copy is picked as one block (the original is edited on its own).
 */
function Copy({ node, doc, options, extra, parentAlign, parentDir }: { node: ComponentNode; doc: DesignDocument; options: RenderOptions; extra: NodeAttributes; parentAlign?: string; parentDir?: string }) {
  const view = viewOfCopy(doc, node);
  if (!view) {
    return options.editing ? <div {...extra} data-ks={node.id} className="ksx-missing">This component is missing or contains itself</div> : null;
  }
  const outer = options.getNodeProps;
  const pick = outer ? (n: DesignNode) => (n.id === node.id ? outer(node) : {}) : undefined;
  return <RenderNode id={node.id} doc={view} {...options} getNodeProps={pick} renderEmpty={undefined} parentAlign={parentAlign} parentDir={parentDir} />;
}

/** A collection list: one card per item, all drawn from the list's card design with the item's fields filled in. */
function CollectionList({ node, doc, options, extra, style }: { node: Extract<DesignNode, { type: "collection" }>; doc: DesignDocument; options: RenderOptions; extra: NodeAttributes; style: CSSProperties }) {
  const c = findCollection(doc, node.props.collectionId);
  const items = c ? listItems(c, node) : [];
  const template = doc.nodes[node.props.templateId];
  if (!c || !template || !items.length) {
    return (
      <div {...extra} data-ks={node.id} style={{ padding: 24, textAlign: "center", color: "#6b7280", ...(options.editing ? { border: "2px dashed #c7cbd4", borderRadius: 8 } : {}), ...style }}>
        {!c ? (options.editing ? "Choose a collection for this list in its settings" : null) : node.props.empty || (options.editing ? "No items yet: add some in 🗂 Content" : null)}
      </div>
    );
  }
  return (
    <div {...extra} data-ks={node.id} role="list"
      style={{ display: "grid", gridTemplateColumns: `repeat(${Math.min(4, Math.max(1, node.props.columns))}, minmax(0, 1fr))`, gap: node.props.gap, alignItems: "stretch", ...style }}>
      {items.map((item) => (
        <div key={item.id} role="listitem" style={{ display: "flex", minWidth: 0 }}>
          <RenderNode id={node.props.templateId} doc={{ ...doc, nodes: fillCard(doc.nodes, node.props.templateId, { values: itemValues(doc, c, item) }) }} {...options} />
        </div>
      ))}
    </div>
  );
}

/** Something from another service: its embed address in a frame, or pasted code in a sealed-off frame. */
/** Whose content a block loads, for the "ask first" card ("YouTube", "Google Maps"…). */
function providerOf(src: string): string {
  const host = (() => { try { return new URL(src).hostname.replace(/^www\./, ""); } catch { return ""; } })();
  if (/youtube/.test(host)) return "YouTube";
  if (/vimeo/.test(host)) return "Vimeo";
  if (/google\./.test(host) && src.includes("/maps")) return "Google Maps";
  if (/spotify/.test(host)) return "Spotify";
  if (/calendly/.test(host)) return "Calendly";
  return host || "another website";
}

/**
 * Outside content behind a card until the visitor agrees (theme.privacy.askFirst): the frame is drawn without its
 * address (kept in data-ks-src / data-ks-srcdoc), so nothing loads; GATE_SCRIPT fills it in on Load or consent.
 */
function Gated({ ask, provider, icon, children }: { ask: boolean; provider: string; icon: string; children: ReactNode }) {
  if (!ask) return <>{children}</>;
  return (
    <div data-ks-gate="" style={{ position: "relative", width: "100%", height: "100%", minHeight: 160 }}>
      {children}
      <div data-ks-gate-card="" role="group" aria-label={`Content from ${provider}`}
        style={{ position: "absolute", inset: 0, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", gap: 8, padding: 16, textAlign: "center", background: "#f3f4f6", color: "#374151", fontSize: 14, borderRadius: "inherit" }}>
        <span aria-hidden style={{ fontSize: 28 }}>{icon}</span>
        <strong style={{ fontSize: 15 }}>Content from {provider}</strong>
        <span style={{ maxWidth: 360, color: "#6b7280" }}>Loading it lets {provider} set cookies and see your visit.</span>
        <span style={{ display: "flex", gap: 8, flexWrap: "wrap", justifyContent: "center" }}>
          <button type="button" data-ks-gate-load="" style={{ font: "inherit", fontWeight: 600, padding: "8px 14px", borderRadius: 8, border: 0, background: "#111827", color: "#fff", cursor: "pointer" }}>Load it</button>
          <button type="button" data-ks-gate-all="" style={{ font: "inherit", padding: "8px 14px", borderRadius: 8, border: "1px solid #d1d5db", background: "#fff", color: "#111827", cursor: "pointer" }}>Always load outside content</button>
        </span>
      </div>
    </div>
  );
}

/** Frame props: the address now, or kept aside until the visitor agrees. */
function frameSrc(ask: boolean, src: string) {
  return ask ? { "data-ks-src": src } : { src };
}

/** Fills in gated frames: one on Load; all when the visitor agrees (Always load, or the host's cookie banner). */
export const GATE_SCRIPT = `(function(){var s=document.querySelector("[data-ks-consent]"),key=s&&s.getAttribute("data-ks-consent")||"ks-consent";
function open(g){if(!g||g.getAttribute("data-ks-open"))return;g.setAttribute("data-ks-open","1");
g.querySelectorAll("iframe").forEach(function(f){var a=f.getAttribute("data-ks-src"),d=f.getAttribute("data-ks-srcdoc");if(d!==null)f.srcdoc=d;if(a)f.src=a});
}
function granted(){try{return localStorage.getItem(key)==="granted"}catch(e){return false}}
function all(){document.querySelectorAll("[data-ks-gate]").forEach(open)}
function check(){if(granted())all()}
if(window.__ksGate){check();return}window.__ksGate=1;
var st=document.createElement("style");st.textContent="[data-ks-open]>[data-ks-gate-card]{display:none!important}";document.head.appendChild(st);
document.addEventListener("click",function(e){var t=e.target&&e.target.closest;if(!t)return;
var one=e.target.closest("[data-ks-gate-load]");if(one){open(one.closest("[data-ks-gate]"));return}
var every=e.target.closest("[data-ks-gate-all]");if(every){try{localStorage.setItem(key,"granted")}catch(x){}all();try{window.dispatchEvent(new Event("ks-consent"))}catch(x){}}});
window.addEventListener("ks-consent",check);window.addEventListener("storage",function(e){if(e.key===key)check()});
new MutationObserver(check).observe(document.documentElement,{childList:true,subtree:true});
if(document.readyState==="loading")document.addEventListener("DOMContentLoaded",check);else check()})();`;

/** Finds pages and items as visitors type in a search box (the page's index is in a data-ks-search-index script). */
export const SEARCH_SCRIPT = `(function(){if(window.__ksSearch)return;window.__ksSearch=1;var idx;
function index(){var el=document.querySelector("[data-ks-search-index]");try{idx=JSON.parse(el?(el.getAttribute("data-ks-search-index")||el.textContent):"[]")}catch(e){idx=[]}return idx}
function fold(s){return(s||"").normalize("NFD").replace(/[\\u0300-\\u036f]/g,"").toLowerCase()}
function find(q){var t=fold(q).split(/\\s+/).filter(Boolean);if(!t.length)return[];var r=[];
index().forEach(function(e){var ti=fold(e.title),tx=fold(e.text);if(!t.every(function(w){return ti.indexOf(w)>=0||tx.indexOf(w)>=0}))return;
var sc=0;t.forEach(function(w){if(ti.indexOf(w)>=0)sc+=10;if(ti.indexOf(w)===0)sc+=5;if(tx.indexOf(w)>=0)sc+=1});r.push({e:e,s:sc,at:tx.indexOf(t[0])})});
r.sort(function(a,b){return b.s-a.s});return r.slice(0,8)}
function snip(x,at){if(at<0)return x.slice(0,120)+(x.length>120?"…":"");var s=Math.max(0,at-40);return(s>0?"…":"")+x.slice(s,s+140)+(s+140<x.length?"…":"")}
function show(f){var i=f.querySelector("input"),ul=f.querySelector("ul"),q=i.value.trim();ul.textContent="";
if(!q){ul.hidden=true;i.setAttribute("aria-expanded","false");return}
var res=find(q);if(!res.length){var li=document.createElement("li");li.textContent=f.getAttribute("data-ks-empty")||"Nothing found";li.style.cssText="padding:10px 12px;color:#6b7280";ul.appendChild(li)}
res.forEach(function(r){var li=document.createElement("li"),a=document.createElement("a"),b=document.createElement("strong"),p=document.createElement("span");
a.href=r.e.href;a.setAttribute("role","option");a.style.cssText="display:block;padding:8px 12px;border-radius:8px;color:inherit;text-decoration:none";
b.textContent=r.e.title;b.style.display="block";p.textContent=snip(r.e.text,r.at);p.style.cssText="display:block;font-size:13px;color:#6b7280;margin-top:2px";
a.appendChild(b);if(r.e.text)a.appendChild(p);a.addEventListener("mouseenter",function(){a.style.background="#f3f4f6"});a.addEventListener("mouseleave",function(){a.style.background=""});
a.addEventListener("focus",function(){a.style.background="#f3f4f6"});a.addEventListener("blur",function(){a.style.background=""});li.appendChild(a);ul.appendChild(li)});
ul.hidden=false;i.setAttribute("aria-expanded","true");
var r=f.getBoundingClientRect(),below=window.innerHeight-r.bottom,up=below<Math.min(ul.scrollHeight+8,300)&&r.top>below;
ul.style.top=up?"auto":"calc(100% + 4px)";ul.style.bottom=up?"calc(100% + 4px)":"auto"}
document.addEventListener("input",function(e){var f=e.target.closest&&e.target.closest("[data-ks-search]");if(f)show(f)});
document.addEventListener("submit",function(e){var f=e.target.closest&&e.target.closest("[data-ks-search]");if(!f)return;e.preventDefault();var a=f.querySelector("ul a");if(a)a.click()});
document.addEventListener("keydown",function(e){var f=e.target.closest&&e.target.closest("[data-ks-search]");if(!f)return;var links=[].slice.call(f.querySelectorAll("ul a")),i=links.indexOf(document.activeElement);
if(e.key==="ArrowDown"){e.preventDefault();(links[i+1]||links[0]||{focus:function(){}}).focus()}
else if(e.key==="ArrowUp"){e.preventDefault();if(i<=0)f.querySelector("input").focus();else links[i-1].focus()}
else if(e.key==="Escape"){var inp=f.querySelector("input");inp.value="";show(f);inp.focus()}});
document.addEventListener("click",function(e){document.querySelectorAll("[data-ks-search] ul").forEach(function(ul){if(!ul.parentNode.contains(e.target))ul.hidden=true})})})();`;

/** The closable sections a page has (their keys), for DISMISS_SCRIPT and the style that hides closed ones. */
export function dismissKeys(doc: DesignDocument): string[] {
  const d = withCopies(doc);
  return Object.values(d.nodes).filter((n) => n.type === "container" && n.props.dismiss && !n.props.popup).map((n) => dismissKey(d, n.id));
}

/** Hides sections the visitor closed before (from the start, so they don't flash), and closes them on ✕. */
export const DISMISS_SCRIPT = `(function(){var el=document.querySelector("[data-ks-dismiss-keys]"),keys=[];try{keys=JSON.parse(el.getAttribute("data-ks-dismiss-keys"))}catch(e){}
function got(k){try{return localStorage.getItem("ks-closed:"+k)==="1"}catch(e){return false}}
keys.forEach(function(k){if(got(k))document.documentElement.classList.add("ksd-"+k)});
if(window.__ksDismiss)return;window.__ksDismiss=1;
document.addEventListener("click",function(e){var b=e.target.closest&&e.target.closest("[data-ks-close]");if(!b)return;var s=b.closest("[data-ks-dismiss]");if(!s)return;e.preventDefault();
var k=s.getAttribute("data-ks-dismiss");try{localStorage.setItem("ks-closed:"+k,"1")}catch(x){}document.documentElement.classList.add("ksd-"+k)})})();`;

/** Whether a page has photos that enlarge when tapped. */
export const hasLightbox = (doc: DesignDocument) => Object.values(withCopies(doc).nodes).some((n) => (n.type === "image" || n.type === "gallery") && !!n.props.lightbox);

/**
 * Photo viewer: tapping an enlargeable photo (data-ks-zoom) shows it whole, full screen, with its description;
 * arrows, swipes and the arrow keys go through the enlargeable photos of the same section; Esc, ✕ or a tap
 * outside closes it and puts the focus back on the photo.
 */
export const LIGHTBOX_SCRIPT = `(function(){if(window.__ksLightbox)return;window.__ksLightbox=1;
var st=document.createElement("style");st.textContent="[data-ks-zoom]{cursor:zoom-in}[data-ks-zoom]:focus-visible{outline:3px solid #4f8bff;outline-offset:3px}"+
".kslb{position:fixed;inset:0;z-index:2147483000;background:rgba(10,10,14,.92);display:flex;align-items:center;justify-content:center;flex-direction:column;gap:12px;padding:56px 64px;color:#fff;font-family:system-ui,sans-serif}"+
".kslb img{max-width:100%;max-height:calc(100vh - 150px);object-fit:contain;border-radius:6px;box-shadow:0 10px 40px rgba(0,0,0,.5);user-select:none}"+
".kslb p{margin:0;max-width:70ch;text-align:center;font-size:15px;line-height:1.4;opacity:.9}.kslb span{font-size:13px;opacity:.7}"+
".kslb button{position:absolute;background:rgba(255,255,255,.12);color:#fff;border:0;border-radius:99px;width:48px;height:48px;font-size:22px;cursor:pointer;display:flex;align-items:center;justify-content:center}"+
".kslb button:hover,.kslb button:focus-visible{background:rgba(255,255,255,.25);outline:none}.kslb-x{top:12px;right:12px}.kslb-p{left:12px;top:50%;transform:translateY(-50%)}.kslb-n{right:12px;top:50%;transform:translateY(-50%)}"+
"@media (max-width:640px){.kslb{padding:56px 8px 24px}.kslb-p,.kslb-n{top:auto;bottom:12px;transform:none}}";document.head.appendChild(st);
var box=null,list=[],at=0,back=null,x0=null;
function pg(x){return!!x&&x.nodeType===1&&(x.hasAttribute("data-ks-page")||x.hasAttribute("data-bs-page"))}
function sectionOf(el){var p=el;while(p.parentElement&&p.parentElement!==document.body){var up=p.parentElement;if(pg(up)||pg(up.parentElement))return p;p=up}return document.body}
function show(){var el=list[at],img=box.querySelector("img"),cap=box.querySelector("p"),n=box.querySelector("span");img.src=el.getAttribute("data-ks-zoom");img.alt=el.getAttribute("data-ks-caption")||"";
cap.textContent=el.getAttribute("data-ks-caption")||"";cap.hidden=!cap.textContent;n.textContent=list.length>1?(at+1)+" / "+list.length:"";
box.querySelector(".kslb-p").hidden=box.querySelector(".kslb-n").hidden=list.length<2}
function close(){if(!box)return;box.remove();box=null;document.documentElement.style.overflow="";if(back)back.focus()}
function go(d){at=(at+d+list.length)%list.length;show()}
function open(el){back=el;list=[].slice.call(sectionOf(el).querySelectorAll("[data-ks-zoom]"));if(list.indexOf(el)<0)list=[el];at=list.indexOf(el);
box=document.createElement("div");box.className="kslb";box.setAttribute("role","dialog");box.setAttribute("aria-modal","true");box.setAttribute("aria-label","Photo");
box.innerHTML='<button type="button" class="kslb-x" aria-label="Close">✕</button><button type="button" class="kslb-p" aria-label="Previous photo">‹</button><img alt=""><p></p><span aria-live="polite"></span><button type="button" class="kslb-n" aria-label="Next photo">›</button>';
box.addEventListener("click",function(e){var t=e.target;if(t.closest(".kslb-x")||t===box)close();else if(t.closest(".kslb-p"))go(-1);else if(t.closest(".kslb-n"))go(1)});
box.addEventListener("touchstart",function(e){x0=e.touches[0].clientX},{passive:true});
box.addEventListener("touchend",function(e){if(x0===null)return;var dx=e.changedTouches[0].clientX-x0;x0=null;if(Math.abs(dx)>50&&list.length>1)go(dx<0?1:-1)});
document.body.appendChild(box);document.documentElement.style.overflow="hidden";show();box.querySelector(".kslb-x").focus()}
document.addEventListener("click",function(e){var el=e.target.closest&&e.target.closest("[data-ks-zoom]");if(el&&!box){e.preventDefault();open(el)}});
document.addEventListener("keydown",function(e){if(box){if(e.key==="Escape")close();else if(e.key==="ArrowRight"&&list.length>1)go(1);else if(e.key==="ArrowLeft"&&list.length>1)go(-1);
else if(e.key==="Tab"){var b=[].slice.call(box.querySelectorAll("button:not([hidden])")),i=b.indexOf(document.activeElement);e.preventDefault();b[(i+(e.shiftKey?-1:1)+b.length)%b.length].focus()}return}
var el=e.target.closest&&e.target.closest("[data-ks-zoom]");if(el&&(e.key==="Enter"||e.key===" ")){e.preventDefault();open(el)}})})();`;

/** Whether a page has a search box (so it needs the index and SEARCH_SCRIPT). */
export const hasSearch = (doc: DesignDocument) => Object.values(withCopies(doc).nodes).some((n) => n.type === "search");

/** The search index with links as the host serves them. */
export const searchIndexJson = (doc: DesignDocument, linkTo?: (href: string) => string) =>
  JSON.stringify(searchIndex(doc).map((e) => ({ ...e, href: linkTo ? linkTo(e.href) : e.href }))).replace(/</g, "\\u003c");

/** Whether a page has outside content waiting for the visitor's OK. */
export function hasGated(doc: DesignDocument): boolean {
  if (!doc.theme.privacy?.askFirst) return false;
  return Object.values(withCopies(doc).nodes).some((n) =>
    (n.type === "video" && videoEmbed(n.props.url)?.kind === "embed") || (n.type === "map" && (!!n.props.address.trim() || !!n.props.places?.some((pl) => pl.address.trim()))) || (n.type === "embed" && planEmbed(n.props.code).kind !== "none"));
}

function Embed({ node, extra, style, editing, ask }: { node: Extract<DesignNode, { type: "embed" }>; extra: NodeAttributes; style: CSSProperties; editing?: boolean; ask: boolean }) {
  const plan = planEmbed(node.props.code);
  const frame: CSSProperties = { width: "100%", height: "100%", border: 0, display: "block", pointerEvents: editing ? "none" : undefined };
  return (
    <div {...extra} data-ks={node.id} style={{ width: "100%", height: node.props.height, overflow: "hidden", ...style }}>
      {plan.kind === "frame" && (
        <Gated ask={ask} provider={plan.provider || providerOf(plan.src!)} icon="🧩">
          <iframe {...frameSrc(ask, plan.src!)} title={node.props.title || plan.provider} loading="lazy" referrerPolicy="strict-origin-when-cross-origin"
            allow="payment; clipboard-write; encrypted-media; fullscreen" style={frame} />
        </Gated>
      )}
      {plan.kind === "code" && (
        // No allow-same-origin: the code gets its own blank origin, so it can't read the site, its cookies or visitors' data
        <Gated ask={ask} provider="another website" icon="🧩">
          <iframe {...(ask ? { "data-ks-srcdoc": embedDocument(plan.code!) } : { srcDoc: embedDocument(plan.code!) })} title={node.props.title || "Embedded content"} loading="lazy"
            sandbox="allow-scripts allow-forms allow-popups allow-popups-to-escape-sandbox" style={frame} />
        </Gated>
      )}
      {plan.kind === "none" && editing && (
        <div style={{ height: "100%", display: "flex", alignItems: "center", justifyContent: "center", border: "2px dashed #c7cbd4", borderRadius: 8, color: "#6b7280", fontSize: 14, padding: 16, textAlign: "center" }}>
          Paste a link or embed code (a booking calendar, a form, a playlist…) in the settings
        </div>
      )}
    </div>
  );
}

interface DesignRendererProps extends RenderOptions {
  /** On an item page: which item to show (its address name or ID; blank = the first). */
  item?: string;
  /** The page's language (sets lang, and right-to-left for Arabic, Hebrew and Urdu). Translate the design first (translateDoc). */
  lang?: string;
  doc: DesignDocument;
  /** Which page to draw; defaults to the first page. */
  pageId?: string;
}

/**
 * How wide each photo shows, as a share of the page width: every row it sits in splits the width between its
 * blocks (by their flex shares), a block's max width narrows it no further here (sizes caps that). Rough, but
 * it's what lets a browser fetch a third-width copy for a photo in a 3-column row.
 */
export function imageShares(doc: DesignDocument, rootIds: string[]): Map<string, number> {
  const out = new Map<string, number>();
  const seen = new Set<string>();
  const walk = (id: string, share: number) => {
    const n = doc.nodes[id];
    if (!n || seen.has(id)) return;
    seen.add(id);
    if (n.type === "image" || n.type === "compare" || n.type === "gallery") out.set(id, share);
    if (n.type === "component") {
      const c = doc.components?.find((x) => x.id === n.props.componentId);
      if (c) walk(c.rootId, share);
      return;
    }
    if (n.type === "collection") {
      walk(n.props.templateId, share / Math.max(1, n.props.columns));
      return;
    }
    const row = n.type === "container" && n.props.direction === "row" && !n.props.tabs;
    const total = row ? n.children.reduce((t, c) => t + (doc.nodes[c]?.style.flex ?? 1), 0) || 1 : 1;
    for (const c of n.children) walk(c, row ? share * ((doc.nodes[c]?.style.flex ?? 1) / total) : share);
  };
  for (const r of rootIds) walk(r, 1);
  return out;
}

/**
 * The design's brand color for a host's own blocks inside the page (KIKI's live blocks put white words on it), as
 * --ks-store: darkened just enough for white to read on it (4.5:1), so a pale gold becomes a deep antique gold.
 */
export function storeColor(doc: DesignDocument): CSSProperties {
  let c = parseColor(resolveColor(doc, doc.theme.primaryColor))?.rgb;
  if (!c) return {};
  for (let i = 0; i < 30 && contrast(c, [255, 255, 255]) < 4.5; i++) c = c.map((v) => v * 0.92) as [number, number, number];
  const hex = `#${c.map((v) => Math.round(v).toString(16).padStart(2, "0")).join("")}`;
  return { "--ks-store": hex } as CSSProperties;
}

/** Renders one page of a design document. */
export function DesignRenderer({ doc: whole, pageId, lang, item, ...options }: DesignRendererProps) {
  const original = whole.components?.find((c) => c.id === pageId);
  const page = whole.pages.find((p) => p.id === pageId) ?? (original ? { id: original.id, name: original.name, path: "", rootId: original.rootId } : whole.pages[0]);
  // An item page shows one item (the one in its address; in the editor, the one being previewed or the first)
  let doc = whole;
  const col = page && "collection" in page && page.collection ? findCollection(whole, page.collection) : undefined;
  if (col && page) {
    const slugs = itemSlugs(col);
    const it = col.items.find((x) => slugs.get(x.id) === item || x.id === item) ?? col.items[0];
    if (it) doc = { ...whole, nodes: fillCard(whole.nodes, page.rootId, { values: itemValues(whole, col, it) }) };
  }
  if (!page) return null;
  const run = options.scripts !== false; // the page's own script tags (see RenderOptions.scripts)
  // A Contents block on the page: its headings get anchors to jump to
  if (!options.contents) {
    const toc = (() => { const find = (id: string): DesignNode | undefined => { const n = doc.nodes[id]; if (!n) return; if (n.type === "toc") return n; for (const c of n.children) { const f = find(c); if (f) return f; } }; return find(page.rootId); })();
    if (toc && toc.type === "toc") {
      const items = pageHeadings(doc, page.rootId, toc.props.depth === "h2h3");
      options = { ...options, contents: { items, ids: new Map(items.map((i) => [i.id, i.anchor])) } };
    }
  }
  if (options.imageSrcSet && !options.imageShare) {
    options = { ...options, imageShare: imageShares(doc, [page.rootId, ...shared(doc, page.id, "top"), ...shared(doc, page.id, "bottom")]) };
  }
  const fonts = designFontsHref(doc);
  return (
    <div data-ks-page="" id={doc.theme.contactButtons?.buttons.some((b) => b.kind === "top") ? "ks-top" : undefined} lang={lang} dir={lang && RTL_LANGUAGES.has(lang) ? "rtl" : undefined}
      style={{ fontFamily: safeFont(doc.theme.fontFamily), minHeight: "100%", ...PAGE_CONTAINER, ...storeColor(doc) }}>
      {fonts && <link rel="stylesheet" href={fonts} precedence="ks-fonts" />}
      <style>{responsiveCss(doc)}</style>
      {!options.editing && dismissKeys(doc).length > 0 && (
        <>
          <style>{dismissKeys(doc).map((k) => `html.ksd-${k} [data-ks-dismiss="${k}"]{display:none!important}`).join("")}</style>
          <div hidden data-ks-dismiss-keys={JSON.stringify(dismissKeys(doc))} />
          {run && <script dangerouslySetInnerHTML={{ __html: DISMISS_SCRIPT }} />}
        </>
      )}
      {!options.editing && scheduledNodes(withCopies(doc)).length > 0 && (
        <>
          <style>{scheduleCss(doc)}</style>
          <div hidden data-ks-when={scheduleJson(doc)} />
          {run && <script dangerouslySetInnerHTML={{ __html: SCHEDULE_SCRIPT }} />}
        </>
      )}
      {!options.editing && run && runningExperiments(doc).length > 0 && (
        <script data-ks-ab={JSON.stringify({
          to: options.abEndpoint ?? "", here: page.path,
          exps: runningExperiments(doc).map((e) => ({ id: safeId(e.id), goal: e.goal, page: e.goalPage })),
        })} dangerouslySetInnerHTML={{ __html: AB_SCRIPT }} />
      )}
      {!options.editing && doc.theme.loader === "bar" && <div className="ksl-bar" style={{ background: doc.theme.primaryColor }} aria-hidden />}
      {!options.editing && doc.theme.loader === "splash" && (
        <div className="ksl-splash" aria-hidden><span style={{ color: doc.theme.primaryColor }}>{doc.name}</span><i style={{ background: doc.theme.primaryColor }} /></div>
      )}
      {shared(doc, page.id, "top").map((id) => <SharedSection key={id} id={id} doc={doc} options={options} />)}
      <RenderNode id={page.rootId} doc={doc} {...options} />
      {shared(doc, page.id, "bottom").map((id) => <SharedSection key={id} id={id} doc={doc} options={options} />)}
      {hasContactButtons(doc) && (
        <>
          <style>{CONTACT_CSS}</style>
          <ContactButtons doc={doc} editing={options.editing} linkTo={options.linkTo} />
        </>
      )}
      {!options.editing && run && hasLightbox(doc) && <script dangerouslySetInnerHTML={{ __html: LIGHTBOX_SCRIPT }} />}
      {!options.editing && hasSearch(doc) && (
        <>
          <div hidden data-ks-search-index={searchIndexJson(doc, options.linkTo)} />
          {run && <script dangerouslySetInnerHTML={{ __html: SEARCH_SCRIPT }} />}
        </>
      )}
      {!options.editing && hasGated(doc) && (
        <>
          <div hidden data-ks-consent={options.consentKey ?? "ks-consent"} />
          {run && <script dangerouslySetInnerHTML={{ __html: GATE_SCRIPT }} />}
        </>
      )}
      {!options.editing && run && hasAutoPopups(doc) && <script dangerouslySetInnerHTML={{ __html: POPUP_SCRIPT }} />}
      {!options.editing && run && Object.values(doc.nodes).some((n) => n.type === "form") && <script dangerouslySetInnerHTML={{ __html: FORM_SCRIPT }} />}
      {!options.editing && run && hasWidgets(doc) && <script dangerouslySetInnerHTML={{ __html: WIDGETS_SCRIPT }} />}
      {!options.editing && hasMotion(doc) && (
        <>
          <div hidden data-ks-tilt={JSON.stringify(tiltIds(doc))} />
          {run && <script dangerouslySetInnerHTML={{ __html: MOTION_SCRIPT }} />}
        </>
      )}
      {!options.editing && options.audio !== false && <AudioPieces doc={doc} pageId={page.id} scripts={run} />}
    </div>
  );
}
