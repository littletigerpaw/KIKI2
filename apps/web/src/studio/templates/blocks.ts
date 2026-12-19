/**
 * Reusable page sections. Every block takes a Palette, so the same "pricing"
 * or "hero" block looks native in a dark agency site or a soft wedding page.
 */
import { logoWordmark, parseStat, type MenuVariant, type Style } from "@kiki-studio/schema";
import { btn, col, h, img, p, row, type Child, type Spec } from "./builder";

export interface Palette {
  primary: string; // brand color (buttons, accents)
  onPrimary: string; // text on top of the brand color
  bg: string; // page background
  surface: string; // cards, alternate sections
  text: string;
  muted: string; // secondary text
  font: string;
  radius: number;
}

const WIDTH = 1120;
type Link = [label: string, href: string];

/* ---------- Building pieces ---------- */

export const primaryBtn = (c: Palette, label: string, href = "#/", style: Style = {}) =>
  btn(label, href, {
    backgroundColor: c.primary,
    color: c.onPrimary,
    paddingY: 14,
    paddingX: 26,
    borderRadius: c.radius,
    fontWeight: 600,
    ...style,
  });

export const ghostBtn = (c: Palette, label: string, href = "#/", style: Style = {}) =>
  btn(label, href, {
    backgroundColor: "transparent",
    color: c.text,
    paddingY: 13,
    paddingX: 25,
    borderRadius: c.radius,
    borderWidth: 1,
    borderColor: c.muted,
    fontWeight: 600,
    ...style,
  });

export const linkBtn = (c: Palette, label: string, href = "#/", style: Style = {}) =>
  btn(label, href, { backgroundColor: "transparent", color: c.text, padding: 0, fontWeight: 500, ...style });

/** A full-width band with centered, width-limited content. */
export function section(
  c: Palette,
  children: Child[],
  o: { bg?: string; py?: number; center?: boolean; gap?: number; width?: number; minHeight?: number } = {},
): Spec {
  return col(
    [col(children, { maxWidth: o.width ?? WIDTH }, { gap: o.gap ?? 32, align: o.center ? "center" : undefined })],
    { backgroundColor: o.bg ?? c.bg, paddingY: o.py ?? 80, paddingX: 24, minHeight: o.minHeight },
    { gap: 0, justify: o.minHeight ? "center" : undefined },
  );
}

function titles(c: Palette, title: string, subtitle?: string, center = true, color?: string, mutedColor?: string): Spec[] {
  const textAlign = center ? "center" : "left";
  return [
    h(title, 2, { color: color ?? c.text, fontSize: 38, fontWeight: 800, lineHeight: 1.15, textAlign }),
    ...(subtitle
      ? [p(subtitle, { color: mutedColor ?? c.muted, fontSize: 18, textAlign, maxWidth: center ? 640 : undefined })]
      : []),
  ];
}

const eyebrow = (c: Palette, text: string, center = false) =>
  p(text.toUpperCase(), { color: c.primary, fontWeight: 700, fontSize: 13, textAlign: center ? "center" : "left" });

/* ---------- Sections ---------- */

/** The site menu (a real Menu block: drop-downs, ☰ on phones, top or side, 5 styles). */
export function nav(
  c: Palette,
  brand: string,
  links: (Link | [label: string, href: string, children: Link[]])[],
  cta?: Link,
  o: { bg?: string; color?: string; variant?: MenuVariant; placement?: "top" | "side"; hamburger?: "phones" | "always" | "never"; sticky?: boolean } = {},
): Spec {
  return {
    type: "menu",
    props: {
      brand,
      items: links.map(([label, href, children]) => ({ label, href, ...(children?.length ? { children: children.map(([l, h]) => ({ label: l, href: h })) } : {}) })),
      ...(cta ? { cta: { label: cta[0], href: cta[1] } } : {}),
      placement: o.placement ?? "top",
      variant: o.variant ?? "classic",
      hamburger: o.hamburger ?? "phones",
      ...(o.sticky ? { sticky: true } : {}),
    },
    style: { backgroundColor: o.bg ?? c.bg, color: o.color ?? c.text },
    children: [],
  };
}

export function hero(
  c: Palette,
  o: {
    eyebrow?: string;
    title: string;
    text: string;
    actions?: Spec[];
    image?: string;
    layout?: "center" | "split";
    bg?: string;
    titleColor?: string;
    textColor?: string;
    minHeight?: number;
  },
): Spec {
  const titleStyle: Style = { fontSize: 56, fontWeight: 800, lineHeight: 1.08, color: o.titleColor ?? c.text };
  const textStyle: Style = { fontSize: 20, lineHeight: 1.6, color: o.textColor ?? c.muted };

  if (o.layout === "split") {
    return section(
      c,
      [
        row(
          [
            col(
              [
                o.eyebrow && eyebrow(c, o.eyebrow),
                h(o.title, 1, titleStyle),
                p(o.text, textStyle),
                o.actions && row(o.actions, {}, { gap: 12 }),
              ],
              { flex: 1, minWidth: 320 },
              { gap: 20, justify: "center" },
            ),
            o.image && img(o.image, o.title, { flex: 1, minWidth: 320, height: 440, borderRadius: c.radius * 2 }),
          ],
          {},
          { gap: 56, align: "center" },
        ),
      ],
      { bg: o.bg, py: 96, minHeight: o.minHeight },
    );
  }

  return section(
    c,
    [
      o.eyebrow && eyebrow(c, o.eyebrow, true),
      h(o.title, 1, { ...titleStyle, textAlign: "center", maxWidth: 860 }),
      p(o.text, { ...textStyle, textAlign: "center", maxWidth: 640 }),
      o.actions && row(o.actions, {}, { gap: 12, justify: "center" }),
      o.image && img(o.image, o.title, { height: 480, borderRadius: c.radius * 2, maxWidth: 1040 }),
    ],
    { bg: o.bg, py: 112, center: true, gap: 24, minHeight: o.minHeight },
  );
}

/** Emoji and symbols the designs use, and the line icon that replaces each (others stay as typed). */
export const EMOJI_ICONS: Record<string, string> = {
  "✦": "sparkles", "✨": "sparkles", "⚡": "zap", "★": "star", "⭐": "star", "⏱": "timer", "🛡️": "shield-check", "🛡": "shield-check", "🛠️": "wrench", "🔧": "wrench",
  "🚚": "truck", "🚀": "rocket", "🔥": "flame", "🔔": "bell", "🔒": "lock", "📈": "trending-up", "↗": "trending-up", "💧": "droplet", "👯": "users", "👥": "users",
  "👋": "hand-heart", "🏘️": "house", "🏠": "house", "🌱": "sprout", "🌿": "leaf", "🌍": "globe", "＄": "banknote", "$": "banknote", "✉": "mail", "✉️": "mail", "📞": "phone",
  "♥": "heart", "❤️": "heart", "☼": "sun", "☀️": "sun", "↩️": "undo-2", "?": "circle-question-mark", "📅": "calendar", "📍": "map-pin", "🎁": "gift", "✓": "circle-check", "✔": "circle-check",
  "☀": "sun", "⇄": "arrow-left-right", "◐": "contrast", "◎": "target", "⌂": "house", "✎": "pencil", "✈": "plane", "✈️": "plane", "✂": "scissors", "♨": "flame", "🍷": "wine", "🍸": "wine", "🛍": "shopping-bag", "🛍️": "shopping-bag", "♫": "eighth-note", "☾": "moon", "✿": "flower", "♡": "heart", "🐾": "paw-print", "🎈": "party-popper", "🧭": "compass", "🏆": "trophy", "💎": "gem", "☕": "coffee", "🍰": "cake-slice", "✂️": "scissors", "📷": "camera", "🎵": "eighth-note", "💳": "credit-card", "🕒": "clock", "⏰": "clock",
};

export function features(
  c: Palette,
  o: { title: string; subtitle?: string; items: { icon?: string; title: string; text: string }[]; bg?: string; cardBg?: string },
): Spec {
  return section(
    c,
    [
      ...titles(c, o.title, o.subtitle),
      row(
        o.items.map((item) =>
          col(
            [
              item.icon && (EMOJI_ICONS[item.icon]
                ? ({ type: "icon", props: { name: EMOJI_ICONS[item.icon]!, size: 26, shape: "circle", weight: "regular" }, style: {}, children: [] } as Spec)
                : p(item.icon, { fontSize: 32 })),
              h(item.title, 3, { fontSize: 20, fontWeight: 700, color: c.text }),
              p(item.text, { color: c.muted }),
            ],
            { flex: 1, minWidth: 240, backgroundColor: o.cardBg ?? c.surface, padding: 28, borderRadius: c.radius },
            { gap: 10 },
          ),
        ),
        {},
        { gap: 24 },
      ),
    ],
    { bg: o.bg },
  );
}

export function split(
  c: Palette,
  o: { eyebrow?: string; title: string; text: string; image: string; reverse?: boolean; actions?: Spec[]; bg?: string },
): Spec {
  const text = col(
    [
      o.eyebrow && eyebrow(c, o.eyebrow),
      h(o.title, 2, { fontSize: 36, fontWeight: 800, lineHeight: 1.15, color: c.text }),
      p(o.text, { fontSize: 18, color: c.muted }),
      o.actions && row(o.actions, {}, { gap: 12 }),
    ],
    { flex: 1, minWidth: 300 },
    { gap: 18, justify: "center" },
  );
  const picture = img(o.image, o.title, { flex: 1, minWidth: 300, height: 380, borderRadius: c.radius * 2 });
  return section(c, [row(o.reverse ? [picture, text] : [text, picture], {}, { gap: 56, align: "center" })], { bg: o.bg });
}

export function cards(
  c: Palette,
  o: {
    title: string;
    subtitle?: string;
    items: { image: string; title: string; text?: string; meta?: string; button?: string }[];
    minWidth?: number;
    imageHeight?: number;
    bg?: string;
  },
): Spec {
  return section(
    c,
    [
      ...titles(c, o.title, o.subtitle),
      row(
        o.items.map((item) =>
          col(
            [
              img(item.image, item.title, { height: o.imageHeight ?? 220, borderRadius: c.radius }),
              h(item.title, 3, { fontSize: 20, fontWeight: 700, color: c.text }),
              item.text && p(item.text, { color: c.muted }),
              item.meta && p(item.meta, { color: c.primary, fontWeight: 700 }),
              item.button && primaryBtn(c, item.button, "#/", { paddingY: 10, paddingX: 18 }),
            ],
            { flex: 1, minWidth: o.minWidth ?? 260 },
            { gap: 10 },
          ),
        ),
        {},
        { gap: 28 },
      ),
    ],
    { bg: o.bg },
  );
}

export function gallery(
  c: Palette,
  o: { title?: string; subtitle?: string; images: string[]; minWidth?: number; height?: number; bg?: string },
): Spec {
  return section(
    c,
    [
      o.title && titles(c, o.title, o.subtitle)[0],
      o.title && o.subtitle && titles(c, o.title, o.subtitle)[1],
      galleryBlock(c, o.images, o.height ?? 280),
    ],
    { bg: o.bg },
  );
}

const RATIOS = [["1:1", 1], ["4:3", 4 / 3], ["3:2", 3 / 2], ["16:9", 16 / 9], ["3:4", 3 / 4], ["2:3", 2 / 3]] as const;

/** A Gallery block (tap to enlarge, 2 columns on phones) with about the photo height asked for. */
function galleryBlock(c: Palette, images: string[], height: number): Spec {
  const columns = Math.max(2, Math.min(images.length <= 5 ? images.length : 3, 5));
  const width = (WIDTH - 16 * (columns - 1)) / columns;
  const ratio = RATIOS.reduce((best, r) => (Math.abs(r[1] - width / height) < Math.abs(best[1] - width / height) ? r : best))[0];
  return {
    type: "gallery",
    props: {
      photos: images.map((seed, i) => ({ src: seed.startsWith("http") ? seed : `https://picsum.photos/seed/${seed}/1200/800`, alt: `Gallery image ${i + 1}` })),
      layout: "grid", columns, ratio, gap: 16, radius: Math.min(40, c.radius), lightbox: true, captions: "none",
    },
    style: {},
    children: [],
  };
}

export function pricing(
  c: Palette,
  o: {
    title: string;
    subtitle?: string;
    tiers: { name: string; price: string; period?: string; features: string[]; featured?: boolean; cta?: string; yearly?: string }[];
    bg?: string;
    yearly?: { save?: string; start?: "month" | "year" }; // a Monthly / Yearly switch (tiers give their yearly prices)
  },
): Spec {
  return section(
    c,
    [
      ...titles(c, o.title, o.subtitle),
      {
        type: "plans",
        props: {
          badge: "Most popular",
          look: "cards",
          plans: o.tiers.slice(0, 4).map((tier) => ({
            name: tier.name,
            price: tier.price,
            ...(tier.period ? { period: tier.period } : {}),
            features: tier.features.slice(0, 20),
            button: { label: tier.cta ?? (tier.featured ? "Get started" : "Choose plan"), href: "#/" },
            ...(tier.featured ? { featured: true } : {}),
            ...(o.yearly && tier.yearly ? { yearly: { price: tier.yearly, period: "/year" } } : {}),
          })),
          ...(o.yearly ? { billing: { month: "Monthly", year: "Yearly", ...(o.yearly.save ? { save: o.yearly.save } : {}), start: o.yearly.start ?? "month" } } : {}),
        },
        style: { maxWidth: 1080, color: c.text },
        children: [],
      },
    ],
    { bg: o.bg },
  );
}

export function testimonials(
  c: Palette,
  o: { title: string; items: { quote: string; name: string }[]; bg?: string },
): Spec {
  return section(
    c,
    [
      ...titles(c, o.title),
      row(
        o.items.map((t): Spec => ({
          type: "quote",
          props: { quote: t.quote.replace(/^[“"]|[”"]$/g, ""), name: t.name, stars: 5, look: "card" },
          style: { flex: 1, minWidth: 260, padding: 28, borderRadius: c.radius, backgroundColor: c.surface, color: c.text },
          children: [],
        })),
        {},
        { gap: 24 },
      ),
    ],
    { bg: o.bg },
  );
}

export function stats(c: Palette, o: { items: [value: string, label: string][]; bg?: string }): Spec {
  return section(
    c,
    [
      row(
        o.items.map(([value, label]) => {
          // A Number block that counts up; anything that isn't a number stays a heading
          const n = parseStat(value);
          return n
            ? { type: "stat" as const, props: { ...n, label, countUp: true, look: "plain" as const, size: "m" as const, accent: true }, style: { flex: 1, minWidth: 160, color: c.text, textAlign: "center" as const }, children: [] }
            : col(
                [
                  h(value, 2, { fontSize: 46, fontWeight: 800, color: c.primary, textAlign: "center" }),
                  p(label, { color: c.muted, textAlign: "center" }),
                ],
                { flex: 1, minWidth: 160 },
                { gap: 4, align: "center" },
              );
        }),
        {},
        { gap: 24 },
      ),
    ],
    { bg: o.bg, py: 56 },
  );
}

export function logos(c: Palette, o: { label: string; names: string[]; bg?: string }): Spec {
  return section(
    c,
    [
      p(o.label, { color: c.muted, textAlign: "center", fontSize: 14 }),
      // Wordmarks in the template's muted color, until the business uploads the real logos
      {
        type: "logos",
        props: { logos: o.names.map((n) => ({ src: logoWordmark(n, "", c.muted), alt: `${n} (logo)` })), look: "row", height: 32, gap: 48, grey: false },
        style: {},
        children: [],
      },
    ],
    { bg: o.bg, py: 48, center: true, gap: 20 },
  );
}

/** Rows like a menu, schedule, or résumé: left label, title + text, right value. */
export function list(
  c: Palette,
  o: {
    title: string;
    subtitle?: string;
    groups: { name?: string; rows: { left?: string; title: string; text?: string; right?: string }[] }[];
    bg?: string;
    width?: number;
  },
): Spec {
  return section(
    c,
    [
      ...titles(c, o.title, o.subtitle),
      ...o.groups.map((group) =>
        col(
          [
            group.name && h(group.name, 3, { fontSize: 22, fontWeight: 700, color: c.primary }),
            ...group.rows.map((r) =>
              row(
                [
                  r.left && p(r.left, { fontWeight: 700, color: c.primary, minWidth: 110 }),
                  col(
                    [h(r.title, 3, { fontSize: 18, fontWeight: 700, color: c.text }), r.text && p(r.text, { color: c.muted })],
                    { flex: 1, minWidth: 200 },
                    { gap: 4 },
                  ),
                  r.right && p(r.right, { fontWeight: 700, color: c.text }),
                ],
                { paddingY: 16, paddingX: 20, borderRadius: c.radius, backgroundColor: c.surface },
                { gap: 16, align: "center" },
              ),
            ),
          ],
          {},
          { gap: 12 },
        ),
      ),
    ],
    { bg: o.bg, width: o.width ?? 860 },
  );
}

export function textBlock(c: Palette, o: { eyebrow?: string; title: string; paragraphs: string[]; bg?: string }): Spec {
  return section(
    c,
    [
      o.eyebrow && eyebrow(c, o.eyebrow),
      h(o.title, 2, { fontSize: 38, fontWeight: 800, color: c.text }),
      ...o.paragraphs.map((t) => p(t, { fontSize: 18, lineHeight: 1.75, color: c.muted })),
    ],
    { bg: o.bg, width: 760, gap: 20 },
  );
}

export function cta(c: Palette, o: { title: string; text?: string; button: Link; bg?: string; color?: string }): Spec {
  const fg = o.color ?? c.onPrimary;
  return section(
    c,
    [
      h(o.title, 2, { fontSize: 40, fontWeight: 800, color: fg, textAlign: "center", maxWidth: 760 }),
      o.text && p(o.text, { fontSize: 18, color: fg, textAlign: "center", maxWidth: 600 }),
      btn(o.button[0], o.button[1], {
        backgroundColor: fg,
        color: o.bg ?? c.primary,
        paddingY: 16,
        paddingX: 32,
        borderRadius: c.radius,
        fontWeight: 700,
      }),
    ],
    { bg: o.bg ?? c.primary, py: 88, center: true, gap: 22 },
  );
}

export function contact(
  c: Palette,
  o: { title: string; text?: string; lines: string[]; button?: Link; bg?: string },
): Spec {
  return section(
    c,
    [
      ...titles(c, o.title, o.text),
      col(
        o.lines.map((line) => p(line, { fontSize: 18, color: c.text, textAlign: "center" })),
        {},
        { gap: 8, align: "center" },
      ),
      o.button && primaryBtn(c, o.button[0], o.button[1]),
    ],
    { bg: o.bg, center: true, gap: 24 },
  );
}

export function footer(c: Palette, o: { text: string; links?: Link[]; bg?: string }): Spec {
  return section(
    c,
    [
      row(
        [
          p(o.text, { color: c.muted, fontSize: 14 }),
          o.links && row(o.links.map(([l, href]) => linkBtn(c, l, href, { color: c.muted, fontSize: 14 })), {}, { gap: 20 }),
        ],
        {},
        { justify: "between", align: "center", gap: 16 },
      ),
    ],
    { bg: o.bg ?? c.surface, py: 36 },
  );
}

/* ---------- Sections built on the newer blocks ---------- */

/** "How it works": numbered steps side by side (a Steps block), or a timeline with labels (dates). */
export function steps(c: Palette, o: { title: string; subtitle?: string; items: [title: string, text: string, label?: string][]; timeline?: boolean; bg?: string }): Spec {
  return section(
    c,
    [
      ...titles(c, o.title, o.subtitle, !o.timeline),
      { type: "steps", props: { look: o.timeline ? "timeline" : "row", marker: o.timeline ? "dot" : "number", accent: true,
        items: o.items.map(([title, text, label]) => ({ title, text, ...(label ? { label } : {}) })) }, style: { color: c.text }, children: [] },
    ],
    { bg: o.bg, width: o.timeline ? 760 : 1000, gap: 28 },
  );
}

/** A checklist ("Why choose us", "What's included"): a List block with ticks in circles. */
export function checklist(c: Palette, o: { title: string; subtitle?: string; items: string[]; columns?: 1 | 2 | 3; bg?: string }): Spec {
  return section(
    c,
    [
      ...titles(c, o.title, o.subtitle),
      { type: "list", props: { items: o.items, marker: "check", circle: true, accent: true, columns: o.columns ?? 2, spacing: "roomy" },
        style: { color: c.text, fontSize: 18 }, children: [] },
    ],
    { bg: o.bg, width: 820, gap: 24, center: false },
  );
}

/** A band of Scrolling text in the brand color (or the colors given). */
export function ticker(c: Palette, o: { items: string[]; bg?: string; color?: string }): Spec {
  const fg = o.color ?? c.onPrimary;
  return col(
    [{ type: "ticker", props: { items: o.items, separator: "star", speed: "normal", direction: "left", uppercase: true },
      style: { color: fg, fontSize: 16, fontWeight: 700, letterSpacing: 0.06 }, children: [] }],
    { backgroundColor: o.bg ?? c.primary, color: fg, paddingY: 14 },
    { gap: 0 },
  );
}

/** One big testimonial, centered, with stars. */
export function bigQuote(c: Palette, o: { quote: string; name: string; role?: string; bg?: string }): Spec {
  return section(
    c,
    [{ type: "quote", props: { quote: o.quote, name: o.name, ...(o.role ? { role: o.role } : {}), stars: 5, look: "big" }, style: { color: c.text }, children: [] }],
    { bg: o.bg, py: 88, center: true },
  );
}

/** Numbers that count up (Number blocks in a row), with a title. */
export function counters(c: Palette, o: { title?: string; items: [value: string, label: string][]; bg?: string }): Spec {
  const inner = stats(c, { items: o.items, bg: o.bg });
  return o.title ? section(c, [...titles(c, o.title), inner], { bg: o.bg, py: 64, gap: 8 }) : inner;
}

/** Opening hours: a Table block with today's row lit up for each visitor. */
export function hours(c: Palette, o: { title?: string; rows?: [day: string, time: string][]; bg?: string }): Spec {
  const rows = o.rows ?? [["Monday", "Closed"], ["Tuesday – Friday", "9:00 – 18:00"], ["Saturday", "9:00 – 17:00"], ["Sunday", "10:00 – 15:00"]];
  return section(
    c,
    [
      ...titles(c, o.title ?? "Opening hours"),
      { type: "table", props: { rows: rows.map((r) => [...r]), headerCol: true, look: "lines", alignLast: true, today: true, caption: o.title ?? "Opening hours" },
        style: { color: c.text, maxWidth: 520 }, children: [] },
    ],
    { bg: o.bg, width: 560, gap: 20, center: true },
  );
}

/** Questions and answers (an FAQ block). */
export function faqs(c: Palette, o: { title?: string; items: [q: string, a: string][]; bg?: string }): Spec {
  return section(
    c,
    [
      ...titles(c, o.title ?? "Questions & answers"),
      { type: "faq", props: { look: "lines", openFirst: true, items: o.items.map(([q, a]) => ({ q, a })) }, style: { color: c.text, maxWidth: 760 }, children: [] },
    ],
    { bg: o.bg, width: 760, gap: 24, center: true },
  );
}

/** A masonry photo wall that enlarges on tap (a Gallery block). */
export function photoWall(c: Palette, o: { title?: string; subtitle?: string; images: string[]; columns?: 2 | 3 | 4; bg?: string }): Spec {
  return section(
    c,
    [
      o.title && titles(c, o.title, o.subtitle)[0],
      o.title && o.subtitle && titles(c, o.title, o.subtitle)[1],
      { type: "gallery", props: { photos: o.images.map((src, i) => ({ src, alt: `${o.title ?? "Our work"} ${i + 1}` })), layout: "masonry", columns: o.columns ?? 3,
        ratio: "4:3", gap: 14, radius: Math.min(40, c.radius), lightbox: true, captions: "none" }, style: {}, children: [] },
    ],
    { bg: o.bg, gap: 24 },
  );
}

/** Testimonial cards with stars in a row (the same as testimonials, with each person's role). */
export function reviewCards(c: Palette, o: { title: string; items: [quote: string, name: string, role?: string][]; bg?: string; slider?: number }): Spec {
  return section(
    c,
    [
      ...titles(c, o.title),
      row(o.items.map(([quote, name, role]): Spec => ({ type: "quote", props: { quote, name, ...(role ? { role } : {}), stars: 5, look: "card" },
        style: { flex: 1, minWidth: 260, padding: 28, borderRadius: c.radius, backgroundColor: c.surface === (o.bg ?? c.bg) ? c.bg : c.surface, color: c.text }, children: [] })),
        o.slider ? { paddingY: 6 } : {}, { gap: 24, ...(o.slider ? { slider: { perView: o.slider, arrows: true } } : {}) }),
    ],
    { bg: o.bg },
  );
}
