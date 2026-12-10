import { API_URL } from "./config";

const sent = new Set<string>();

/** Tells the KIKI admin (Errors) about an error a page hit. Each one once per page load, at most 20. */
export function reportError(error: unknown) {
  if (typeof window === "undefined") return;
  const e = error instanceof Error ? error : new Error(typeof error === "string" ? error : JSON.stringify(error ?? "Unknown error"));
  const key = `${e.name}:${e.message}`;
  if (sent.has(key) || sent.size >= 20) return;
  sent.add(key);
  // Unreachable-API errors are already obvious to the person and would only add noise.
  if (e.message.startsWith("Can't reach the KIKI API")) return;
  fetch(`${API_URL}/errors`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ kind: e.name || "Error", message: e.message.slice(0, 4000) || "(no message)", stack: e.stack?.slice(0, 20000) ?? null, url: window.location.href.slice(0, 1000) }),
    keepalive: true,
  }).catch(() => {});
}
