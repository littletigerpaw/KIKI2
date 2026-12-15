"use server";

import { redirect } from "next/navigation";
import { tryUnlock } from "@/lib/page-locks";
import { toHost } from "@/lib/store";

export interface UnlockState { error?: string }

/** The password screen's form: the right password opens the page (and keeps it open for 30 days). */
export async function unlockPage(target: { host: string; pageId: string; back: string }, _prev: UnlockState, form: FormData): Promise<UnlockState> {
  const password = String(form.get("password") ?? "").slice(0, 100);
  if (!password) return { error: "Type the password" };
  const result = await tryUnlock(toHost(target.host), target.pageId.slice(0, 64), password);
  if (result === "wrong") return { error: "That password isn't right" };
  if (result === "busy") return { error: "Too many tries. Wait a minute and try again." };
  if (result === "error") return { error: "Something went wrong. Try again." };
  // Back to the same page on this site (only a path here, never another site)
  redirect(/^\/(?!\/)[^\s\\]*$/.test(target.back) ? target.back : "/");
}
