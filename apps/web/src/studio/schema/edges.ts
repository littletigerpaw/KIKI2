/**
 * Shaped section edges: a section's top or bottom drawn as a wave, curve, slant… The shape is painted in the color of
 * what's next to it (the next or previous section, or the page), so the section itself looks shaped.
 */
import type { DesignDocument, Style } from "./schema";
import { EDGE_SHAPES } from "./schema";
import { resolveColor } from "./swatches";

export type EdgeShape = (typeof EDGE_SHAPES)[number];
export type Edge = NonNullable<NonNullable<Style["edges"]>["bottom"]>;

export const EDGE_LABELS: Record<EdgeShape, string> = {
  wave: "Wave", waves: "Layered waves", curve: "Curve", arch: "Arch", slant: "Slant", triangle: "Point", zigzag: "Zigzag", drips: "Drips",
};

/**
 * The shape as SVG paths in a 1200 × 120 box, for a BOTTOM edge (the painted part is at the bottom; a top edge is the
 * same flipped upside down). Each path: [d, opacity].
 */
export function edgePaths(shape: EdgeShape): [string, number][] {
  switch (shape) {
    case "wave": return [["M0,64 C200,120 400,120 600,64 C800,8 1000,8 1200,64 L1200,120 L0,120 Z", 1]];
    case "waves": return [
      ["M0,40 C250,110 450,0 700,50 C900,90 1050,20 1200,40 L1200,120 L0,120 Z", 0.35],
      ["M0,70 C200,20 450,110 700,70 C900,40 1050,100 1200,64 L1200,120 L0,120 Z", 0.6],
      ["M0,92 C300,60 500,120 800,92 C1000,72 1100,100 1200,90 L1200,120 L0,120 Z", 1],
    ];
    case "curve": return [["M0,0 Q600,200 1200,0 L1200,120 L0,120 Z", 1]];
    case "arch": return [["M0,120 Q600,-80 1200,120 Z", 1]];
    case "slant": return [["M0,120 L1200,0 L1200,120 Z", 1]];
    case "triangle": return [["M0,0 L600,110 L1200,0 L1200,120 L0,120 Z", 1]];
    case "zigzag": {
      const teeth = 24, w = 1200 / teeth;
      let d = "M0,120 L0,60";
      for (let i = 0; i < teeth; i++) d += ` L${Math.round(i * w + w / 2)},120 L${Math.round((i + 1) * w)},60`;
      return [[d + " L1200,120 Z", 1]];
    }
    case "drips": {
      // Rounded drops of the section hanging into the next one (carved out of the painted part)
      let d = "M0,12";
      for (const [cx, depth] of [[60, 70], [190, 40], [300, 95], [430, 55], [560, 30], [680, 85], [810, 45], [930, 100], [1060, 60], [1160, 35]] as const) {
        d += ` L${cx - 28},12 C${cx - 28},${depth} ${cx + 28},${depth} ${cx + 28},12`;
      }
      return [[`${d} L1200,12 L1200,120 L0,120 Z`, 1]];
    }
  }
}

/**
 * The color an edge cuts into: its own, else the neighbouring block in the same parent (the next one for a bottom edge,
 * the previous for a top edge) if it has a background color, else the parent's, else the site's background.
 */
export function edgeColor(doc: DesignDocument, nodeId: string, side: "top" | "bottom", edge: Edge): string {
  const own = resolveColor(doc, edge.color);
  if (own) return own;
  const parent = Object.values(doc.nodes).find((n) => n.children.includes(nodeId));
  if (parent) {
    const i = parent.children.indexOf(nodeId);
    const sibling = doc.nodes[parent.children[side === "bottom" ? i + 1 : i - 1] ?? ""];
    const sib = resolveColor(doc, sibling?.style.backgroundColor);
    if (sib) return sib;
    // Up the tree: the nearest box with a background color
    let p: typeof parent | undefined = parent;
    const seen = new Set<string>();
    while (p && !seen.has(p.id)) {
      seen.add(p.id);
      const c = resolveColor(doc, p.style.backgroundColor);
      if (c) return c;
      const id: string = p.id;
      p = Object.values(doc.nodes).find((n) => n.children.includes(id));
    }
  }
  return resolveColor(doc, "$background") ?? "#ffffff";
}
