export const INDUSTRY_ICONS: Record<string, string> = {
  retail: "👗",
  beauty: "💄",
  fitness: "🏋️",
  restaurant: "🍽️",
  nightlife: "🪩",
  wellness: "💆",
  pets: "🐾",
  home_services: "🛠️",
  education: "🎓",
  auto: "🚗",
  stays: "🛏️",
  creative: "📸",
  tattoo: "🖋️",
  kids: "🎈",
  real_estate: "🏡",
  travel: "🧭",
  services: "🗓️",
  other: "✨",
};

/** For the landing page (the dashboard reads the full list from /catalog). */
export const BUILT_FOR: [string, string][] = [
  ["retail", "Clothing & retail"], ["beauty", "Salons & beauty"], ["fitness", "Gyms & studios"], ["restaurant", "Restaurants & cafés"],
  ["nightlife", "Clubs, bars & venues"], ["wellness", "Spas & wellness"], ["pets", "Pet grooming & care"], ["home_services", "Home services & trades"],
  ["education", "Lessons & tutoring"], ["auto", "Auto repair & detailing"], ["stays", "Hotels & vacation rentals"], ["creative", "Photographers & creatives"],
  ["tattoo", "Tattoo & piercing"], ["kids", "Kids activities & parties"], ["real_estate", "Real estate"], ["travel", "Tours & travel"],
];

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
  const protocol = typeof window !== "undefined" ? window.location.protocol : "https:"; // https once live
  return `${protocol}//${address}${port}`;
}
