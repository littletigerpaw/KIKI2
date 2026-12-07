"use client";

import { useCallback, useSyncExternalStore } from "react";
import type { BusinessDetail, Workspace } from "@/lib/types";

/**
 * In store or Online store: the two halves of a business's dashboard.
 * - In store (Pro and Premium plans): KIKI Register, in-person sales, card readers, customer screens.
 * - Online store: the website, online orders, bookings and everything else online.
 * Owners and admins switch freely; staff work where they're assigned. The choice is remembered on
 * this device.
 */
export function workspacesFor(business: BusinessDetail): Workspace[] {
  const online: Workspace[] = business.workspace === "in_store" ? [] : ["online"];
  const inStore: Workspace[] = business.in_store && business.workspace !== "online" ? ["in_store"] : [];
  return [...inStore, ...online].length ? [...inStore, ...online] : ["online"];
}

const listeners = new Set<() => void>();
const subscribe = (fn: () => void) => {
  listeners.add(fn);
  return () => listeners.delete(fn);
};

export function useWorkspace(business: BusinessDetail): { current: Workspace | null; choices: Workspace[]; choose: (w: Workspace) => void } {
  const key = `kiki-workspace:${business.id}`;
  const choices = workspacesFor(business);
  const stored = useSyncExternalStore(subscribe, () => localStorage.getItem(key), () => null) as Workspace | null;
  const current = choices.length === 1 ? choices[0] : stored && choices.includes(stored) ? stored : null;
  const choose = useCallback((w: Workspace) => {
    localStorage.setItem(key, w);
    listeners.forEach((fn) => fn());
  }, [key]);
  return { current, choices, choose };
}
