"use client";

import { useState, type FormEvent } from "react";
import { shopApi } from "@/lib/shop-api";

/** The store footer's "Get our news" form: people opt in to the business's emails here. */
export function NewsSignup({ host, storeName }: { host: string; storeName: string }) {
  const [email, setEmail] = useState("");
  const [state, setState] = useState<"idle" | "busy" | "done" | "error">("idle");

  async function submit(e: FormEvent) {
    e.preventDefault();
    setState("busy");
    try {
      await shopApi(host, "/newsletter", { method: "POST", body: JSON.stringify({ email }) });
      setState("done");
    } catch {
      setState("error");
    }
  }

  return (
    <div className="mx-auto flex max-w-6xl flex-col gap-3 px-6 pt-8 sm:flex-row sm:items-center sm:justify-between">
      <div>
        <p className="font-semibold text-slate-900">Get news and offers</p>
        <p className="text-sm text-slate-500">New arrivals, events and deals from {storeName}. Unsubscribe anytime.</p>
      </div>
      {state === "done" ? (
        <p className="text-sm font-semibold text-emerald-700">You&apos;re on the list. Check your inbox.</p>
      ) : (
        <form onSubmit={submit} className="flex w-full max-w-sm gap-2">
          <input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@example.com" aria-label="Your email"
            className="min-w-0 flex-1 rounded-lg border-0 px-3 py-2 text-sm ring-1 ring-slate-300 focus:ring-2 focus:ring-[var(--store)] focus:outline-none" />
          <button type="submit" disabled={state === "busy"} className="shrink-0 rounded-lg bg-[var(--store)] px-4 py-2 text-sm font-semibold text-white hover:opacity-90 disabled:opacity-60">
            {state === "busy" ? "…" : "Sign up"}
          </button>
        </form>
      )}
      {state === "error" && <p className="text-sm text-rose-700">Something went wrong. Please try again.</p>}
    </div>
  );
}
