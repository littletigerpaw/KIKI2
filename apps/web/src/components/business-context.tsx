"use client";

import { createContext, use, useContext } from "react";
import { api } from "@/lib/api";
import type { BusinessDetail } from "@/lib/types";

// One request per business, shared by every attempt to draw the page. React can throw away a page that
// hasn't finished drawing and start again; without this, each fresh start asked the API again (hundreds
// of times in a row on a slow load). Reused for a few seconds, so a revisit later still gets fresh data.
const REUSE_MS = 5000;
const inFlight = new Map<string, { at: number; promise: Promise<BusinessDetail> }>();

export function loadBusinessOnce(businessId: string): Promise<BusinessDetail> {
  const hit = inFlight.get(businessId);
  if (hit && Date.now() - hit.at < REUSE_MS) return hit.promise;
  const promise = api<BusinessDetail>(`/businesses/${businessId}`);
  promise.catch(() => {}); // the page shows the error; don't also report it as unhandled
  inFlight.set(businessId, { at: Date.now(), promise });
  return promise;
}

// The business being managed, loaded once by its layout and shared by every tab.
// `useBusiness()` waits (suspends) until it has loaded.
export const BusinessContext = createContext<{
  loaded: Promise<BusinessDetail>;
  override?: BusinessDetail;
  setBusiness: (b: BusinessDetail) => void;
} | null>(null);

export function useBusiness() {
  const value = useContext(BusinessContext);
  if (!value) throw new Error("useBusiness must be used inside a business page");
  const fetched = use(value.loaded);
  return { business: value.override ?? fetched, setBusiness: value.setBusiness };
}
