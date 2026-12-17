import type { CSSProperties, HTMLAttributes } from "react";
import type { CountdownNode, DesignDocument, DesignNode, FaqNode, SlideshowNode } from "@kiki-studio/schema";

type Extra = HTMLAttributes<HTMLElement>;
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

export const hasWidgets = (doc: DesignDocument) => Object.values(doc.nodes).some((n) => n.type === "slideshow" || n.type === "countdown" || n.type === "compare" || (n.type === "table" && !!n.props.today));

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
document.addEventListener("click",function(e){var b=e.target.closest&&e.target.closest(".kss-prev,.kss-next,.kss-dots button");if(!b)return;
var box=b.closest(".kss");if(b.classList.contains("kss-prev"))go(box,-1);else if(b.classList.contains("kss-next"))go(box,1);
else go(box,0,[].indexOf.call(b.parentNode.children,b))});
document.addEventListener("scroll",function(e){var t=e.target;if(!t.classList||!t.classList.contains("kss-track"))return;
var box=t.parentNode,i=Math.round(t.scrollLeft/step(t)),d=box.querySelectorAll(".kss-dots button");
d.forEach(function(x,j){if(j===i)x.setAttribute("aria-current","true");else x.removeAttribute("aria-current")})},true);
["pointerdown","focusin","mouseenter"].forEach(function(n){document.addEventListener(n,function(e){var b=e.target.closest&&e.target.closest(".kss");if(b)b.__ksHold=Date.now()},true)});
function pad(n,u){return u==="d"?String(n):String(n).padStart(2,"0")}
function tick(){var now=Date.now();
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
today();setInterval(today,600000)})();`;

export const WIDGET_CSS = `.ksba{position:relative;overflow:hidden;width:100%;-webkit-user-select:none;user-select:none}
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
