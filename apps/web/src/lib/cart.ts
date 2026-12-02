"use client";

import { useSyncExternalStore } from "react";

// The shopper's cart, kept in the browser per store until they check out.
export interface Cart {
  items: { product_id: string; quantity: number }[];
  code: string | null;
}

const EMPTY: Cart = { items: [], code: null };
const key = (host: string) => `kiki.cart:${host}`;
const listeners = new Set<() => void>();
const cache = new Map<string, { raw: string | null; cart: Cart }>();

function subscribe(listener: () => void) {
  listeners.add(listener);
  window.addEventListener("storage", listener);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", listener);
  };
}

function read(host: string): Cart {
  const raw = window.localStorage.getItem(key(host));
  const cached = cache.get(host);
  if (cached && cached.raw === raw) return cached.cart; // same object, so React doesn't re-render
  let cart = EMPTY;
  try {
    if (raw) cart = JSON.parse(raw);
  } catch {}
  cache.set(host, { raw, cart });
  return cart;
}

function write(host: string, cart: Cart) {
  if (cart.items.length === 0 && !cart.code) window.localStorage.removeItem(key(host));
  else window.localStorage.setItem(key(host), JSON.stringify(cart));
  listeners.forEach((l) => l());
}

export function useCart(host: string): Cart | undefined {
  return useSyncExternalStore(subscribe, () => read(host), () => undefined);
}

export function addToCart(host: string, productId: string, quantity = 1) {
  const cart = read(host);
  const existing = cart.items.find((i) => i.product_id === productId);
  const items = existing
    ? cart.items.map((i) => (i.product_id === productId ? { ...i, quantity: Math.min(i.quantity + quantity, 99) } : i))
    : [...cart.items, { product_id: productId, quantity }];
  write(host, { ...cart, items });
}

export function setQuantity(host: string, productId: string, quantity: number) {
  const cart = read(host);
  const items =
    quantity <= 0
      ? cart.items.filter((i) => i.product_id !== productId)
      : cart.items.map((i) => (i.product_id === productId ? { ...i, quantity: Math.min(quantity, 99) } : i));
  write(host, { ...cart, items });
}

export function setCode(host: string, code: string | null) {
  write(host, { ...read(host), code: code?.trim() || null });
}

export function clearCart(host: string) {
  write(host, EMPTY);
}
