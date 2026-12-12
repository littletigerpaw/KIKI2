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

export const FONT_OPTIONS: { value: string; label: string }[] = [
  { value: FONTS.system, label: "System" },
  { value: FONTS.helvetica, label: "Helvetica" },
  { value: FONTS.avenir, label: "Avenir" },
  { value: FONTS.futura, label: "Futura" },
  { value: FONTS.serif, label: "Georgia (serif)" },
  { value: FONTS.palatino, label: "Palatino (serif)" },
  { value: FONTS.didot, label: "Didot (elegant)" },
  { value: FONTS.mono, label: "Monospace" },
];
