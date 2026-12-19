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

/**
 * The Newsletter sign-up block on a KIKI Studio page: a heading, a line, the email (and if asked, the name) box and
 * a button, in the design's brand color. Sign-ups join the business's subscriber list (Marketing → Newsletters),
 * marked as from their site, and get a welcome email with an unsubscribe link.
 */
export function NewsletterSection({ host, storeName, title, text, button, askName, preview }: {
  host: string; storeName: string; title?: string; text?: string; button?: string; askName?: boolean; preview?: boolean;
}) {
  const [email, setEmail] = useState("");
  const [name, setName] = useState("");
  const [state, setState] = useState<"idle" | "busy" | "done" | "error">("idle");

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (preview) return;
    setState("busy");
    try {
      await shopApi(host, "/newsletter", { method: "POST", body: JSON.stringify({ email, name: askName && name.trim() ? name.trim() : undefined, source: "site" }) });
      setState("done");
    } catch {
      setState("error");
    }
  }

  return (
    <section className="mx-auto max-w-2xl px-6 py-12 text-center">
      <h2 className="text-2xl font-bold sm:text-3xl">{title || "Get news and offers"}</h2>
      <p className="mt-2 text-slate-600">{text || `New arrivals, events and deals from ${storeName}. Unsubscribe anytime.`}</p>
      {state === "done" ? (
        <p className="mt-6 font-semibold text-emerald-700" role="status">You&apos;re on the list. Check your inbox.</p>
      ) : (
        <form onSubmit={submit} className="mx-auto mt-6 flex max-w-lg flex-col gap-2 sm:flex-row">
          {askName && (
            <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Your name" aria-label="Your name" autoComplete="given-name" maxLength={120}
              className="min-w-0 rounded-lg border-0 px-3 py-2.5 ring-1 ring-slate-300 focus:ring-2 focus:ring-[var(--store)] focus:outline-none sm:w-40" />
          )}
          <input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@example.com" aria-label="Your email" autoComplete="email"
            className="min-w-0 flex-1 rounded-lg border-0 px-3 py-2.5 ring-1 ring-slate-300 focus:ring-2 focus:ring-[var(--store)] focus:outline-none" />
          <button type="submit" disabled={state === "busy"} className="shrink-0 rounded-lg bg-[var(--store)] px-5 py-2.5 font-semibold text-white! hover:opacity-90 disabled:opacity-60">
            {state === "busy" ? "Signing up…" : button || "Sign up"}
          </button>
        </form>
      )}
      {state === "error" && <p className="mt-3 text-sm text-rose-700" role="alert">Something went wrong. Please try again.</p>}
    </section>
  );
}
