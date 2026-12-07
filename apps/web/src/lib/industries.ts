export const INDUSTRY_ICONS: Record<string, string> = {
  retail: "👗",
  beauty: "💄",
  fitness: "🏋️",
  restaurant: "🍽️",
  real_estate: "🏡",
  travel: "🧭",
  services: "🗓️",
  other: "✨",
};

/** Turns a business name into an address: "Luna's Café" → "lunas-cafe". */
export function slugify(name: string) {
  return name
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/['’]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40)
    .replace(/-+$/, "");
}

/** The link to a business's live site, on the same port the dashboard uses. */
export function siteUrl(address: string) {
  const port = typeof window !== "undefined" && window.location.port ? `:${window.location.port}` : "";
  return `http://${address}${port}`;
}
