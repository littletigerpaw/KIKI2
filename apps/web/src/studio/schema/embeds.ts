/**
 * Embeds: what a pasted link or embed code is, and how to show it safely.
 * - A link (or an <iframe> code) to a known service becomes that service's embed address, shown in a frame.
 * - Any other https link is shown in a frame as it is.
 * - Any other code runs in a sealed-off frame (sandboxed, with no access to the site, its visitors' data or cookies).
 */
export interface EmbedPlan {
  kind: "frame" | "code" | "none";
  provider: string; // "Calendly booking", "Google Form", "Custom code"…
  src?: string; // for frames
  code?: string; // for sealed-off code
}

const PROVIDERS: { name: string; test: RegExp; to?: (u: URL) => string }[] = [
  { name: "Calendly booking", test: /(^|\.)calendly\.com$/, to: (u) => `${u.origin}${u.pathname}${u.search ? `${u.search}&` : "?"}hide_gdpr_banner=1` },
  { name: "Google Form", test: /^docs\.google\.com$/, to: (u) => (u.pathname.includes("/forms/") ? `${u.origin}${u.pathname.replace(/\/(edit|viewform)?$/, "/viewform")}?embedded=true` : u.href) },
  { name: "Google Calendar", test: /^calendar\.google\.com$/ },
  { name: "Google Maps", test: /^(www\.)?google\.[a-z.]+$/ },
  { name: "Typeform", test: /(^|\.)typeform\.com$/ },
  { name: "Spotify", test: /^open\.spotify\.com$/, to: (u) => `${u.origin}${u.pathname.startsWith("/embed/") ? u.pathname : `/embed${u.pathname}`}` },
  { name: "SoundCloud", test: /(^|\.)soundcloud\.com$/, to: (u) => (u.hostname === "w.soundcloud.com" ? u.href : `https://w.soundcloud.com/player/?url=${encodeURIComponent(u.href)}`) },
  { name: "Apple Music", test: /^(embed\.)?music\.apple\.com$/, to: (u) => `https://embed.music.apple.com${u.pathname}${u.search}` },
  { name: "Airtable", test: /(^|\.)airtable\.com$/ },
  { name: "Tally form", test: /^tally\.so$/, to: (u) => u.href.replace("tally.so/r/", "tally.so/embed/") },
  { name: "Jotform", test: /(^|\.)jotform\.com$/ },
  { name: "OpenTable", test: /(^|\.)opentable\.[a-z.]+$/ },
  { name: "Eventbrite", test: /(^|\.)eventbrite\.[a-z.]+$/ },
  { name: "Canva design", test: /(^|\.)canva\.com$/, to: (u) => (u.pathname.endsWith("/view") ? `${u.href}${u.search ? "&" : "?"}embed` : u.href) },
  { name: "Figma", test: /(^|\.)figma\.com$/, to: (u) => (u.pathname.startsWith("/embed") ? u.href : `https://www.figma.com/embed?embed_host=kiki&url=${encodeURIComponent(u.href)}`) },
];

function https(raw: string): URL | null {
  try {
    const u = new URL(raw.trim());
    return u.protocol === "https:" ? u : null;
  } catch {
    return null;
  }
}

/** How to show what was pasted. */
export function planEmbed(input: string): EmbedPlan {
  const text = input.trim();
  if (!text) return { kind: "none", provider: "Nothing yet" };
  // An <iframe src="…"> someone copied: use its address (only it, nothing else in the code)
  const iframe = text.match(/^<iframe\b[^>]*\bsrc=["']([^"']+)["'][^>]*>\s*(<\/iframe>)?$/i);
  const url = https(iframe ? iframe[1]!.replace(/&amp;/g, "&") : text);
  if (url) {
    const p = PROVIDERS.find((x) => x.test.test(url.hostname));
    return { kind: "frame", provider: p?.name ?? url.hostname.replace(/^www\./, ""), src: p?.to ? p.to(url) : url.href };
  }
  if (/^[a-z]+:/i.test(text) && !text.startsWith("<")) return { kind: "none", provider: "Only https:// links can be shown" };
  return { kind: "code", provider: "Custom code (runs sealed off from your site)", code: text };
}

/** The page a sealed-off code frame shows: the code, on a plain page that fills the frame. */
export function embedDocument(code: string): string {
  return `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><base target="_blank">`
    + `<style>html,body{margin:0;padding:0;font-family:system-ui,sans-serif}body>*{max-width:100%}</style></head><body>${code}</body></html>`;
}
