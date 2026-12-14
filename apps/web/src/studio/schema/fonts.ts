/** Font stacks offered in the studio. Each falls back to fonts every device has. */
export const FONTS = {
  system: "system-ui, sans-serif",
  helvetica: "'Helvetica Neue', Helvetica, Arial, sans-serif",
  avenir: "'Avenir Next', Avenir, 'Segoe UI', sans-serif",
  futura: "Futura, 'Century Gothic', 'Trebuchet MS', sans-serif",
  serif: "Georgia, 'Times New Roman', serif",
  palatino: "Palatino, 'Palatino Linotype', 'Book Antiqua', serif",
  didot: "Didot, 'Bodoni MT', 'Times New Roman', serif",
  mono: "ui-monospace, Menlo, Consolas, monospace",
} as const;

export type FontGroup = "Built in" | "Clean" | "Classic" | "Display" | "Handwritten" | "Monospace";

export interface FontOption {
  value: string; // the CSS font stack saved in the design
  label: string;
  group: FontGroup;
  /** Web fonts: the family name and weights to load from Google Fonts. */
  web?: { family: string; weights: string };
}

const FALLBACK: Record<FontGroup, string> = {
  "Built in": "sans-serif",
  Clean: "system-ui, sans-serif",
  Classic: "Georgia, serif",
  Display: "system-ui, sans-serif",
  Handwritten: "cursive",
  Monospace: "ui-monospace, monospace",
};

function web(family: string, group: FontGroup, weights = "400;600;700;800"): FontOption {
  return { value: `'${family}', ${FALLBACK[group]}`, label: family, group, web: { family, weights } };
}

/** Every font in the pickers: the built-in ones, then web fonts loaded from Google Fonts when a design uses them. */
export const FONT_OPTIONS: FontOption[] = [
  { value: FONTS.system, label: "System", group: "Built in" },
  { value: FONTS.helvetica, label: "Helvetica", group: "Built in" },
  { value: FONTS.avenir, label: "Avenir", group: "Built in" },
  { value: FONTS.futura, label: "Futura", group: "Built in" },
  { value: FONTS.serif, label: "Georgia", group: "Built in" },
  { value: FONTS.palatino, label: "Palatino", group: "Built in" },
  { value: FONTS.didot, label: "Didot", group: "Built in" },
  { value: FONTS.mono, label: "Monospace", group: "Built in" },
  web("Inter", "Clean"),
  web("Poppins", "Clean"),
  web("Montserrat", "Clean"),
  web("DM Sans", "Clean"),
  web("Nunito", "Clean"),
  web("Work Sans", "Clean"),
  web("Manrope", "Clean"),
  web("Outfit", "Clean"),
  web("Raleway", "Clean"),
  web("Lato", "Clean", "400;700;900"),
  web("Open Sans", "Clean"),
  web("Rubik", "Clean"),
  web("Playfair Display", "Classic"),
  web("Lora", "Classic", "400;600;700"),
  web("Merriweather", "Classic", "400;700;900"),
  web("Cormorant Garamond", "Classic", "400;600;700"),
  web("EB Garamond", "Classic", "400;600;700;800"),
  web("Libre Baskerville", "Classic", "400;700"),
  web("DM Serif Display", "Classic", "400"),
  web("Fraunces", "Classic"),
  web("Bebas Neue", "Display", "400"),
  web("Oswald", "Display", "400;600;700"),
  web("Anton", "Display", "400"),
  web("Archivo Black", "Display", "400"),
  web("Righteous", "Display", "400"),
  web("Abril Fatface", "Display", "400"),
  web("Pacifico", "Handwritten", "400"),
  web("Dancing Script", "Handwritten", "400;600;700"),
  web("Caveat", "Handwritten", "400;600;700"),
  web("Great Vibes", "Handwritten", "400"),
  web("Satisfy", "Handwritten", "400"),
  web("Space Mono", "Monospace", "400;700"),
  web("JetBrains Mono", "Monospace", "400;600;800"),
];

/** The web font a saved font stack starts with, if it is one of ours. */
export function webFont(stack: string | undefined): FontOption | undefined {
  if (!stack) return undefined;
  const first = stack.split(",")[0]!.trim().replace(/^['"]|['"]$/g, "").toLowerCase();
  return FONT_OPTIONS.find((f) => f.web && f.web.family.toLowerCase() === first);
}

/** A font stack that is safe to put in a style sheet. */
export function safeFont(stack: string | undefined): string {
  return (stack ?? "").replace(/[<>;{}\\]/g, "").slice(0, 300);
}

/** Every font a design uses: the theme's body and heading fonts, and any block's own font. */
export function usedFonts(doc: { theme: { fontFamily: string; headingFont?: string }; nodes: Record<string, { style: { fontFamily?: string } }> }): string[] {
  const all = [doc.theme.fontFamily, doc.theme.headingFont, ...Object.values(doc.nodes).map((n) => n.style.fontFamily)];
  return [...new Set(all.filter((f): f is string => !!f))];
}

/** The Google Fonts style sheet for the given font stacks (official CSS API), or "" when none are web fonts. */
export function fontsHref(stacks: (string | undefined)[], text?: string): string {
  const families = [...new Set(stacks.map(webFont).filter((f): f is FontOption => !!f))];
  if (!families.length) return "";
  const params = families.map((f) => `family=${encodeURIComponent(f.web!.family).replace(/%20/g, "+")}:wght@${f.web!.weights}`);
  return `https://fonts.googleapis.com/css2?${params.join("&")}${text ? `&text=${encodeURIComponent(text)}` : ""}&display=swap`;
}

/** The Google Fonts style sheet a design needs, or "". */
export function designFontsHref(doc: Parameters<typeof usedFonts>[0]): string {
  return fontsHref(usedFonts(doc));
}
