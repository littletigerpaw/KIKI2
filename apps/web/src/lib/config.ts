// Where the KIKI API runs, and the domain every business gets a free address under.
export const API_URL = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:8000";
export const PLATFORM_DOMAIN = process.env.NEXT_PUBLIC_PLATFORM_DOMAIN ?? "kiki.localhost";

// KIKI's own addresses (the marketing site and dashboard). Every other address is a business's
// store: its free <slug>.<platform domain> or a custom domain it connected (e.g. www.luna.com).
const APP_HOSTS = new Set(
  ["localhost", "127.0.0.1", PLATFORM_DOMAIN, `www.${PLATFORM_DOMAIN}`, `app.${PLATFORM_DOMAIN}`, ...(process.env.NEXT_PUBLIC_APP_HOSTS ?? "").split(",")]
    .map((h) => h.trim().toLowerCase())
    .filter(Boolean),
);

/** True when this address shows a business's store (not KIKI itself). */
export function isStoreHost(rawHost: string | null | undefined): boolean {
  const host = (rawHost ?? "").split(":")[0].toLowerCase();
  return !!host && !APP_HOSTS.has(host);
}
