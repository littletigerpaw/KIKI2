"use client";

import { useSyncExternalStore } from "react";

// Ordering at the table: the table from the QR code the guest scanned, remembered for this tab.
const key = (host: string) => `kiki.table:${host}`;
const listeners = new Set<() => void>();

export function rememberTable(host: string, table: string | null) {
  if (table) sessionStorage.setItem(key(host), table);
  else sessionStorage.removeItem(key(host));
  listeners.forEach((l) => l());
}

const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};

/** The table the guest is ordering for (null = not at a table). */
export function useTable(host: string): string | null {
  return useSyncExternalStore(subscribe, () => sessionStorage.getItem(key(host)), () => null);
}
