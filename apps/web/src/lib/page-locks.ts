import { cookies } from "next/headers";
import { API_URL } from "./config";
import { serverHeaders } from "./store";

/** The cookie holding a visitor's unlock token for one password-protected page. */
export const unlockCookie = (pageId: string) => `kiki_unlock_${pageId.replace(/[^A-Za-z0-9_-]/g, "").slice(0, 64)}`;

/** The visitor's unlock token for this page, if they entered its password before. */
export async function unlockToken(pageId: string): Promise<string | null> {
  return (await cookies()).get(unlockCookie(pageId))?.value ?? null;
}

/** Asks KIKI whether the password is right; on success the visitor keeps the page open for 30 days. */
export async function tryUnlock(host: string, pageId: string, password: string): Promise<"ok" | "wrong" | "busy" | "error"> {
  try {
    const res = await fetch(`${API_URL}/public/site/unlock?host=${encodeURIComponent(host)}`, {
      method: "POST", cache: "no-store",
      headers: { ...serverHeaders(), "Content-Type": "application/json" },
      body: JSON.stringify({ page_id: pageId, password }),
    });
    if (res.status === 429) return "busy";
    if (!res.ok) return res.status === 403 ? "wrong" : "error";
    const { token } = (await res.json()) as { token: string };
    (await cookies()).set(unlockCookie(pageId), token, {
      httpOnly: true, sameSite: "lax", path: "/", maxAge: 30 * 86400, secure: process.env.NODE_ENV === "production",
    });
    return "ok";
  } catch {
    return "error";
  }
}
