import type { Fragment } from "@kiki-studio/schema";
import type { SavedSection } from "./context";

// Saved sections kept in this browser, when the host app doesn't store them.
const KEY = "kiki-studio:saved-sections";

export function loadLocal(): SavedSection[] {
  try {
    const list = JSON.parse(localStorage.getItem(KEY) ?? "[]");
    return Array.isArray(list) ? list : [];
  } catch {
    return [];
  }
}

export function saveLocal(list: SavedSection[]) {
  try {
    localStorage.setItem(KEY, JSON.stringify(list.slice(0, 60)));
  } catch {
    // full or blocked: they stay for this session
  }
}

export function newLocal(name: string, fragment: Fragment): SavedSection {
  return { id: `local_${Date.now().toString(36)}`, name, fragment };
}
