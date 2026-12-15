"use client";

// Ad tracking on store pages:
// - consent: pixels load only after the visitor agrees (stored per store)
// - events: page views, product views, add to cart, checkout and purchase go to Meta, Google
//   and TikTok, whichever the store set up
// - attribution: a visit through a tracked link (utm_source / utm_campaign) is counted, and
//   remembered for 30 days so an order placed later credits that link

import { useSyncExternalStore } from "react";
import { API_URL } from "./config";
import { consentKey } from "./consent-key";

type Consent = "granted" | "denied";
const attributionKey = (host: string) => `kiki.attribution:${host}`;
const ATTRIBUTION_DAYS = 30;
const listeners = new Set<() => void>();

export function getConsent(host: string): Consent | null {
  return typeof window === "undefined" ? null : (localStorage.getItem(consentKey(host)) as Consent | null);
}

export function setConsent(host: string, value: Consent) {
  localStorage.setItem(consentKey(host), value);
  listeners.forEach((l) => l());
  window.dispatchEvent(new Event("ks-consent")); // KIKI Studio's waiting videos and maps load (or stay waiting)
}

export function useConsent(host: string): Consent | null | undefined {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => getConsent(host),
    () => undefined,
  );
}

// ---------- Events ----------

type Win = Window & {
  fbq?: (...args: unknown[]) => void;
  gtag?: (...args: unknown[]) => void;
  ttq?: { track: (...args: unknown[]) => void; page: () => void };
};

export interface EventData {
  value_cents?: number;
  ids?: string[];
  quantity?: number;
}

const GOOGLE_NAMES: Record<string, string> = {
  ViewContent: "view_item",
  AddToCart: "add_to_cart",
  InitiateCheckout: "begin_checkout",
  Purchase: "purchase",
};

/** Sends one shopping event to every ad platform the store loaded (nothing without consent). */
export function track(event: "PageView" | "ViewContent" | "AddToCart" | "InitiateCheckout" | "Purchase", data: EventData = {}) {
  if (typeof window === "undefined") return;
  const w = window as Win;
  const value = data.value_cents !== undefined ? data.value_cents / 100 : undefined;
  if (event === "PageView") {
    w.fbq?.("track", "PageView");
    w.ttq?.page();
    return; // Google's tag counts page views on its own
  }
  const meta = { value, currency: "USD", content_ids: data.ids, content_type: "product", num_items: data.quantity };
  w.fbq?.("track", event, meta);
  w.ttq?.track(event === "InitiateCheckout" ? "InitiateCheckout" : event === "Purchase" ? "CompletePayment" : event, {
    value,
    currency: "USD",
    contents: data.ids?.map((id) => ({ content_id: id })),
  });
  w.gtag?.("event", GOOGLE_NAMES[event], { value, currency: "USD", items: data.ids?.map((id) => ({ item_id: id })) });
}

// ---------- Loading the platforms' scripts ----------

const ID_PATTERNS = {
  meta: /^\d{10,20}$/,
  google: /^(G|AW|GT)-[A-Z0-9]{4,16}$/,
  tiktok: /^[A-Z0-9]{15,30}$/,
};

function addScript(src: string) {
  const s = document.createElement("script");
  s.async = true;
  s.src = src;
  document.head.appendChild(s);
}

/** Loads each platform's official script once. IDs are re-checked here before use. */
export function loadPixels(ids: { meta?: string | null; google?: string | null; tiktok?: string | null }) {
  const w = window as Win & { _kikiPixels?: boolean; dataLayer?: unknown[]; TiktokAnalyticsObject?: string };
  if (w._kikiPixels) return;
  w._kikiPixels = true;

  if (ids.meta && ID_PATTERNS.meta.test(ids.meta)) {
    // Meta's base code: queue calls until fbevents.js loads and replays them.
    type Fbq = ((...args: unknown[]) => void) & {
      callMethod?: (...args: unknown[]) => void;
      queue: unknown[];
      push: Fbq;
      loaded: boolean;
      version: string;
    };
    const fbq = function (...args: unknown[]) {
      if (fbq.callMethod) fbq.callMethod(...args);
      else fbq.queue.push(args);
    } as Fbq;
    fbq.queue = [];
    fbq.push = fbq;
    fbq.loaded = true;
    fbq.version = "2.0";
    Object.assign(w, { fbq, _fbq: fbq });
    addScript("https://connect.facebook.net/en_US/fbevents.js");
    fbq("init", ids.meta);
  }
  if (ids.google && ID_PATTERNS.google.test(ids.google)) {
    w.dataLayer = w.dataLayer || [];
    w.gtag = function gtag() {
      // gtag needs the real `arguments` object
      // eslint-disable-next-line prefer-rest-params
      w.dataLayer!.push(arguments);
    };
    w.gtag("js", new Date());
    w.gtag("config", ids.google);
    addScript(`https://www.googletagmanager.com/gtag/js?id=${encodeURIComponent(ids.google)}`);
  }
  if (ids.tiktok && ID_PATTERNS.tiktok.test(ids.tiktok)) {
    // TikTok's base code: a queue with the same shape events.js expects.
    const ttq = [] as unknown as unknown[][] & Record<string, unknown>;
    const methods = ["page", "track", "identify", "instances", "debug", "on", "off", "once", "ready", "alias", "group", "enableCookie", "disableCookie"];
    for (const method of methods) ttq[method] = (...args: unknown[]) => ttq.push([method, ...args]);
    const id = ids.tiktok;
    const src = "https://analytics.tiktok.com/i18n/pixel/events.js";
    const loaded = Object.assign([] as unknown[], { _u: src });
    Object.assign(ttq, { _i: { [id]: loaded }, _t: { [id]: Date.now() }, _o: { [id]: {} } });
    w.TiktokAnalyticsObject = "ttq";
    Object.assign(w, { ttq });
    addScript(`${src}?sdkid=${encodeURIComponent(id)}&lib=ttq`);
  }
}

// ---------- Attribution ----------

export interface Attribution {
  source: string;
  campaign: string | null;
}

const clean = (v: string | null, max: number) => {
  const s = (v ?? "").trim().toLowerCase().replace(/\s+/g, "-");
  return s && s.length <= max && /^[a-z0-9_.-]+$/.test(s) ? s : null;
};

/** If this page was opened from a tracked link, remember it and count the visit (once per session). */
export function captureAttribution(host: string) {
  const params = new URLSearchParams(window.location.search);
  const source = clean(params.get("utm_source"), 40);
  if (!source) return;
  const campaign = clean(params.get("utm_campaign"), 60);
  localStorage.setItem(attributionKey(host), JSON.stringify({ source, campaign, at: Date.now() }));

  const seenKey = `kiki.visit:${host}:${source}:${campaign ?? ""}`;
  if (sessionStorage.getItem(seenKey)) return;
  sessionStorage.setItem(seenKey, "1");
  fetch(`${API_URL}/public/visit?host=${encodeURIComponent(host)}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ source, campaign }),
    keepalive: true,
  }).catch(() => {});
}

/** The tracked link this shopper last came from, if within 30 days. */
export function getAttribution(host: string): Attribution | null {
  try {
    const saved = JSON.parse(localStorage.getItem(attributionKey(host)) ?? "null");
    if (!saved || Date.now() - saved.at > ATTRIBUTION_DAYS * 86400000) return null;
    return { source: saved.source, campaign: saved.campaign ?? null };
  } catch {
    return null;
  }
}
