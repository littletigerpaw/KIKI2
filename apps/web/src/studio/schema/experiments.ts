/**
 * A/B tests: a block gets a B version; visitors see A or B (half each, the same one every visit) and the
 * test counts how often each reaches the goal. Picking the winner puts it on the page and ends the test.
 */
import { createId, findParentId } from "./ops";
import type { DesignDocument, DesignNode, Experiment } from "./schema";

/** The test a block belongs to (as the A block on the page, or as the top of its B version). */
export function experimentFor(doc: DesignDocument, nodeId: string): Experiment | undefined {
  return doc.experiments?.find((e) => e.nodeId === nodeId || e.variantId === nodeId);
}

/** The test whose B version holds this block (B's blocks aren't on any page). */
export function experimentHolding(doc: DesignDocument, nodeId: string): Experiment | undefined {
  let id: string | null = nodeId;
  for (let i = 0; id && i < 200; i++) {
    const e = doc.experiments?.find((x) => x.variantId === id);
    if (e) return e;
    id = findParentId(doc, id);
  }
  return undefined;
}

/** Starts a test on a block: B starts as an exact copy, to change however you like. */
export function startExperiment(doc: DesignDocument, nodeId: string, name: string): { doc: DesignDocument; experiment: Experiment } | null {
  if (!doc.nodes[nodeId] || !findParentId(doc, nodeId) || experimentFor(doc, nodeId) || (doc.experiments?.length ?? 0) >= 20) return null;
  const nodes = { ...doc.nodes };
  const copy = (id: string): string => {
    const n = doc.nodes[id]!;
    const newId = createId(n.type);
    nodes[newId] = { ...n, id: newId, children: n.children.filter((c) => doc.nodes[c]).map(copy) } as DesignNode;
    return newId;
  };
  const experiment: Experiment = {
    id: createId("exp"), name: name.trim().slice(0, 80) || "A/B test", nodeId, variantId: copy(nodeId), goal: "click", startedAt: new Date().toISOString(),
  };
  return { doc: { ...doc, nodes, experiments: [...(doc.experiments ?? []), experiment] }, experiment };
}

/** Ends a test keeping A or B on the page (the other version's blocks are removed). */
export function endExperiment(doc: DesignDocument, experimentId: string, keep: "a" | "b"): DesignDocument {
  const e = doc.experiments?.find((x) => x.id === experimentId);
  if (!e) return doc;
  const nodes = { ...doc.nodes };
  const drop = (id: string) => { const n = nodes[id]; if (!n) return; n.children.forEach(drop); delete nodes[id]; };
  const parentId = findParentId(doc, e.nodeId);
  if (keep === "b" && parentId && nodes[e.variantId]) {
    const parent = nodes[parentId]!;
    nodes[parentId] = { ...parent, children: parent.children.map((c) => (c === e.nodeId ? e.variantId : c)) } as DesignNode;
    drop(e.nodeId);
  } else {
    drop(e.variantId);
  }
  const experiments = (doc.experiments ?? []).filter((x) => x.id !== experimentId);
  return { ...doc, nodes, experiments: experiments.length ? experiments : undefined };
}

export function updateExperiment(doc: DesignDocument, experimentId: string, patch: Partial<Pick<Experiment, "name" | "goal" | "goalPage">>): DesignDocument {
  return { ...doc, experiments: (doc.experiments ?? []).map((e) => (e.id === experimentId ? { ...e, ...patch } : e)) };
}

/** Tests that can run: both versions exist and A is on a page. */
export function runningExperiments(doc: DesignDocument): Experiment[] {
  return (doc.experiments ?? []).filter((e) => doc.nodes[e.nodeId] && doc.nodes[e.variantId] && findParentId(doc, e.nodeId));
}

export interface VariantStats { views: number; conversions: number }

/** How likely B really does better than A (0..1), from what's been counted so far (a Bayesian estimate). */
export function chanceBBeatsA(a: VariantStats, b: VariantStats): number {
  const post = (s: VariantStats) => {
    const n = s.views + 2, p = (s.conversions + 1) / n;
    return { p, v: (p * (1 - p)) / (n + 1) };
  };
  const A = post(a), B = post(b);
  const z = (B.p - A.p) / Math.sqrt(A.v + B.v || 1e-9);
  // The normal distribution's CDF (Abramowitz–Stegun)
  const t = 1 / (1 + 0.2316419 * Math.abs(z));
  const d = 0.3989423 * Math.exp((-z * z) / 2);
  const tail = d * t * (0.3193815 + t * (-0.3565638 + t * (1.781478 + t * (-1.821256 + t * 1.330274))));
  return z >= 0 ? 1 - tail : tail;
}

/** Plain-words verdict for a test. */
export function verdict(a: VariantStats, b: VariantStats): { text: string; winner?: "a" | "b" } {
  if (a.views + b.views < 100) return { text: `Collecting visitors (${a.views + b.views} so far; at least 100 are needed to tell)` };
  const c = chanceBBeatsA(a, b);
  if (c >= 0.95) return { text: `B is very likely better (${Math.round(c * 100)}% chance)`, winner: "b" };
  if (c <= 0.05) return { text: `A is very likely better (${Math.round((1 - c) * 100)}% chance)`, winner: "a" };
  return { text: `No clear winner yet (${Math.round(c * 100)}% chance B is better)` };
}
