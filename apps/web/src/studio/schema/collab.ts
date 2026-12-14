/**
 * Live editing with others: a change is sent as a patch of the blocks that changed (whole blocks, by ID) and the
 * top-level parts of the design that changed (pages, theme, components…). Applying someone's patch replaces those
 * blocks and parts: if two people change the same block at the same moment, the later change wins.
 * Designs are never edited in place, so "changed" is simply "a different object".
 */
import type { DesignDocument, DesignNode } from "./schema";

export interface Patch {
  nodes?: Record<string, DesignNode | null>; // null = removed
  top?: Record<string, unknown>; // top-level parts; null = removed
}

const SKIP = new Set(["nodes", "id", "version"]);

/** What changed from `before` to `after` (null when nothing did). */
export function makePatch(before: DesignDocument, after: DesignDocument): Patch | null {
  if (before === after) return null;
  const nodes: Record<string, DesignNode | null> = {};
  if (before.nodes !== after.nodes) {
    for (const [id, n] of Object.entries(after.nodes)) if (before.nodes[id] !== n) nodes[id] = n;
    for (const id of Object.keys(before.nodes)) if (!(id in after.nodes)) nodes[id] = null;
  }
  const top: Record<string, unknown> = {};
  const a = before as unknown as Record<string, unknown>, b = after as unknown as Record<string, unknown>;
  for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) {
    if (SKIP.has(k) || a[k] === b[k]) continue;
    if (JSON.stringify(a[k]) === JSON.stringify(b[k])) continue;
    top[k] = b[k] === undefined ? null : b[k];
  }
  const patch: Patch = {};
  if (Object.keys(nodes).length) patch.nodes = nodes;
  if (Object.keys(top).length) patch.top = top;
  return patch.nodes || patch.top ? patch : null;
}

/** The design with someone else's patch applied. */
export function applyPatch(doc: DesignDocument, patch: Patch): DesignDocument {
  let out = doc;
  if (patch.nodes) {
    const nodes = { ...doc.nodes };
    for (const [id, n] of Object.entries(patch.nodes)) {
      if (n === null) delete nodes[id];
      else nodes[id] = n;
    }
    out = { ...out, nodes };
  }
  if (patch.top) {
    const next = { ...out } as unknown as Record<string, unknown>;
    for (const [k, v] of Object.entries(patch.top)) {
      if (SKIP.has(k)) continue;
      if (v === null) delete next[k];
      else next[k] = v;
    }
    out = next as unknown as DesignDocument;
  }
  return out.pages?.length ? out : doc;
}
