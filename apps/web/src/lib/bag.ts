"use client";

import { useSyncExternalStore } from "react";

// A restaurant order being put together, kept in the browser per store until it's placed.
export interface BagLine {
  key: string; // the same item with the same choices and notes is one line
  item_id: string;
  name: string; // for showing the bag before it's priced
  quantity: number;
  choices: { group: string; options: string[] }[];
  notes: string | null;
}

const EMPTY: BagLine[] = [];
const storageKey = (host: string) => `kiki.bag:${host}`;
const listeners = new Set<() => void>();
const cache = new Map<string, { raw: string | null; bag: BagLine[] }>();

function read(host: string): BagLine[] {
  const raw = localStorage.getItem(storageKey(host));
  const cached = cache.get(host);
  if (cached && cached.raw === raw) return cached.bag;
  let bag = EMPTY;
  try {
    if (raw) bag = JSON.parse(raw);
  } catch {}
  cache.set(host, { raw, bag });
  return bag;
}

function write(host: string, bag: BagLine[]) {
  if (bag.length) localStorage.setItem(storageKey(host), JSON.stringify(bag));
  else localStorage.removeItem(storageKey(host));
  listeners.forEach((l) => l());
}

export function useBag(host: string): BagLine[] | undefined {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      window.addEventListener("storage", l);
      return () => {
        listeners.delete(l);
        window.removeEventListener("storage", l);
      };
    },
    () => read(host),
    () => undefined,
  );
}

export function addToBag(host: string, line: Omit<BagLine, "key">) {
  const key = JSON.stringify([line.item_id, line.choices, line.notes]);
  const bag = read(host);
  const existing = bag.find((l) => l.key === key);
  write(
    host,
    existing
      ? bag.map((l) => (l.key === key ? { ...l, quantity: Math.min(l.quantity + line.quantity, 50) } : l))
      : [...bag, { ...line, key }],
  );
}

export function setBagQuantity(host: string, key: string, quantity: number) {
  const bag = read(host);
  write(host, quantity <= 0 ? bag.filter((l) => l.key !== key) : bag.map((l) => (l.key === key ? { ...l, quantity: Math.min(quantity, 50) } : l)));
}

export function clearBag(host: string) {
  write(host, []);
}

export const TAG_LABELS: Record<string, string> = {
  vegan: "🌱 Vegan",
  vegetarian: "🥕 Vegetarian",
  gluten_free: "Gluten-free",
  dairy_free: "Dairy-free",
  spicy: "🌶 Spicy",
  nuts: "Contains nuts",
  halal: "Halal",
  kosher: "Kosher",
  popular: "★ Popular",
  new: "New",
};
