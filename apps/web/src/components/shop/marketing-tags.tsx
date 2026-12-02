"use client";

import { usePathname } from "next/navigation";
import { useEffect } from "react";
import { captureAttribution, loadPixels, setConsent, track, useConsent } from "@/lib/tracking";
import type { PublicBusiness } from "@/lib/types";

/** Tracked-link attribution, the cookie banner, and the store's ad pixels (only with consent). */
export function MarketingTags({ business }: { business: PublicBusiness }) {
  const host = business.hostname;
  const pathname = usePathname();
  const consent = useConsent(host);
  const hasPixels = !!(business.meta_pixel_id || business.google_tag_id || business.tiktok_pixel_id);

  // Counting a tracked visit uses no cookies or pixels, so it doesn't need consent.
  useEffect(() => captureAttribution(host), [host, pathname]);

  useEffect(() => {
    if (!hasPixels || consent !== "granted") return;
    loadPixels({ meta: business.meta_pixel_id, google: business.google_tag_id, tiktok: business.tiktok_pixel_id });
    track("PageView");
  }, [hasPixels, consent, pathname, business.meta_pixel_id, business.google_tag_id, business.tiktok_pixel_id]);

  if (!hasPixels || consent !== null) return null;
  return (
    <div role="dialog" aria-label="Cookies" className="fixed inset-x-3 bottom-3 z-50 mx-auto max-w-2xl rounded-xl bg-white p-4 shadow-lg ring-1 ring-slate-200 sm:flex sm:items-center sm:gap-4">
      <p className="text-sm text-slate-600">
        {business.name} uses cookies to measure its ads and show you relevant ones on Instagram, Facebook and other sites.
      </p>
      <div className="mt-3 flex shrink-0 gap-2 sm:mt-0">
        <button onClick={() => setConsent(host, "denied")} className="rounded-lg px-3 py-2 text-sm font-semibold text-slate-600 ring-1 ring-slate-300 hover:bg-slate-50">
          Decline
        </button>
        <button onClick={() => setConsent(host, "granted")} className="rounded-lg bg-[var(--store)] px-3 py-2 text-sm font-semibold text-white hover:opacity-90">
          Accept
        </button>
      </div>
    </div>
  );
}
