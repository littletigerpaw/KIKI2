"use client";

import { API_URL } from "@/lib/config";

/**
 * A FareHarbor partner tour's Book button. FareHarbor's overlay script (loaded on the tours
 * page) turns a click on a FareHarbor booking link into their live booking window on top of
 * our page. We only count the click; FareHarbor holds the seats and takes the booking.
 * Without the script, the link simply opens FareHarbor's booking page.
 */
export function OverlayBookButton({ host, partnerId, href }: { host: string; partnerId: string; href: string }) {
  function count() {
    const url = `${API_URL}/shop/partner-tours/${encodeURIComponent(partnerId)}/click?host=${encodeURIComponent(host)}`;
    if (!navigator.sendBeacon?.(url)) fetch(url, { method: "POST", keepalive: true }).catch(() => {});
  }
  return (
    <a href={href} onClick={count} className="rounded-lg bg-[var(--store)] px-4 py-2 text-sm font-semibold text-white hover:opacity-90">
      Book
    </a>
  );
}
