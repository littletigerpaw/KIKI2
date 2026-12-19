import type { CSSProperties, HTMLAttributes } from "react";
import { canCount, formatStatNumber, iconByName, mainLanguage, type ContentsItem, type CountdownNode, type DesignDocument, type DesignNode, type FaqNode, type SlideshowNode } from "@kiki-studio/schema";

type Extra = HTMLAttributes<HTMLElement>;

/** A photo filter's class ("ksfx ksfx-bw", plus "ksfx-live" when it fades away on hover), or "". */
export const filterClass = (filter: string | undefined, colorOnHover?: boolean) =>
  filter ? `ksfx ksfx-${filter.replace(/[^a-z]/g, "")}${colorOnHover ? " ksfx-live" : ""}` : "";

/** Each photo filter's CSS filter (the file is untouched). */
export const FILTER_VALUES: Record<string, string> = {
  bw: "grayscale(1)", sepia: "sepia(.65) contrast(1.05)", warm: "sepia(.28) saturate(1.3) hue-rotate(-8deg)", cool: "saturate(1.1) hue-rotate(14deg) brightness(1.03)",
  vivid: "saturate(1.5) contrast(1.08)", soft: "brightness(1.08) contrast(.9) saturate(.85)", dramatic: "contrast(1.35) brightness(.88) saturate(1.1)", fade: "contrast(.82) brightness(1.1) saturate(.65)",
};

/** Photo filters as classes; "live" ones fade back to the real colors when pointed at. */
export const FILTER_CSS = Object.entries(FILTER_VALUES).map(([k, v]) => `.ksfx-${k}{filter:${v}}`).join("")
  + ".ksfx-live{transition:filter .45s ease}@media (hover:hover){.ksfx-live:hover,.ksfx-live:focus-visible{filter:none}}";
const cls = (base: string, extra: Extra) => [base, extra.className].filter(Boolean).join(" ");
const okHref = (href: string | undefined) => (href && /^(https?:|mailto:|tel:|#|\/)/i.test(href.trim()) ? href.trim() : undefined);

/** Questions and answers that open when tapped (plain <details>, so no JavaScript is needed). */
export function Faq({ node, doc, extra, style, editing, searchData = true }: { node: FaqNode; doc: DesignDocument; extra: Extra; style: CSSProperties; editing: boolean; searchData?: boolean }) {
  const p = node.props;
  const items = p.items.filter((i) => i.q.trim());
  const ld = !editing && searchData && p.seo !== false && items.length > 0 && {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    mainEntity: items.map((i) => ({ "@type": "Question", name: i.q, acceptedAnswer: { "@type": "Answer", text: i.a } })),
  };
  return (
    <div {...extra} data-ks={node.id} className={cls(`ksq ksq-${p.look}`, extra)} style={{ "--ks-brand": doc.theme.primaryColor, ...style } as CSSProperties}>
      {items.map((item, i) => (
        <details key={i} className="ksq-item" open={(p.openFirst && i === 0) || undefined}>
          <summary><span>{item.q}</span><i aria-hidden /></summary>
          <div className="ksq-a">{item.a}</div>
        </details>
      ))}
      {ld && <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(ld).replace(/</g, "\\u003c") }} />}
    </div>
  );
}

/** Photos that slide: swipe or scroll (works without JavaScript), arrows and dots, optional autoplay. */
export function Slideshow({ node, doc, extra, style, linkTo, editing }: {
  node: SlideshowNode; doc: DesignDocument; extra: Extra; style: CSSProperties; linkTo?: (href: string) => string; editing: boolean;
}) {
  const p = node.props;
  const ratio = p.ratio.replace(":", " / ");
  const per = Math.max(1, Math.min(4, Math.round(p.perView ?? 1)));
  return (
    <div {...extra} data-ks={node.id} className={cls("kss", extra)} data-auto={!editing && p.autoplay > 0 ? Math.round(p.autoplay) : undefined}
      style={{ "--ks-brand": doc.theme.primaryColor, "--kss-per": per, ...style } as CSSProperties}>
      <div className="kss-track" tabIndex={0} role="region" aria-roledescription="carousel" aria-label="Slideshow">
        {p.slides.map((s, i) => {
          const href = okHref(s.href ? (linkTo ? linkTo(s.href) : s.href) : undefined);
          const img = <img src={s.src} alt={s.alt} loading={i === 0 ? undefined : "lazy"} draggable={false} style={{ aspectRatio: ratio }} />;
          return (
            <figure key={i} className="kss-slide" role="group" aria-roledescription="slide" aria-label={`${i + 1} of ${p.slides.length}`}>
              {href && !editing ? <a href={href}>{img}</a> : img}
              {s.caption && <figcaption>{s.caption}</figcaption>}
            </figure>
          );
        })}
      </div>
      {p.arrows && p.slides.length > per && (
        <>
          <button type="button" className="kss-prev" aria-label="Previous slide">‹</button>
          <button type="button" className="kss-next" aria-label="Next slide">›</button>
        </>
      )}
      {p.dots && p.slides.length > per && (
        <div className="kss-dots">
          {p.slides.map((_, i) => <button key={i} type="button" aria-label={`Go to slide ${i + 1}`} aria-current={i === 0 || undefined} />)}
        </div>
      )}
    </div>
  );
}

/** Black or white, whichever reads better on this color. */
function onColor(hex: string): string {
  const h = hex.replace("#", "");
  const [r, g, b] = [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16) || 0);
  return (0.299 * r! + 0.587 * g! + 0.114 * b!) / 255 > 0.6 ? "#111111" : "#ffffff";
}

const UNITS = [["d", "days"], ["h", "hours"], ["m", "minutes"], ["s", "seconds"]] as const;

/** The time left until `to`, in whole days, hours, minutes and seconds. */
export function timeLeft(to: string, now: number): Record<"d" | "h" | "m" | "s", number> | null {
  const end = Date.parse(to);
  if (!Number.isFinite(end) || end <= now) return null;
  let left = Math.floor((end - now) / 1000);
  const d = Math.floor(left / 86_400); left -= d * 86_400;
  const h = Math.floor(left / 3600); left -= h * 3600;
  const m = Math.floor(left / 60);
  return { d, h, m, s: left - m * 60 };
}

/** Counts down to a date. Published pages fill the numbers in the browser (so the page never shows stale time). */
export function Countdown({ node, doc, extra, style, editing }: { node: CountdownNode; doc: DesignDocument; extra: Extra; style: CSSProperties; editing: boolean }) {
  const p = node.props;
  const units = UNITS.filter(([u]) => u !== "s" || p.seconds);
  // In the editor, show the time left now; on the site, the script fills it in
  const left = editing ? timeLeft(p.to, Date.now()) : undefined;
  return (
    <div {...extra} data-ks={node.id} className={cls(`ksc ksc-${p.look}`, extra)} data-to={p.to} data-done={p.done}
      style={{ "--ks-brand": doc.theme.primaryColor, "--ksc-on": onColor(doc.theme.primaryColor), ...style } as CSSProperties}>
      {editing && left === null ? (
        <p className="ksc-done">{p.done}</p>
      ) : (
        <div className="ksc-units" role="timer" aria-label={p.label || "Countdown"}>
          {units.map(([u, name]) => (
            <span key={u} className="ksc-u"><b data-u={u}>{left ? String(left[u]).padStart(u === "d" ? 1 : 2, "0") : "–"}</b><small>{name}</small></span>
          ))}
        </div>
      )}
      {p.label && <p className="ksc-label">{p.label}</p>}
    </div>
  );
}

export const hasWidgets = (doc: DesignDocument) => Object.values(doc.nodes).some((n) => n.type === "share" || (n.type === "container" && !!n.props.slider) || (n.type === "video" && !!n.props.autoplay) || n.type === "slideshow" || n.type === "countdown" || n.type === "compare" || n.type === "stat" || (n.type === "table" && !!n.props.today));

type StepsNode = Extract<DesignNode, { type: "steps" }>;

/**
 * Steps: a numbered list (<ol>, so screen readers say "list, 3 items") with a mark per step and a line joining
 * them: side by side ("row", up to 4 across, then a new row) or down the page ("timeline", with each step's
 * label, such as a date, above its title). Rows become a timeline on phones.
 */
export function Steps({ node, doc, extra, style }: { node: StepsNode; doc: DesignDocument; extra: Extra; style: CSSProperties }) {
  const p = node.props;
  const items = p.items.filter((it) => it.title.trim() || it.text.trim());
  const across = Math.max(1, Math.min(4, items.length));
  const brand = doc.theme.primaryColor;
  return (
    <ol {...(extra as HTMLAttributes<HTMLOListElement>)} data-ks={node.id}
      className={cls(`ksst ksst-${p.look} ksst-${p.marker} ksst-c${across}${p.accent ? " ksst-accent" : ""}`, extra)}
      style={{ "--ks-brand": brand, "--ksst-on": onColor(brand), ...style } as CSSProperties}>
      {items.map((it, i) => (
        <li key={i}>
          <span className="ksst-m" aria-hidden>{p.marker === "number" ? i + 1 : ""}</span>
          <div className="ksst-body">
            {it.label && <small className="ksst-label">{it.label}</small>}
            {it.title && <strong className="ksst-title">{it.title}</strong>}
            {it.text && <p>{it.text}</p>}
          </div>
        </li>
      ))}
    </ol>
  );
}

type ShareNode = Extract<DesignNode, { type: "share" }>;
const SHARE: Record<string, [label: string, short: string, color: string]> = {
  native: ["Share…", "⇪", "#475569"], whatsapp: ["WhatsApp", "WA", "#25D366"], facebook: ["Facebook", "f", "#1877F2"], x: ["X", "X", "#111111"],
  linkedin: ["LinkedIn", "in", "#0A66C2"], pinterest: ["Pinterest", "P", "#E60023"], email: ["Email", "✉", "#475569"], copy: ["Copy link", "🔗", "#475569"],
};

/**
 * Share this page: each button is a plain link to the network's own share page (or email, or copying the link, or
 * the phone's Share menu). The page's address is only known on the visitor's device, so the widgets script fills it
 * in and shows the buttons; without scripts (and before) they stay hidden. In the editor they show, inert.
 */
export function Share({ node, doc, extra, style, editing }: { node: ShareNode; doc: DesignDocument; extra: Extra; style: CSSProperties; editing: boolean }) {
  const p = node.props;
  return (
    <div {...extra} data-ks={node.id} role="group" aria-label={p.label.trim() || "Share this page"} className={cls(`kssh${editing ? " kssh-on" : ""}`, extra)}
      style={{ "--ks-brand": doc.theme.primaryColor, ...style } as CSSProperties}>
      {p.label.trim() && <span className="kssh-label">{p.label}</span>}
      {p.targets.map((t) => {
        const [label, short, brand] = SHARE[t] ?? ["Share", "↗", doc.theme.primaryColor];
        const color = p.look === "brand" ? brand : doc.theme.primaryColor;
        const css: CSSProperties = p.look === "outline" ? { color, boxShadow: `inset 0 0 0 2px ${color}`, background: "transparent" } : { color: "#ffffff", background: color };
        const inner = <>{(p.shape === "circle" || short !== label) && <span aria-hidden>{short}</span>}{p.shape === "pill" && <span className="kssh-name">{label}</span>}</>;
        const common = { "data-share": t, title: label, "aria-label": p.shape === "pill" ? undefined : label, className: `kssh-b kssh-${p.shape}`, style: css };
        return t === "copy" || t === "native"
          ? <button key={t} type="button" {...common} hidden={t === "native" && !editing ? true : undefined}>{inner}</button>
          : <a key={t} {...common} target={t === "email" ? undefined : "_blank"} rel="noopener noreferrer">{inner}</a>;
      })}
      <span className="kssh-done" role="status" aria-live="polite" />
    </div>
  );
}

type TocNode = Extract<DesignNode, { type: "toc" }>;

/**
 * "On this page": links to the page's headings (a <nav> named by its title, so screen readers list it as a landmark),
 * numbered or not, sub-headings indented; a plain list, in a box, or side by side. Links don't move in the editor.
 */
export function Contents({ node, doc, extra, style, editing, items }: { node: TocNode; doc: DesignDocument; extra: Extra; style: CSSProperties; editing: boolean; items: ContentsItem[] }) {
  const p = node.props;
  const title = p.title.trim();
  const Tag = p.numbered ? "ol" : "ul";
  return (
    <nav {...extra} data-ks={node.id} aria-label={title || "On this page"} className={cls(`kstoc kstoc-${p.look}${p.numbered ? " kstoc-num" : ""}`, extra)}
      style={{ "--ks-brand": doc.theme.primaryColor, ...style } as CSSProperties}>
      {title && <p className="kstoc-title">{title}</p>}
      {items.length ? (
        <Tag role="list">
          {items.map((it) => (
            <li key={it.id} className={it.level === 3 ? "kstoc-sub" : undefined}>
              <a href={editing ? undefined : `#${it.anchor}`}>{it.text}</a>
            </li>
          ))}
        </Tag>
      ) : editing ? <p className="kstoc-empty">The page's headings (Heading 2) will be listed here.</p> : null}
    </nav>
  );
}

type IconNode = Extract<DesignNode, { type: "icon" }>;
const STROKE = { thin: 1.5, regular: 2, bold: 2.5 } as const;

/** A built-in line icon as inline SVG (no requests, crisp at any size), in currentColor. */
export function IconSvg({ name, size, weight = "regular" }: { name: string; size: number | string; weight?: keyof typeof STROKE }) {
  const icon = iconByName(name);
  if (!icon) return null;
  return (
    <svg xmlns="http://www.w3.org/2000/svg" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor"
      strokeWidth={STROKE[weight]} strokeLinecap="round" strokeLinejoin="round" aria-hidden focusable="false">
      {icon.shapes.map(([Tag, attrs], i) => <Tag key={i} {...attrs} />)}
    </svg>
  );
}

/**
 * The Icon block: the icon in the block's text color (or the site's main color), plain or on a soft circle or rounded
 * square. With words it's an image screen readers announce ("Free delivery"); without, it's decoration they skip.
 * A link makes it a link named by those words.
 */
export function Icon({ node, doc, extra, style, editing, linkTo }: { node: IconNode; doc: DesignDocument; extra: Extra; style: CSSProperties; editing: boolean; linkTo?: (href: string) => string }) {
  const p = node.props;
  const label = p.label?.trim();
  const href = !editing && p.href ? okHref(linkTo ? linkTo(p.href) : p.href) : undefined;
  const away = href && /^https?:/i.test(href);
  const size = Math.round(p.size);
  const box = p.shape === "none" ? size : Math.round(size * 1.9);
  const body = <IconSvg name={p.name} size={size} weight={p.weight} />;
  const props = {
    ...extra, "data-ks": node.id,
    className: cls(`ksic ksic-${p.shape}`, extra),
    style: { "--ks-brand": doc.theme.primaryColor, width: box, height: box, ...style } as CSSProperties,
  };
  if (href) return <a {...(props as HTMLAttributes<HTMLAnchorElement>)} href={href} aria-label={label || undefined} {...(away ? { target: "_blank", rel: "noopener" } : {})}>{body}</a>;
  return <span {...props} {...(label ? { role: "img", "aria-label": label } : { "aria-hidden": true })}>{body}</span>;
}

type PlansNode = Extract<DesignNode, { type: "plans" }>;

/**
 * Price plans: a list of cards (<ul>, so screen readers say "list, 3 items"), each with its name, price and how
 * often, a line about it, what's included (✓) and a button. The picked-out plan is in the site's color (filled, or
 * outlined) with its badge; the others line up beside it. Up to 4 across; one under another on phones.
 */
export function Plans({ node, doc, extra, style, editing, linkTo }: { node: PlansNode; doc: DesignDocument; extra: Extra; style: CSSProperties; editing: boolean; linkTo?: (href: string) => string }) {
  const p = node.props;
  const plans = p.plans.filter((pl) => pl.name.trim() || pl.price.trim());
  const brand = doc.theme.primaryColor;
  // The Monthly / Yearly switch: two radio buttons, and CSS (:has) shows the prices for the one that's on, so it
  // works with no JavaScript (exported sites too); the hidden side is display:none, so screen readers skip it
  const bill = p.billing && plans.some((pl) => pl.yearly?.price.trim()) ? p.billing : undefined;
  const price = (amount: string, period: string | undefined, side?: "m" | "y") => (
    <p className={`kspl-price${side ? ` kspl-${side}` : ""}`}><span className="kspl-amount">{amount}</span>{period && <span className="kspl-period"> {period}</span>}</p>
  );
  const vars = { "--ks-brand": brand, "--kspl-on": onColor(brand) } as CSSProperties;
  const list = (
    <ul {...(bill ? {} : (extra as HTMLAttributes<HTMLUListElement>))} data-ks={bill ? undefined : node.id} role="list"
      className={cls(`kspl kspl-${p.look} kspl-c${Math.max(1, Math.min(4, plans.length))}${p.badge.trim() && plans.some((pl) => pl.featured) ? " kspl-badged" : ""}`, bill ? {} : extra)}
      style={bill ? undefined : { ...vars, ...style }}>
      {plans.map((pl, i) => {
        const href = !editing && pl.button?.href ? okHref(linkTo ? linkTo(pl.button.href) : pl.button.href) : undefined;
        const away = href && /^https?:/i.test(href);
        const features = pl.features.filter((f) => f.trim());
        const year = pl.yearly?.price.trim() ? pl.yearly : undefined;
        return (
          <li key={i} className={pl.featured ? "kspl-pick" : undefined}>
            {pl.featured && p.badge.trim() && <span className="kspl-badge">{p.badge}</span>}
            <strong className="kspl-name">{pl.name}</strong>
            {bill ? <>{price(pl.price, pl.period, "m")}{price(year?.price ?? pl.price, year ? year.period : pl.period, "y")}</> : price(pl.price, pl.period)}
            {pl.blurb && <p className="kspl-blurb">{pl.blurb}</p>}
            {features.length > 0 && (
              <ul className="kspl-features" role="list">
                {features.map((f, j) => <li key={j}><span aria-hidden>✓</span>{f}</li>)}
              </ul>
            )}
            {pl.button?.label.trim() && (
              <a className="kspl-btn" href={href} {...(away ? { target: "_blank", rel: "noopener" } : {})}
                aria-label={pl.name.trim() && !pl.button.label.includes(pl.name) ? `${pl.button.label}: ${pl.name}` : undefined}>{pl.button.label}</a>
            )}
          </li>
        );
      })}
    </ul>
  );
  if (!bill) return list;
  const name = `kspl-${node.id}`;
  return (
    <div {...extra} data-ks={node.id} className={cls("kspl-wrap", extra)} style={{ ...vars, ...style }}>
      <fieldset className="kspl-toggle" role="radiogroup" aria-label={`${bill.month} or ${bill.year}`}>
        <label><input type="radio" name={name} className="kspl-t-m" defaultChecked={bill.start !== "year"} /><span>{bill.month}</span></label>
        <label><input type="radio" name={name} className="kspl-t-y" defaultChecked={bill.start === "year"} /><span>{bill.year}{bill.save?.trim() && <small className="kspl-save">{bill.save}</small>}</span></label>
      </fieldset>
      {list}
    </div>
  );
}

type LogosNode = Extract<DesignNode, { type: "logos" }>;

/**
 * A logo strip: logos at one height, grey until pointed at. "Scroll" slides them in a loop like Scrolling text
 * (two copies, the second hidden from screen readers; pauses on hover or focus; still for reduced motion and
 * in the editor, where they wrap in a row instead).
 */
export function Logos({ node, extra, style, editing, linkTo }: { node: LogosNode; extra: Extra; style: CSSProperties; editing: boolean; linkTo?: (href: string) => string }) {
  const p = node.props;
  const logos = p.logos.filter((l) => l.src.trim());
  const scroll = p.look === "scroll" && !editing && logos.length > 0;
  // Scrolling: each copy repeats the logos until it's wider than a big screen, so the loop never shows a gap
  const repeat = scroll ? Math.max(1, Math.ceil(1600 / Math.max(1, logos.length * (p.height * 3 + p.gap)))) : 1;
  const one = (dup: boolean) => Array.from({ length: repeat }, (_, r) => logos.map((l, i) => [l, i, dup || r > 0] as const)).flat().map(([l, i, copy], k) => {
    const img = <img src={l.src} alt={copy ? "" : l.alt} loading="lazy" draggable={false} />;
    const href = !editing && l.href ? okHref(linkTo ? linkTo(l.href) : l.href) : undefined;
    const away = href && /^https?:/i.test(href);
    return (
      <li key={k} className={copy && !dup ? "kslg-rep" : undefined} aria-hidden={copy && !dup ? true : undefined}>
        {href ? <a href={href} tabIndex={copy ? -1 : undefined} {...(away ? { target: "_blank", rel: "noopener" } : {})}>{img}</a> : img}
      </li>
    );
  });
  const seconds = Math.max(12, logos.length * 4);
  return (
    <div {...extra} data-ks={node.id} className={cls(`kslg${scroll ? " kslg-run" : ""}${p.grey ? " kslg-grey" : ""}`, extra)}
      style={{ "--kslg-h": `${Math.round(p.height)}px`, "--kslg-gap": `${Math.round(p.gap)}px`, "--kslg-dur": `${seconds}s`, width: "100%", ...style } as CSSProperties}>
      {scroll ? (
        <div className="kslg-track">
          <ul className="kslg-set">{one(false)}</ul>
          <ul className="kslg-set kslg-dup" aria-hidden>{one(true)}</ul>
        </div>
      ) : (
        <ul className="kslg-set kslg-row">{one(false)}</ul>
      )}
    </div>
  );
}

type QuoteNode = Extract<DesignNode, { type: "quote" }>;

/**
 * A testimonial: stars (read out as "5 out of 5 stars"), the words in the page language's quote marks, and who
 * said it, with their photo (decorative: the name says who). "Big" is one large centered quote.
 */
export function Quote({ node, doc, extra, style, srcSet }: { node: QuoteNode; doc: DesignDocument; extra: Extra; style: CSSProperties; srcSet?: (src: string) => string | undefined }) {
  const p = node.props;
  const stars = Math.max(0, Math.min(5, Math.round(p.stars)));
  const set = p.photo ? srcSet?.(p.photo) : undefined;
  return (
    <figure {...(extra as HTMLAttributes<HTMLElement>)} data-ks={node.id} className={cls(`ksqt ksqt-${p.look}`, extra)} style={{ "--ks-brand": doc.theme.primaryColor, ...style } as CSSProperties}>
      {p.look === "big" && <span className="ksqt-mark" aria-hidden>“</span>}
      {stars > 0 && (
        <div className="ksqt-stars" role="img" aria-label={`${stars} out of 5 stars`}>
          {"★".repeat(stars)}<span className="ksqt-off">{"★".repeat(5 - stars)}</span>
        </div>
      )}
      <blockquote><p>{p.quote}</p></blockquote>
      {(p.name || p.role || p.photo) && (
        <figcaption>
          {p.photo && <img src={p.photo} srcSet={set} sizes={set ? "56px" : undefined} alt="" loading="lazy" width={48} height={48} />}
          <span><strong>{p.name}</strong>{p.role && <small>{p.role}</small>}</span>
        </figcaption>
      )}
    </figure>
  );
}

type GalleryNode = Extract<DesignNode, { type: "gallery" }>;

/**
 * A photo gallery: an even grid (every photo cropped to one shape) or a masonry wall (each photo its own shape),
 * 2–5 columns, 2 on phones. Enlargeable photos open in the photo viewer (LIGHTBOX_SCRIPT), which goes through
 * the section's photos with arrows, swipes and the arrow keys. Smaller copies where the host has them.
 */
export function Gallery({ node, extra, style, editing, srcSet, share = 1 }: { node: GalleryNode; extra: Extra; style: CSSProperties; editing: boolean; srcSet?: (src: string) => string | undefined; share?: number }) {
  const p = node.props;
  const photos = p.photos.filter((ph) => ph.src.trim());
  const cols = Math.max(2, Math.min(5, p.columns));
  const vw = Math.max(10, Math.round((share * 100) / cols));
  const sizes = `(max-width: 640px) 50vw, ${node.style.maxWidth ? `min(${vw}vw, ${Math.round(node.style.maxWidth / cols)}px)` : `${vw}vw`}`;
  const grid = p.layout === "grid";
  return (
    <div {...extra} data-ks={node.id} className={cls(`ksgl ksgl-${p.layout} ksgl-c${cols}${p.captions === "hover" ? " ksgl-hover" : ""}`, extra)}
      style={{ "--ksgl-gap": `${Math.round(p.gap)}px`, "--ksgl-r": `${Math.round(p.radius)}px`, ...(grid ? { "--ksgl-ratio": p.ratio.replace(":", " / ") } : {}), width: "100%", ...style } as CSSProperties}>
      {photos.map((ph, i) => {
        const set = srcSet?.(ph.src);
        const words = ph.caption || ph.alt;
        const big = p.lightbox && !editing
          ? { "data-ks-zoom": ph.src, "data-ks-caption": words, role: "button", tabIndex: 0, "aria-label": `Enlarge photo${ph.alt ? `: ${ph.alt}` : ""}`, "aria-haspopup": "dialog" as const }
          : {};
        return (
          <figure key={i} className="ksgl-i">
            <img src={ph.src} srcSet={set} sizes={set ? sizes : undefined} alt={ph.alt} loading="lazy" draggable={false} className={filterClass(p.filter, p.colorOnHover) || undefined} {...big} />
            {p.captions !== "none" && ph.caption && <figcaption>{ph.caption}</figcaption>}
          </figure>
        );
      })}
    </div>
  );
}

type TickerNode = Extract<DesignNode, { type: "ticker" }>;
const SEPARATORS: Record<string, string> = { star: "✦", dot: "•", diamond: "◆", slash: "/", dash: "—", heart: "♥", none: "" };
const PACE = { slow: 0.42, normal: 0.26, fast: 0.15 } as const;

/**
 * Scrolling text: the words, repeated so one copy is wider than a screen, then that copy again, slid left by half
 * in a loop, so it never jumps. Pure CSS. Screen readers get the words once; the moving copies are hidden from
 * them. Hover or focus pauses it; people who turn off motion see the words still, wrapped; the editor shows it still.
 */
export function Ticker({ node, extra, style, editing }: { node: TickerNode; extra: Extra; style: CSSProperties; editing: boolean }) {
  const p = node.props;
  const items = p.items.filter((i) => i.trim());
  const sep = SEPARATORS[p.separator] ?? "";
  const chars = items.reduce((t, i) => t + i.length + 4, 0) || 1;
  const repeat = Math.max(1, Math.ceil(140 / chars));
  const size = typeof style.fontSize === "number" ? style.fontSize : 18;
  const seconds = Math.max(8, Math.round(chars * repeat * PACE[p.speed] * Math.max(0.6, size / 18)));
  const set = (dup: boolean) => (
    <div className={dup ? "kstk-set kstk-dup" : "kstk-set"}>
      {Array.from({ length: repeat }, (_, r) => items.map((t, i) => (
        <span key={`${r}-${i}`} className={r > 0 ? "kstk-i kstk-rep" : i === items.length - 1 ? "kstk-i kstk-end" : "kstk-i"}>{t}{sep && <i className="kstk-sep">{sep}</i>}</span>
      )))}
    </div>
  );
  const run = !editing && items.length > 0;
  return (
    <div {...extra} data-ks={node.id} className={cls(`kstk${run ? " kstk-run" : ""} kstk-${p.direction}${p.uppercase ? " kstk-up" : ""}`, extra)}
      tabIndex={run ? 0 : undefined} role={run ? "region" : undefined} aria-label={run ? "Scrolling text (hover or focus to pause)" : undefined}
      style={{ "--kstk-dur": `${seconds}s`, ...style } as CSSProperties}>
      <p className="kstk-sr">{items.join(" · ")}</p>
      <div className="kstk-track" aria-hidden>{set(false)}{set(true)}</div>
    </div>
  );
}

type ListNode = Extract<DesignNode, { type: "list" }>;
const MARKS: Record<string, string> = { check: "✓", dot: "•", arrow: "→", star: "★", heart: "♥", cross: "✕" };

/** A list with a mark before each line: a real <ul> (or <ol> for numbers), so screen readers say "list, 4 items". */
export function ListBlock({ node, doc, extra, style }: { node: ListNode; doc: DesignDocument; extra: Extra; style: CSSProperties }) {
  const p = node.props;
  const items = p.items.filter((i) => i.trim());
  const Tag = p.marker === "number" ? "ol" : "ul";
  const mark = (i: number) => (p.marker === "number" ? String(i + 1) : p.marker === "custom" ? p.custom || "•" : MARKS[p.marker] ?? "•");
  const brand = doc.theme.primaryColor;
  return (
    <Tag {...(extra as HTMLAttributes<HTMLUListElement>)} data-ks={node.id} role="list"
      className={cls(`ksli ksli-${p.spacing}${p.circle ? " ksli-circle" : ""}${p.accent ? " ksli-accent" : ""}`, extra)}
      style={{ "--ks-brand": brand, "--ksli-on": onColor(brand), "--ksli-cols": Math.max(1, Math.min(3, p.columns)), ...style } as CSSProperties}>
      {items.map((t, i) => (
        <li key={i}><span className={p.marker === "custom" ? "ksli-m ksli-e" : p.marker === "icon" ? "ksli-m ksli-i" : "ksli-m"} aria-hidden>{p.marker === "icon" && p.lineIcon ? <IconSvg name={p.lineIcon} size="1.05em" /> : mark(i)}</span><span className="ksli-t">{t}</span></li>
      ))}
    </Tag>
  );
}

type StatNode = Extract<DesignNode, { type: "stat" }>;

/**
 * A number with words under it. The page holds the real number (search engines, screen readers and no-JavaScript
 * visitors get it); the widgets script writes it in the page's language and counts up to it once it's in view.
 * An invisible copy of the final number keeps its width, so nothing moves while it counts.
 */
export function Stat({ node, doc, extra, style, editing }: { node: StatNode; doc: DesignDocument; extra: Extra; style: CSSProperties; editing: boolean }) {
  const p = node.props;
  const num = formatStatNumber(p.value, p.decimals, mainLanguage(doc));
  const count = !editing && p.countUp && canCount(p);
  return (
    <div {...extra} data-ks={node.id} className={cls(`ksn ksn-${p.look} ksn-${p.size}`, extra)} style={{ "--ks-brand": doc.theme.primaryColor, ...style } as CSSProperties}>
      <p className="ksn-n" style={p.accent ? { color: doc.theme.primaryColor } : undefined}>
        <span className="ksn-sr">{`${p.prefix ?? ""}${num}${p.suffix ?? ""}`}</span>
        <span aria-hidden>
          {p.prefix}
          <span className="ksn-box">
            <span className="ksn-g">{num}</span>
            <span className="ksn-v" data-to={editing ? undefined : p.value} data-dec={editing ? undefined : p.decimals} data-count={count ? "" : undefined}>{num}</span>
          </span>
          {p.suffix}
        </span>
      </p>
      {p.look === "line" && <div className="ksn-bar" aria-hidden><i /></div>}
      {p.label && <p className="ksn-t">{p.label}</p>}
    </div>
  );
}

type CompareNode = Extract<DesignNode, { type: "compare" }>;

/**
 * Before and after: the after photo, the before photo on top cut at the handle (--ksba), and an invisible slider
 * over both (drag anywhere, or arrow keys), which the widgets script turns into the handle's position. Without
 * JavaScript it stays where it starts.
 */
export function Compare({ node, extra, style, editing, srcSet, sizes }: { node: CompareNode; extra: Extra; style: CSSProperties; editing: boolean; srcSet?: (src: string) => string | undefined; sizes?: string }) {
  const p = node.props;
  const at = Math.max(0, Math.min(100, Math.round(p.start)));
  const img = (src: string, alt: string, cls?: string) => (
    <img className={cls} src={src} srcSet={srcSet?.(src)} sizes={srcSet?.(src) ? sizes : undefined} alt={alt} loading="lazy" draggable={false} />
  );
  return (
    <div {...extra} data-ks={node.id} className={cls("ksba", extra)}
      style={{ "--ksba": `${at}%`, aspectRatio: p.ratio.replace(":", " / "), ...style } as CSSProperties}>
      {img(p.after, p.afterAlt)}
      {img(p.before, p.beforeAlt, "ksba-b")}
      {p.beforeLabel && <span className="ksba-t ksba-tb" aria-hidden>{p.beforeLabel}</span>}
      {p.afterLabel && <span className="ksba-t ksba-ta" aria-hidden>{p.afterLabel}</span>}
      {!editing && (
        <input type="range" className="ksba-r" min={0} max={100} defaultValue={at}
          aria-label={`${p.beforeLabel || "Before"} and ${p.afterLabel || "after"}: slide to compare`} />
      )}
      <span className="ksba-line" aria-hidden><i>‹ ›</i></span>
    </div>
  );
}

type TableNode = Extract<DesignNode, { type: "table" }>;

/** A table: header row and/or first column as headers, scrolls sideways on narrow screens instead of squashing. */
export function Table({ node, doc, extra, style }: { node: TableNode; doc: DesignDocument; extra: Extra; style: CSSProperties }) {
  const p = node.props;
  const cols = Math.max(1, ...p.rows.map((r) => r.length));
  const full = (r: string[]) => [...r, ...Array(cols - r.length).fill("")] as string[];
  const [head, ...body] = p.headerRow && p.rows.length > 1 ? [p.rows[0]!, ...p.rows.slice(1)] : [null, ...p.rows];
  const cell = (text: string, j: number, rowHead: boolean) => {
    const last = p.alignLast && j === cols - 1 && cols > 1;
    const className = last ? "kstb-r" : undefined;
    return rowHead && j === 0 ? <th key={j} className={className} scope="row">{text}</th> : <td key={j} className={className}>{text}</td>;
  };
  return (
    <div {...extra} data-ks={node.id} className={cls(`kstb kstb-${p.look}`, extra)} data-today={p.today ? "" : undefined}
      style={{ "--ks-brand": doc.theme.primaryColor, width: "100%", ...style } as CSSProperties}>
      <div className="kstb-scroll">
        <table>
          {p.caption && <caption className={p.showCaption ? undefined : "kstb-sr"}>{p.caption}</caption>}
          {head && (
            <thead><tr>{full(head).map((t, j) => <th key={j} scope="col" className={p.alignLast && j === cols - 1 && cols > 1 ? "kstb-r" : undefined}>{t}</th>)}</tr></thead>
          )}
          <tbody>
            {(body as string[][]).map((r: string[], i: number) => <tr key={i}>{full(r).map((t, j) => cell(t, j, !!p.headerCol))}</tr>)}
          </tbody>
        </table>
      </div>
    </div>
  );
}

/** Slideshows (arrows, dots, autoplay that pauses while someone is looking) and countdowns. Safe to run more than once. */
export const WIDGETS_SCRIPT = `(function(){if(window.__ksWidgets)return;window.__ksWidgets=1;
var still=window.matchMedia&&matchMedia("(prefers-reduced-motion: reduce)").matches;
function step(t){var s=t.querySelector(".kss-slide");return s?s.getBoundingClientRect().width:t.clientWidth}
function go(box,dir,to){var t=box.querySelector(".kss-track");if(!t)return;var w=step(t),max=t.scrollWidth-t.clientWidth-2;
var x=to!=null?to*w:t.scrollLeft+dir*w;if(dir>0&&t.scrollLeft>=max)x=0;else if(dir<0&&t.scrollLeft<=2)x=t.scrollWidth;
t.scrollTo({left:x,behavior:still?"auto":"smooth"});box.__ksLast=Date.now()}
function slEdge(w){var t=w.querySelector(".kssl");if(!t)return;var p=w.querySelector(".kssl-prev"),n=w.querySelector(".kssl-next"),max=t.scrollWidth-t.clientWidth-2;
if(p)p.disabled=t.scrollLeft<=2;if(n)n.disabled=t.scrollLeft>=max}
document.addEventListener("click",function(e){var a=e.target.closest&&e.target.closest("[data-kssl]");if(!a)return;var w=a.closest(".kssl-wrap"),t=w&&w.querySelector(".kssl");if(!t)return;
var c=t.querySelector(":scope>[data-ks]"),gap=parseFloat(getComputedStyle(t).columnGap)||0,by=c?c.getBoundingClientRect().width+gap:t.clientWidth;
t.scrollBy({left:+a.getAttribute("data-kssl")*by,behavior:still?"auto":"smooth"})});
document.addEventListener("scroll",function(e){var t=e.target;if(t.classList&&t.classList.contains("kssl")&&t.parentNode.classList.contains("kssl-wrap"))slEdge(t.parentNode)},true);
function vSet(v,play){var b=v.parentNode.querySelector("[data-ksv-toggle]");if(play){var r=v.play();if(r&&r.catch)r.catch(function(){})}else v.pause();
if(b){b.textContent=play?"❚❚":"▶";b.setAttribute("aria-label",play?"Pause the video":"Play the video")}}
document.addEventListener("click",function(e){var b=e.target.closest&&e.target.closest("[data-ksv-toggle]");if(!b)return;var v=b.parentNode.querySelector("video");if(v)vSet(v,v.paused)});
function vStill(){if(still)document.querySelectorAll("video[data-ksv-auto]").forEach(function(v){if(!v.__ksStill){v.__ksStill=1;vSet(v,false)}})}
function shareInit(){document.querySelectorAll(".kssh:not([data-ks-ready])").forEach(function(g){g.setAttribute("data-ks-ready","1");var u=encodeURIComponent(location.href.split("#")[0]),t=encodeURIComponent(document.title||"");
var links={whatsapp:"https://wa.me/?text="+t+"%20"+u,facebook:"https://www.facebook.com/sharer/sharer.php?u="+u,x:"https://twitter.com/intent/tweet?url="+u+"&text="+t,
linkedin:"https://www.linkedin.com/sharing/share-offsite/?url="+u,pinterest:"https://pinterest.com/pin/create/button/?url="+u+"&description="+t,email:"mailto:?subject="+t+"&body="+u};
g.querySelectorAll("a[data-share]").forEach(function(a){var k=a.getAttribute("data-share");if(links[k])a.href=links[k]});
var n=g.querySelector('[data-share="native"]');if(n&&navigator.share)n.hidden=false;g.classList.add("kssh-on")})}
document.addEventListener("click",function(e){var b=e.target.closest&&e.target.closest("button[data-share]");if(!b||!b.closest(".kssh[data-ks-ready]"))return;var g=b.closest(".kssh"),st=g.querySelector(".kssh-done"),url=location.href.split("#")[0];
if(b.getAttribute("data-share")==="native"){navigator.share({title:document.title,url:url}).catch(function(){})}
else{(navigator.clipboard?navigator.clipboard.writeText(url):Promise.reject()).then(function(){st.textContent="Link copied"},function(){st.textContent=url});setTimeout(function(){st.textContent=""},3000)}});
function slAll(){vStill();shareInit();document.querySelectorAll(".kssl-wrap").forEach(slEdge)}if(document.readyState==="loading")document.addEventListener("DOMContentLoaded",slAll);else slAll();window.addEventListener("resize",slAll);
document.addEventListener("click",function(e){var b=e.target.closest&&e.target.closest(".kss-prev,.kss-next,.kss-dots button");if(!b)return;
var box=b.closest(".kss");if(b.classList.contains("kss-prev"))go(box,-1);else if(b.classList.contains("kss-next"))go(box,1);
else go(box,0,[].indexOf.call(b.parentNode.children,b))});
document.addEventListener("scroll",function(e){var t=e.target;if(!t.classList||!t.classList.contains("kss-track"))return;
var box=t.parentNode,i=Math.round(t.scrollLeft/step(t)),d=box.querySelectorAll(".kss-dots button");
d.forEach(function(x,j){if(j===i)x.setAttribute("aria-current","true");else x.removeAttribute("aria-current")})},true);
["pointerdown","focusin","mouseenter"].forEach(function(n){document.addEventListener(n,function(e){var b=e.target.closest&&e.target.closest(".kss");if(b)b.__ksHold=Date.now()},true)});
function pad(n,u){return u==="d"?String(n):String(n).padStart(2,"0")}
function tick(){var now=Date.now();slAll();
if(!still)document.querySelectorAll(".kss[data-auto]").forEach(function(box){var every=+box.getAttribute("data-auto")*1000;
if(!every||box.matches(":hover")||(box.__ksHold&&now-box.__ksHold<8000))return;if(!box.__ksLast)box.__ksLast=now;if(now-box.__ksLast>=every)go(box,1)});
document.querySelectorAll(".ksc[data-to]").forEach(function(c){var end=Date.parse(c.getAttribute("data-to")),left=Math.floor((end-now)/1000);
if(!(left>0)){var u=c.querySelector(".ksc-units");if(u){var p=document.createElement("p");p.className="ksc-done";p.textContent=c.getAttribute("data-done")||"";u.replaceWith(p)}c.removeAttribute("data-to");return}
var v={d:Math.floor(left/86400),h:Math.floor(left%86400/3600),m:Math.floor(left%3600/60),s:left%60};
c.querySelectorAll("[data-u]").forEach(function(b){b.textContent=pad(v[b.getAttribute("data-u")],b.getAttribute("data-u"))})})}
tick();setInterval(tick,1000);
document.addEventListener("input",function(e){var r=e.target;if(!r.classList||!r.classList.contains("ksba-r"))return;r.parentNode.style.setProperty("--ksba",r.value+"%")});
function today(){var langs=[document.documentElement.lang||"en","en"],d=new Date(),wd=d.getDay(),names=[];
langs.forEach(function(l){for(var i=0;i<7;i++){var t=new Date(2024,0,7+i);try{["long","short"].forEach(function(f){names.push([new Intl.DateTimeFormat(l,{weekday:f}).format(t).toLowerCase().replace(/\\.$/,""),i])})}catch(e){}}});
names.sort(function(a,b){return b[0].length-a[0].length});
function days(text){var t=text.toLowerCase(),out=[],at=0;while(at<t.length){var hit=null;for(var k=0;k<names.length;k++){if(names[k][0]&&t.substr(at,names[k][0].length)===names[k][0]){hit=names[k];break}}
if(hit){out.push(hit[1]);at+=hit[0].length}else at++}return out}
document.querySelectorAll(".kstb[data-today] tr").forEach(function(tr){var c=tr.cells[0];if(!c||tr.parentNode.tagName==="THEAD")return;
var ds=days(c.textContent||""),on=false;if(ds.length===1)on=ds[0]===wd;else if(ds.length>=2&&/[-–—]|\\bto\\b|bis|à|a /i.test(c.textContent)){var a=ds[0],b=ds[1];on=a<=b?wd>=a&&wd<=b:wd>=a||wd<=b}else on=ds.indexOf(wd)>=0;
if(on){tr.classList.add("kstb-today");tr.setAttribute("aria-current","date")}else{tr.classList.remove("kstb-today");tr.removeAttribute("aria-current")}})}
today();setInterval(today,600000);
function lang(el){var l=el.closest("[lang]");return(l&&l.getAttribute("lang"))||"en"}
function fmt(el,v){var d=+el.getAttribute("data-dec")||0;try{return new Intl.NumberFormat(lang(el),{minimumFractionDigits:d,maximumFractionDigits:d}).format(v)}catch(e){return v.toFixed(d)}}
function done(el){var to=+el.getAttribute("data-to");el.textContent=fmt(el,to);var g=el.previousSibling;if(g)g.textContent=el.textContent}
function count(el){var to=+el.getAttribute("data-to"),t0=null,ms=Math.min(2200,1200+String(Math.round(Math.abs(to))).length*120);
function f(t){if(t0===null)t0=t;var k=Math.min(1,(t-t0)/ms),e=1-Math.pow(1-k,3);if(k<1){el.textContent=fmt(el,to*e);requestAnimationFrame(f)}else done(el)}requestAnimationFrame(f)}
var nio="IntersectionObserver" in window&&!still?new IntersectionObserver(function(es){es.forEach(function(e){if(e.isIntersecting){nio.unobserve(e.target);count(e.target)}})},{threshold:.6}):null;
function numbers(){document.querySelectorAll(".ksn-v[data-to]:not([data-ksn])").forEach(function(el){el.setAttribute("data-ksn","");done(el);
if(nio&&el.hasAttribute("data-count")){el.textContent=fmt(el,0);nio.observe(el)}})}
numbers();setInterval(numbers,1000)})();`;

export const WIDGET_CSS = `.kssh{display:none;flex-wrap:wrap;align-items:center;gap:10px}.kssh-on{display:flex}.kssh-label{font-weight:700;margin-inline-end:4px}
.kssh-b{display:inline-flex;align-items:center;justify-content:center;gap:8px;height:44px;border:0;border-radius:999px;font-weight:700;font-size:14px;line-height:1;font-family:inherit;text-decoration:none;cursor:pointer;transition:transform .15s,filter .15s}
.kssh-circle{width:44px;font-size:15px}.kssh-pill{padding:0 16px}.kssh-b:hover{transform:translateY(-1px);filter:brightness(1.08)}.kssh-b:focus-visible{outline:3px solid currentColor;outline-offset:2px}
.kssh-b[hidden]{display:none}.kssh-done{font-size:13px;font-weight:600;opacity:.8}
.kstoc{width:100%}.kstoc-title{margin:0 0 10px;font-weight:700;font-size:13px;letter-spacing:.08em;text-transform:uppercase;opacity:.7}
.kstoc ul,.kstoc ol{margin:0;padding:0;list-style:none;display:flex;flex-direction:column;gap:6px;counter-reset:kstoc}.kstoc li{margin:0}
.kstoc a{color:inherit;text-decoration:none;display:inline-block;padding:3px 0;border-bottom:1px solid transparent}.kstoc a[href]:hover{color:var(--ks-brand);border-bottom-color:currentColor}
.kstoc a:focus-visible{outline:2px solid var(--ks-brand);outline-offset:2px;border-radius:3px}.kstoc-sub{padding-inline-start:18px;font-size:.94em;opacity:.85}
.kstoc-num li:not(.kstoc-sub){counter-increment:kstoc}.kstoc-num li:not(.kstoc-sub)::before{content:counter(kstoc) ".";font-weight:700;color:var(--ks-brand);margin-inline-end:8px;font-variant-numeric:tabular-nums}
.kstoc-box{padding:20px 24px;border-radius:14px;border:1px solid color-mix(in srgb,currentColor 14%,transparent);background:color-mix(in srgb,currentColor 4%,transparent)}
.kstoc-row ul,.kstoc-row ol{flex-direction:row;flex-wrap:wrap;gap:8px}.kstoc-row .kstoc-sub{display:none}
.kstoc-row a{padding:8px 16px;border-radius:999px;border:1px solid color-mix(in srgb,currentColor 20%,transparent)}.kstoc-row a[href]:hover{border-color:var(--ks-brand)}
.kstoc-empty{margin:0;opacity:.6;font-size:14px}
.ksv-toggle{position:absolute;right:10px;bottom:10px;z-index:2;width:38px;height:38px;border-radius:999px;border:0;cursor:pointer;background:rgba(0,0,0,.55);color:#fff;font:700 12px/1 system-ui,sans-serif;letter-spacing:-1px}
.ksv-toggle:hover,.ksv-toggle:focus-visible{background:rgba(0,0,0,.8)}.ksv-toggle:focus-visible{outline:3px solid #fff;outline-offset:2px}
.kssl{flex-wrap:nowrap!important;overflow-x:auto;overscroll-behavior-x:contain;scroll-snap-type:x mandatory;scroll-behavior:smooth;scrollbar-width:thin;align-items:stretch}
.kssl>[data-ks]{box-sizing:border-box;flex:0 0 calc((100% - (var(--kssl-n) - 1) * var(--kssl-gap)) / var(--kssl-n))!important;min-width:0!important;max-width:none!important;scroll-snap-align:start}
.kssl:focus-visible{outline:3px solid var(--ks-store,currentColor);outline-offset:4px}
.kssl-go{position:absolute;top:50%;transform:translateY(-50%);z-index:3;width:44px;height:44px;border-radius:999px;border:0;cursor:pointer;display:flex;align-items:center;justify-content:center;
font:600 28px/1 system-ui,sans-serif;padding-bottom:4px;background:rgba(255,255,255,.95);color:#111;box-shadow:0 4px 14px rgba(0,0,0,.18);transition:opacity .2s}
.kssl-prev{left:-6px}.kssl-next{right:-6px}.kssl-go:disabled{opacity:0;pointer-events:none}.kssl-go:focus-visible{outline:3px solid #111;outline-offset:2px}
@media (prefers-reduced-motion:reduce){.kssl{scroll-behavior:auto}}@container ks (max-width:640px){.kssl-go{display:none}}
.ksic{display:inline-flex;align-items:center;justify-content:center;flex:none;color:var(--ks-brand);text-decoration:none;max-width:100%}
.ksic svg{display:block}.ksic-circle,.ksic-square{background:color-mix(in srgb,currentColor 13%,transparent)}.ksic-circle{border-radius:50%}.ksic-square{border-radius:22%}
a.ksic{transition:transform .15s}a.ksic:hover{transform:translateY(-2px)}a.ksic:focus-visible{outline:3px solid currentColor;outline-offset:3px}
.kspl{list-style:none;margin:0;padding:0;width:100%;display:grid;gap:24px;align-items:stretch}
.kspl-c1{grid-template-columns:minmax(0,420px);justify-content:center}.kspl-c2{grid-template-columns:repeat(2,minmax(0,1fr))}.kspl-c3{grid-template-columns:repeat(3,minmax(0,1fr))}.kspl-c4{grid-template-columns:repeat(4,minmax(0,1fr))}
.kspl>li{position:relative;display:flex;flex-direction:column;gap:12px;margin:0;padding:32px 28px;border-radius:18px;background:color-mix(in srgb,currentColor 5%,transparent);border:1px solid color-mix(in srgb,currentColor 12%,transparent);min-width:0}
.kspl-badged{padding-top:14px}.kspl-outline>li{background:transparent}
.kspl-cards>li.kspl-pick{background:var(--ks-brand);color:var(--kspl-on,#fff);border-color:transparent;box-shadow:0 18px 40px -18px color-mix(in srgb,var(--ks-brand) 70%,transparent)}
.kspl-outline>li.kspl-pick{border:2px solid var(--ks-brand)}
.kspl-badge{position:absolute;top:0;left:50%;transform:translate(-50%,-50%);white-space:nowrap;padding:5px 14px;border-radius:999px;font-size:12px;font-weight:700;letter-spacing:.04em;text-transform:uppercase;background:var(--ks-brand);color:var(--kspl-on,#fff)}
.kspl-cards .kspl-pick .kspl-badge{background:var(--kspl-on,#fff);color:var(--ks-brand)}
.kspl-name{font-size:18px;line-height:1.3}.kspl-price{margin:0;display:flex;align-items:baseline;flex-wrap:wrap;gap:4px}.kspl-amount{font-size:44px;font-weight:800;line-height:1.1;letter-spacing:-.02em}.kspl-period{opacity:.7;font-size:15px}
.kspl-blurb{margin:0;opacity:.8;line-height:1.55;white-space:pre-line}
.kspl-features{list-style:none;margin:4px 0 8px;padding:0;display:flex;flex-direction:column;gap:9px}.kspl-features li{display:flex;gap:.6em;align-items:flex-start;line-height:1.45;margin:0;overflow-wrap:anywhere}.kspl-features span{flex:none;font-weight:700;color:var(--ks-brand)}.kspl-cards .kspl-pick .kspl-features span{color:inherit}
.kspl-btn{margin-top:auto;display:block;text-align:center;padding:13px 20px;border-radius:12px;font-weight:700;text-decoration:none;color:var(--ks-brand);border:2px solid var(--ks-brand);transition:filter .15s,transform .15s}
.kspl-pick .kspl-btn{background:var(--ks-brand);color:var(--kspl-on,#fff)}.kspl-cards .kspl-pick .kspl-btn{background:var(--kspl-on,#fff);color:var(--ks-brand);border-color:var(--kspl-on,#fff)}
a.kspl-btn[href]:hover{filter:brightness(1.08);transform:translateY(-1px)}a.kspl-btn:focus-visible{outline:3px solid currentColor;outline-offset:3px}
.kspl-wrap{display:flex;flex-direction:column;align-items:center;gap:28px;width:100%}
.kspl-toggle{display:inline-flex;gap:4px;margin:0;padding:4px;border:0;border-radius:999px;background:color-mix(in srgb,currentColor 8%,transparent);min-inline-size:0}
.kspl-toggle label{position:relative;cursor:pointer}.kspl-toggle input{position:absolute;opacity:0;width:1px;height:1px;margin:0}
.kspl-toggle span{display:inline-flex;align-items:center;gap:8px;padding:9px 20px;border-radius:999px;font-weight:600;font-size:15px;transition:background .15s,color .15s}
.kspl-toggle input:checked+span{background:var(--ks-brand);color:var(--kspl-on,#fff)}.kspl-toggle input:focus-visible+span{outline:3px solid var(--ks-brand);outline-offset:2px}
.kspl-save{font-size:11px;font-weight:700;padding:3px 8px;border-radius:999px;background:color-mix(in srgb,var(--ks-brand) 16%,transparent);color:inherit;letter-spacing:.02em}.kspl-toggle input:checked+span .kspl-save{background:color-mix(in srgb,var(--kspl-on,#fff) 22%,transparent)}
.kspl-wrap .kspl-y{display:none}.kspl-wrap:has(.kspl-t-y:checked) .kspl-y{display:flex}.kspl-wrap:has(.kspl-t-y:checked) .kspl-m{display:none}
@container ks (max-width:900px){.kspl-c4{grid-template-columns:repeat(2,minmax(0,1fr))}.kspl-c3{gap:16px}.kspl-c3>li{padding:28px 20px}.kspl-c3 .kspl-amount{font-size:36px}}
@container ks (max-width:680px){.kspl{grid-template-columns:minmax(0,440px)!important;justify-content:center;gap:28px}}
.ksst{list-style:none;margin:0;padding:0;width:100%;--ksst-line:color-mix(in srgb,currentColor 20%,transparent);--ksst-m:color-mix(in srgb,currentColor 12%,transparent)}
.ksst-accent{--ksst-line:color-mix(in srgb,var(--ks-brand) 45%,transparent);--ksst-m:var(--ks-brand)}
.ksst li{position:relative;margin:0}.ksst-m{display:flex;align-items:center;justify-content:center;flex:none;width:40px;height:40px;border-radius:50%;font-weight:700;font-size:17px;background:var(--ksst-m);position:relative;z-index:1}
.ksst-accent.ksst-number .ksst-m{color:var(--ksst-on,#fff)}
.ksst-dot .ksst-m{background:transparent}.ksst-dot .ksst-m::after{content:"";width:16px;height:16px;border-radius:50%;background:var(--ksst-m);box-shadow:0 0 0 5px color-mix(in srgb,var(--ksst-m) 20%,transparent)}
.ksst-body{display:flex;flex-direction:column;gap:6px;min-width:0}.ksst-title{font-size:18px;line-height:1.35}.ksst-body p{margin:0;opacity:.8;line-height:1.6;white-space:pre-line}
.ksst-label{font-size:13px;font-weight:700;letter-spacing:.06em;text-transform:uppercase;opacity:.7}.ksst-accent .ksst-label{color:var(--ks-brand);opacity:1}
.ksst-row{display:grid;gap:36px 28px}.ksst-row.ksst-c1{grid-template-columns:1fr}.ksst-row.ksst-c2{grid-template-columns:repeat(2,minmax(0,1fr))}.ksst-row.ksst-c3{grid-template-columns:repeat(3,minmax(0,1fr))}.ksst-row.ksst-c4{grid-template-columns:repeat(4,minmax(0,1fr))}
.ksst-row li{display:flex;flex-direction:column;align-items:center;text-align:center;gap:16px}
.ksst-row li::after{content:"";position:absolute;top:19px;inset-inline-start:calc(50% + 28px);width:calc(100% - 56px + 28px);height:2px;background:var(--ksst-line)}
.ksst-row li:last-child::after,.ksst-c2 li:nth-child(2n)::after,.ksst-c3 li:nth-child(3n)::after,.ksst-c4 li:nth-child(4n)::after{display:none}
.ksst-timeline{display:flex;flex-direction:column;gap:32px;max-width:720px}
.ksst-timeline li{display:flex;gap:20px;align-items:flex-start}
.ksst-timeline li::after{content:"";position:absolute;inset-inline-start:19px;top:48px;bottom:-24px;width:2px;background:var(--ksst-line)}.ksst-timeline li:last-child::after{display:none}
.ksst-timeline .ksst-body{padding-top:8px}
@container ks (max-width:640px){.ksst-row{display:flex;flex-direction:column;gap:28px}.ksst-row li{flex-direction:row;align-items:flex-start;text-align:left;gap:16px}.ksst-row li::after{display:block!important;inset-inline-start:19px;top:48px;bottom:-20px;width:2px;height:auto}.ksst-row li:last-child::after{display:none!important}.ksst-row .ksst-body{padding-top:8px}}
.kslg{--kslg-h:40px;--kslg-gap:48px;min-width:0}
.kslg-set{list-style:none;margin:0;padding:0;display:flex;align-items:center;gap:var(--kslg-gap)}.kslg-set li{margin:0;flex:none}
.kslg-row{flex-wrap:wrap;justify-content:center;row-gap:calc(var(--kslg-gap) / 2)}
.kslg img{display:block;height:var(--kslg-h);width:auto;max-width:min(240px,40vw);object-fit:contain;margin:0}
.kslg a{display:block;border-radius:6px}.kslg a:focus-visible{outline:2px solid currentColor;outline-offset:4px}
.kslg-grey img{filter:grayscale(1);opacity:.65;transition:filter .25s ease,opacity .25s ease}
.kslg-grey li:hover img,.kslg-grey a:focus-visible img{filter:none;opacity:1}
.kslg-run{overflow:hidden;-webkit-mask-image:linear-gradient(90deg,transparent,#000 8%,#000 92%,transparent);mask-image:linear-gradient(90deg,transparent,#000 8%,#000 92%,transparent)}
.kslg-track{display:flex;width:max-content;gap:var(--kslg-gap);animation:kslg var(--kslg-dur,30s) linear infinite}
.kslg-run:hover .kslg-track,.kslg-run:focus-within .kslg-track{animation-play-state:paused}
@keyframes kslg{to{transform:translateX(calc(-50% - var(--kslg-gap) / 2))}}
@media (prefers-reduced-motion:reduce){.kslg-track{animation:none;width:auto;justify-content:center}.kslg-run{-webkit-mask-image:none;mask-image:none}.kslg-dup,.kslg-rep{display:none!important}.kslg-run .kslg-set{flex-wrap:wrap;justify-content:center}}
@container ks (max-width:640px){.kslg{--kslg-gap:28px}.kslg img{height:calc(var(--kslg-h) * .8)}}
.ksqt{margin:0;display:flex;flex-direction:column;gap:14px;min-width:0;quotes:auto}
.ksqt-card{background:color-mix(in srgb,currentColor 5%,transparent);border-radius:16px;padding:28px}
.ksqt-stars{color:#f5a623;font-size:18px;letter-spacing:2px;line-height:1}.ksqt-off{opacity:.25;color:currentColor}
.ksqt blockquote{margin:0}.ksqt blockquote p{margin:0;font-size:18px;line-height:1.6;white-space:pre-line}
.ksqt blockquote p::before{content:open-quote}.ksqt blockquote p::after{content:close-quote}
.ksqt figcaption{display:flex;align-items:center;gap:12px}.ksqt figcaption img{width:48px;height:48px;border-radius:50%;object-fit:cover;flex:none;margin:0}
.ksqt figcaption span{display:flex;flex-direction:column;gap:2px;min-width:0}.ksqt figcaption small{opacity:.7;font-size:14px}
.ksqt-big{text-align:center;align-items:center;max-width:820px;margin-left:auto;margin-right:auto}
.ksqt-big .ksqt-mark{font:700 96px/1 Georgia,serif;color:var(--ks-brand);height:52px;overflow:hidden;margin-bottom:-6px}
.ksqt-big blockquote p{font-size:26px;line-height:1.5;font-weight:500}.ksqt-big blockquote p::before,.ksqt-big blockquote p::after{content:none}
.ksqt-big figcaption{justify-content:center;text-align:left}
@container ks (max-width:640px){.ksqt-big blockquote p{font-size:21px}.ksqt-card{padding:22px}}
.ksgl{--ksgl-gap:12px;--ksgl-r:10px;min-width:0}.ksgl-i{margin:0;position:relative;min-width:0}
.ksgl img{display:block;width:100%;max-width:none;border-radius:var(--ksgl-r);margin:0}
.ksgl-grid{display:grid;gap:var(--ksgl-gap)}.ksgl-grid img{aspect-ratio:var(--ksgl-ratio,4 / 3);object-fit:cover}
.ksgl-grid.ksgl-c2{grid-template-columns:repeat(2,minmax(0,1fr))}.ksgl-grid.ksgl-c3{grid-template-columns:repeat(3,minmax(0,1fr))}.ksgl-grid.ksgl-c4{grid-template-columns:repeat(4,minmax(0,1fr))}.ksgl-grid.ksgl-c5{grid-template-columns:repeat(5,minmax(0,1fr))}
.ksgl-masonry{column-gap:var(--ksgl-gap)}.ksgl-masonry .ksgl-i{break-inside:avoid;margin-bottom:var(--ksgl-gap)}
.ksgl-masonry.ksgl-c2{columns:2}.ksgl-masonry.ksgl-c3{columns:3}.ksgl-masonry.ksgl-c4{columns:4}.ksgl-masonry.ksgl-c5{columns:5}
.ksgl figcaption{font-size:14px;line-height:1.4;padding:6px 2px 0;opacity:.8}
.ksgl-hover figcaption{position:absolute;left:0;right:0;bottom:0;padding:24px 12px 10px;color:#fff;opacity:0;background:linear-gradient(transparent,rgba(0,0,0,.65));border-radius:0 0 var(--ksgl-r) var(--ksgl-r);transition:opacity .2s;pointer-events:none}
.ksgl-hover .ksgl-i:hover figcaption,.ksgl-hover .ksgl-i:focus-within figcaption{opacity:1}
@media (hover:none){.ksgl-hover figcaption{opacity:1}}
.ksgl [data-ks-zoom]{transition:transform .25s ease,filter .25s ease}.ksgl [data-ks-zoom]:hover{filter:brightness(1.06)}
@container ks (max-width:640px){.ksgl-grid.ksgl-c3,.ksgl-grid.ksgl-c4,.ksgl-grid.ksgl-c5{grid-template-columns:repeat(2,minmax(0,1fr))}.ksgl-masonry.ksgl-c3,.ksgl-masonry.ksgl-c4,.ksgl-masonry.ksgl-c5{columns:2}}
.kstk{overflow:hidden;width:100%;white-space:nowrap;position:relative}
.kstk-sr{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0);margin:0}
.kstk-track{display:flex;width:max-content}.kstk-set{display:flex;flex:none;align-items:center}
.kstk-i{display:inline-flex;align-items:center}.kstk-sep{font-style:normal;opacity:.6;padding:0 .9em}.kstk-i:not(:has(.kstk-sep)){padding-right:1.6em}
.kstk-up{text-transform:uppercase}
.kstk-run .kstk-track{animation:kstk var(--kstk-dur,30s) linear infinite}.kstk-run.kstk-right .kstk-track{animation-direction:reverse}
.kstk-run:hover .kstk-track,.kstk-run:focus .kstk-track{animation-play-state:paused}.kstk-run:focus-visible{outline:2px solid currentColor;outline-offset:-4px}
@keyframes kstk{from{transform:translateX(0)}to{transform:translateX(-50%)}}
@media (prefers-reduced-motion:reduce){.kstk-run .kstk-track{animation:none;width:auto;justify-content:center}.kstk-run .kstk-dup,.kstk-run .kstk-rep{display:none}.kstk-run .kstk-set{flex-wrap:wrap;justify-content:center;white-space:normal;row-gap:.3em}.kstk-run .kstk-end .kstk-sep{display:none}}
.ksli{list-style:none;margin:0;padding:0;display:grid;grid-template-columns:repeat(var(--ksli-cols,1),minmax(0,1fr));gap:10px 28px;width:100%}
.ksli-tight{gap:4px 24px}.ksli-roomy{gap:18px 32px}
.ksli li{display:flex;align-items:flex-start;gap:.65em;line-height:1.5;margin:0}
.ksli-m{flex:none;min-width:1.1em;text-align:center;font-weight:700;line-height:1.5}
.ksli-accent .ksli-m{color:var(--ks-brand)}
.ksli-circle .ksli-m{display:inline-flex;align-items:center;justify-content:center;width:1.6em;height:1.6em;min-width:0;border-radius:50%;font-size:.8em;line-height:1;margin-top:.12em;background:color-mix(in srgb,currentColor 12%,transparent)}
.ksli-circle.ksli-accent .ksli-m{background:var(--ks-brand);color:var(--ksli-on,#fff)}.ksli-circle.ksli-accent .ksli-e{background:color-mix(in srgb,var(--ks-brand) 16%,transparent)}.ksli-circle .ksli-e{font-size:.85em}
.ksli-t{min-width:0;overflow-wrap:anywhere}.ksli-i{display:inline-flex;align-items:center;justify-content:center;height:1.5em}.ksli-circle .ksli-i{height:1.6em}.ksli-circle .ksli-i svg{width:.95em;height:.95em}
@container ks (max-width:640px){.ksli{grid-template-columns:1fr}}
.ksn{min-width:0}.ksn p{margin:0}
.ksn-n{font-weight:800;line-height:1.05;font-variant-numeric:tabular-nums;letter-spacing:-.01em;white-space:nowrap}
.ksn-s .ksn-n{font-size:32px}.ksn-m .ksn-n{font-size:46px}.ksn-l .ksn-n{font-size:64px}
.ksn-box{display:inline-grid}.ksn-box>*{grid-area:1/1}.ksn-g{visibility:hidden}
.ksn-sr{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0);white-space:nowrap}
.ksn-t{opacity:.75;line-height:1.4;margin-top:6px!important}
.ksn-card{background:color-mix(in srgb,currentColor 6%,transparent);border-radius:16px;padding:24px 20px}
.ksn-bar{line-height:0;margin:12px 0 4px}.ksn-bar i{display:inline-block;width:40px;height:4px;border-radius:2px;background:var(--ks-brand)}
@container ks (max-width:640px){.ksn-m .ksn-n{font-size:38px}.ksn-l .ksn-n{font-size:48px}}
.ksba{position:relative;overflow:hidden;width:100%;-webkit-user-select:none;user-select:none}
.ksba img{position:absolute;inset:0;width:100%;height:100%;object-fit:cover;display:block;pointer-events:none;margin:0;max-width:none}
.ksba .ksba-b{clip-path:inset(0 calc(100% - var(--ksba)) 0 0)}
.ksba-line{position:absolute;top:0;bottom:0;left:var(--ksba);width:3px;margin-left:-1.5px;background:#fff;box-shadow:0 0 8px rgba(0,0,0,.35);pointer-events:none}
.ksba-line i{position:absolute;top:50%;left:50%;display:flex;align-items:center;justify-content:center;width:42px;height:42px;margin:-21px 0 0 -21px;border-radius:50%;background:#fff;color:#111;font-style:normal;font-size:20px;font-weight:700;letter-spacing:2px;box-shadow:0 2px 10px rgba(0,0,0,.3)}
.ksba-r{position:absolute;inset:0;width:100%;height:100%;margin:0;opacity:0;cursor:ew-resize;-webkit-appearance:none;appearance:none;touch-action:pan-y}
.ksba-r:focus-visible~.ksba-line i{outline:3px solid #fff;outline-offset:3px;box-shadow:0 0 0 7px rgba(0,0,0,.45)}
.ksba-t{position:absolute;top:12px;padding:4px 10px;border-radius:99px;background:rgba(0,0,0,.6);color:#fff;font-size:13px;font-weight:600;line-height:1.3;pointer-events:none}
.ksba-tb{left:12px}.ksba-ta{right:12px}
.kstb{min-width:0}.kstb-scroll{overflow-x:auto;-webkit-overflow-scrolling:touch}.kstb table{width:100%;border-collapse:collapse;font:inherit;color:inherit}
.kstb caption{text-align:inherit;font-weight:600;padding:0 0 8px}.kstb-sr{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0);white-space:nowrap}
.kstb th,.kstb td{padding:10px 12px;text-align:left;vertical-align:top}.kstb th{font-weight:600}.kstb .kstb-r{text-align:right;white-space:nowrap}
.kstb thead th{border-bottom:2px solid color-mix(in srgb,currentColor 25%,transparent)}
.kstb-lines tbody tr+tr>*{border-top:1px solid color-mix(in srgb,currentColor 14%,transparent)}
.kstb-striped tbody tr:nth-child(odd)>*{background:color-mix(in srgb,currentColor 6%,transparent)}
.kstb-boxed table{border:1px solid color-mix(in srgb,currentColor 18%,transparent)}.kstb-boxed th,.kstb-boxed td{border:1px solid color-mix(in srgb,currentColor 18%,transparent)}
.kstb-plain th,.kstb-plain td{padding:6px 10px}
.kstb tr.kstb-today>*{background:color-mix(in srgb,var(--ks-brand) 14%,transparent);font-weight:600}
.kstb tr.kstb-today>:first-child{box-shadow:inset 3px 0 0 var(--ks-brand)}
.ksq{display:grid;gap:10px;width:100%}
.ksq-item{border-radius:12px}
.ksq-cards .ksq-item{background:rgba(127,127,127,.08);padding:0 18px}
.ksq-lines{gap:0}.ksq-lines .ksq-item{border-bottom:1px solid rgba(127,127,127,.25);border-radius:0}
.ksq summary{display:flex;justify-content:space-between;align-items:center;gap:16px;cursor:pointer;list-style:none;padding:16px 0;font-weight:600;font-size:17px;min-height:44px;-webkit-tap-highlight-color:transparent}
.ksq summary::-webkit-details-marker{display:none}
.ksq summary i{flex:none;width:12px;height:12px;border-right:2px solid var(--ks-brand);border-bottom:2px solid var(--ks-brand);transform:rotate(45deg) translateY(-3px);transition:transform .2s ease}
.ksq details[open] summary i{transform:rotate(225deg) translateY(-3px)}
.ksq-a{padding:0 0 18px;line-height:1.65;opacity:.85;white-space:pre-line}
.kss{position:relative;width:100%;overflow:hidden}
.kss-track{display:flex;gap:12px;overflow-x:auto;scroll-snap-type:x mandatory;scrollbar-width:none;-webkit-overflow-scrolling:touch;border-radius:inherit;outline-offset:-3px}
.kss-track::-webkit-scrollbar{display:none}
.kss-slide{flex:0 0 calc((100% - (var(--kss-per,1) - 1)*12px)/var(--kss-per,1));margin:0;scroll-snap-align:start;position:relative;border-radius:inherit;overflow:hidden}
.kss-slide img{display:block;width:100%;object-fit:cover;user-select:none}
.kss-slide figcaption{position:absolute;left:0;right:0;bottom:0;padding:28px 18px 14px;color:#fff;font-size:15px;background:linear-gradient(transparent,rgba(0,0,0,.6))}
.kss-prev,.kss-next{position:absolute;top:50%;transform:translateY(-50%);width:44px;height:44px;border-radius:50%;border:0;background:rgba(255,255,255,.9);color:#111;font-size:28px;line-height:1;cursor:pointer;box-shadow:0 2px 10px rgba(0,0,0,.2);display:flex;align-items:center;justify-content:center;padding:0 0 4px}
.kss-prev{left:12px}.kss-next{right:12px}
.kss-dots{display:flex;justify-content:center;gap:8px;padding:12px 0 2px}
.kss-dots button{width:10px;height:10px;border-radius:50%;border:0;padding:0;background:rgba(127,127,127,.4);cursor:pointer;position:relative}
.kss-dots button::after{content:"";position:absolute;inset:-12px}
.kss-dots button[aria-current]{background:var(--ks-brand);transform:scale(1.25)}
@container ks (max-width:640px){.kss-slide{flex-basis:100%}.kss-prev,.kss-next{width:38px;height:38px}}
.ksc{text-align:center;width:100%}
.ksc-units{display:flex;justify-content:center;flex-wrap:wrap;gap:12px}
.ksc-u{display:flex;flex-direction:column;align-items:center;min-width:72px}
.ksc-u b{font-size:44px;font-weight:800;line-height:1.1;font-variant-numeric:tabular-nums}
.ksc-u small{font-size:12px;text-transform:uppercase;letter-spacing:.08em;opacity:.7;margin-top:4px}
.ksc-boxes .ksc-u{background:var(--ks-brand);color:var(--ksc-on,#fff);border-radius:14px;padding:14px 10px}
.ksc-label{margin:14px 0 0;opacity:.8}
.ksc-done{margin:0;font-size:24px;font-weight:700}
@container ks (max-width:640px){.ksc-u{min-width:60px}.ksc-u b{font-size:32px}}`;
