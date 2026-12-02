"use client";

import { useSyncExternalStore } from "react";

// Local development sign-in: the API accepts "dev:<email>" until Firebase is connected.
const KEY = "kiki.email";
const listeners = new Set<() => void>();

function subscribe(listener: () => void) {
  listeners.add(listener);
  window.addEventListener("storage", listener);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", listener);
  };
}

export function getEmail(): string | null {
  return typeof window === "undefined" ? null : window.localStorage.getItem(KEY);
}

export function signIn(email: string) {
  window.localStorage.setItem(KEY, email.trim().toLowerCase());
  listeners.forEach((l) => l());
}

export function signOut() {
  window.localStorage.removeItem(KEY);
  listeners.forEach((l) => l());
}

/** The signed-in email; `undefined` while it is still being read on first load. */
export function useEmail(): string | null | undefined {
  return useSyncExternalStore(subscribe, getEmail, () => undefined);
}

// Customers sign in to one store at a time, so their sign-in is kept per store address.
const customerKey = (host: string) => `kiki.customer:${host}`;

export function getCustomerEmail(host: string): string | null {
  return typeof window === "undefined" ? null : window.localStorage.getItem(customerKey(host));
}

export function setCustomerEmail(host: string, email: string | null) {
  if (email) window.localStorage.setItem(customerKey(host), email.trim().toLowerCase());
  else window.localStorage.removeItem(customerKey(host));
  listeners.forEach((l) => l());
}

/** The customer signed in at this store; `undefined` while still being read on first load. */
export function useCustomerEmail(host: string): string | null | undefined {
  return useSyncExternalStore(subscribe, () => getCustomerEmail(host), () => undefined);
}
