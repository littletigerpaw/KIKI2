"use client";

import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { captureAttribution, loadPixels, setConsent, track, useConsent } from "@/lib/tracking";
import type { PublicBusiness } from "@/lib/types";

/** Whether the page has KIKI Studio videos, maps or embeds waiting for the visitor's OK. */
function useWaitingContent(pathname: string): boolean {
  const [waiting, setWaiting] = useState(false);
  useEffect(() => {
    const look = () => setWaiting(!!document.querySelector("[data-ks-gate]"));
    look();
    const watch = new MutationObserver(look);
    watch.observe(document.body, { childList: true, subtree: true });
    return () => watch.disconnect();
  }, [pathname]);
  return waiting;
}

/** Tracked-link attribution, the cookie banner, and the store's ad pixels (only with consent). */
export function MarketingTags({ business }: { business: PublicBusiness }) {
  const host = business.hostname;
  const pathname = usePathname();
  const consent = useConsent(host);
  const hasPixels = !!(business.meta_pixel_id || business.google_tag_id || business.tiktok_pixel_id);
  const waiting = useWaitingContent(pathname);
  const [asking, setAsking] = useState(false); // "Cookie settings" was clicked

  // Counting a tracked visit uses no cookies or pixels, so it doesn't need consent.
  useEffect(() => captureAttribution(host), [host, pathname]);

  useEffect(() => {
    if (!hasPixels || consent !== "granted") return;
    loadPixels({ meta: business.meta_pixel_id, google: business.google_tag_id, tiktok: business.tiktok_pixel_id });
    track("PageView");
  }, [hasPixels, consent, pathname, business.meta_pixel_id, business.google_tag_id, business.tiktok_pixel_id]);

  // Any "Cookie settings" link (KIKI's footer, or one the owner placed in KIKI Studio) asks again
  useEffect(() => {
    const onClick = (e: MouseEvent) => {
      const link = (e.target as Element | null)?.closest?.("a[href$='#cookies']");
      if (!link) return;
      e.preventDefault();
      setAsking(true);
    };
    document.addEventListener("click", onClick);
    return () => document.removeEventListener("click", onClick);
  }, []);

  const choose = (value: "granted" | "denied") => {
    const before = consent;
    setAsking(false);
    setConsent(host, value);
    // Taking back a yes: reload, so ad pixels and outside content already loaded are gone
    if (before === "granted" && value === "denied") window.location.reload();
  };

  const show = asking || (consent === null && (hasPixels || waiting));
  if (!show) return null;
  const why = hasPixels && waiting
    ? "uses cookies to measure its ads, and shows videos and maps from other companies (like YouTube and Google) that can set their own"
    : hasPixels
      ? "uses cookies to measure its ads and show you relevant ones on Instagram, Facebook and other sites"
      : "shows videos, maps and other content from companies like YouTube and Google, which can set cookies";
  return (
    <div role="dialog" aria-label="Cookies" className="fixed inset-x-3 bottom-3 z-50 mx-auto max-w-2xl rounded-xl bg-white p-4 shadow-lg ring-1 ring-slate-200 sm:flex sm:items-center sm:gap-4">
      <p className="text-sm text-slate-600">
        {business.name} {why}.
        {asking && consent && <span className="mt-1 block text-xs text-slate-400">You chose {consent === "granted" ? "Accept" : "Decline"} before.</span>}
      </p>
      <div className="mt-3 flex shrink-0 gap-2 sm:mt-0">
        <button onClick={() => choose("denied")} className="rounded-lg px-3 py-2 text-sm font-semibold text-slate-600 ring-1 ring-slate-300 hover:bg-slate-50">
          Decline
        </button>
        <button onClick={() => choose("granted")} className="rounded-lg bg-[var(--store)] px-3 py-2 text-sm font-semibold text-white hover:opacity-90">
          Accept
        </button>
        {asking && (
          <button onClick={() => setAsking(false)} aria-label="Close, keeping my choice" className="px-2 text-slate-400 hover:text-slate-600">✕</button>
        )}
      </div>
    </div>
  );
}
