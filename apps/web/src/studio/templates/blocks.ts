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
              item.icon && p(item.icon, { fontSize: 32 }),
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
    tiers: { name: string; price: string; period?: string; features: string[]; featured?: boolean; cta?: string }[];
    bg?: string;
  },
): Spec {
  return section(
    c,
    [
      ...titles(c, o.title, o.subtitle),
      row(
        o.tiers.map((tier) => {
          const fg = tier.featured ? c.onPrimary : c.text;
          const sub = tier.featured ? c.onPrimary : c.muted;
          return col(
            [
              h(tier.name, 3, { fontSize: 18, fontWeight: 700, color: fg }),
              h(tier.price, 2, { fontSize: 44, fontWeight: 800, color: fg }),
              tier.period && p(tier.period, { color: sub, fontSize: 14 }),
              tier.features.length > 0 && { type: "list" as const, props: { items: tier.features, marker: "check" as const, accent: !tier.featured, columns: 1, spacing: "normal" as const }, style: { color: fg }, children: [] },
              tier.featured
                ? btn(tier.cta ?? "Get started", "#/", {
                    backgroundColor: c.onPrimary,
                    color: c.primary,
                    paddingY: 14,
                    paddingX: 24,
                    borderRadius: c.radius,
                    fontWeight: 700,
                  })
                : ghostBtn(c, tier.cta ?? "Choose plan"),
            ],
            {
              flex: 1,
              minWidth: 250,
              padding: 32,
              borderRadius: c.radius * 1.5,
              backgroundColor: tier.featured ? c.primary : c.surface,
            },
            { gap: 12, align: "stretch" },
          );
        }),
        {},
        { gap: 24 },
      ),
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
