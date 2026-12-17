/**
 * Quick contact buttons: round buttons in a bottom corner of every page (call, WhatsApp, text, email, a link, back
 * to the top). Fixed to the screen on the site; the editor shows them stuck to the bottom of the canvas instead.
 * "Back to top" fades in once the page has scrolled (where browsers can tell without a script).
 */
import type { CSSProperties, ReactNode } from "react";
import { CONTACT_WORDS, contactHref, type DesignDocument } from "@kiki-studio/schema";

const ICONS: Record<string, ReactNode> = {
  call: <path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.8 19.8 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6A19.8 19.8 0 0 1 2.12 4.18 2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72c.13.96.36 1.9.7 2.81a2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45c.9.34 1.85.57 2.81.7A2 2 0 0 1 22 16.92z" />,
  whatsapp: <><path d="M3 21l1.65-4.95A8.5 8.5 0 1 1 7.9 19.4L3 21z" /><path d="M9 9.5c0 3 2.5 5.5 5.5 5.5l1-1.5-2-1-1 .8a4 4 0 0 1-1.8-1.8l.8-1-1-2L9 9.5z" /></>,
  text: <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" />,
  email: <><rect x="2" y="4" width="20" height="16" rx="2" /><path d="M22 6l-10 7L2 6" /></>,
  link: <><rect x="3" y="4" width="18" height="18" rx="2" /><path d="M16 2v4M8 2v4M3 10h18" /></>,
  top: <path d="M12 19V5M5 12l7-7 7 7" />,
};

/** Black or white, whichever reads better on this color. */
function onColor(hex: string): string {
  const h = hex.replace("#", "");
  const [r, g, b] = [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16) || 0);
  return (0.299 * r! + 0.587 * g! + 0.114 * b!) / 255 > 0.6 ? "#111111" : "#ffffff";
}

export const hasContactButtons = (doc: DesignDocument) => (doc.theme.contactButtons?.buttons.length ?? 0) > 0;

export function ContactButtons({ doc, editing, linkTo }: { doc: DesignDocument; editing?: boolean; linkTo?: (href: string) => string }) {
  const c = doc.theme.contactButtons;
  if (!c?.buttons.length) return null;
  const brand = doc.theme.primaryColor;
  const buttons = c.buttons.map((b) => ({ b, href: contactHref(b, linkTo), words: b.label?.trim() || CONTACT_WORDS[b.kind] })).filter((x) => x.href);
  if (!buttons.length) return null;
  return (
    <div className={`kscb kscb-${c.side} kscb-${c.look}${c.show === "phones" ? " kscb-phones" : ""}`}
      style={{ "--kscb-bg": brand, "--kscb-fg": onColor(brand) } as CSSProperties}>
      <div className="kscb-in">
        {buttons.map(({ b, href, words }, i) => {
          const inside = (
            <>
              <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>{ICONS[b.kind]}</svg>
              {c.look === "words" && <span>{words}</span>}
            </>
          );
          const cls = `kscb-b kscb-${b.kind}`;
          if (editing) return <span key={i} className={cls} title={words}>{inside}</span>;
          const away = b.kind === "whatsapp" || (b.kind === "link" && /^https?:/i.test(href!));
          return (
            <a key={i} className={cls} href={href} aria-label={c.look === "round" ? words : undefined}
              {...(away ? { target: "_blank", rel: "noopener" } : {})}>{inside}</a>
          );
        })}
      </div>
    </div>
  );
}

export const CONTACT_CSS = `.kscb{position:fixed;bottom:calc(16px + env(safe-area-inset-bottom,0px));z-index:900;pointer-events:none}
.kscb-right{right:calc(16px + env(safe-area-inset-right,0px))}.kscb-left{left:calc(16px + env(safe-area-inset-left,0px))}
.kscb-in{display:flex;flex-direction:column;gap:10px;align-items:flex-end}.kscb-left .kscb-in{align-items:flex-start}
.kscb-b{pointer-events:auto;display:inline-flex;align-items:center;justify-content:center;gap:8px;min-width:52px;height:52px;border-radius:999px;
background:var(--kscb-bg);color:var(--kscb-fg);text-decoration:none;font:600 15px/1 system-ui,-apple-system,sans-serif;box-shadow:0 6px 20px rgba(0,0,0,.22);transition:transform .15s ease,box-shadow .15s ease}
.kscb-words .kscb-b{padding:0 18px 0 15px}.kscb-b:hover{transform:translateY(-2px);box-shadow:0 10px 26px rgba(0,0,0,.28)}
.kscb-b:focus-visible{outline:3px solid var(--kscb-bg);outline-offset:3px}
.kscb-top{background:rgba(255,255,255,.95);color:#111;min-width:44px;height:44px}.kscb-words .kscb-top{padding:0 14px}
.kscb-phones{display:none}@container ks (max-width:640px){.kscb-phones{display:block}}
@supports (animation-timeline:scroll()){.kscb-top{animation:kscb-show linear both;animation-timeline:scroll(nearest);animation-range:0 400px}}
@keyframes kscb-show{from{opacity:0;visibility:hidden;transform:scale(.8)}to{opacity:1;visibility:visible;transform:none}}
@media print{.kscb{display:none}}
@media (prefers-reduced-motion:reduce){.kscb-b{transition:none}}`;
