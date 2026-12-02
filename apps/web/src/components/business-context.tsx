"use client";

import { createContext, use, useContext } from "react";
import type { BusinessDetail } from "@/lib/types";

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
