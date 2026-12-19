/**
 * A section's background pattern: small swatches of each (dots, polka dots, grid, lines, diagonal stripes, checks),
 * then how strong and how big. Patterns take the section's text color, so they suit light and dark sections.
 */
import { PATTERNS, type DesignNode, type Style } from "@kiki-studio/schema";
import { patternLayers } from "@kiki-studio/renderer";
import { useEditor } from "../context";
import { SelectField } from "./fields";

type Pattern = NonNullable<Style["pattern"]>;
const NAMES: Record<Pattern["kind"], string> = { dots: "Dots", polka: "Polka dots", grid: "Grid", lines: "Lines", diagonal: "Stripes", checks: "Checks" };

const swatch = (kind: Pattern["kind"]) => {
  const l = patternLayers({ kind, strength: "strong", size: "small" });
  return { backgroundImage: l.map((x) => x[0]).join(","), backgroundSize: l.map((x) => x[1]).join(","), backgroundPosition: l.map((x) => x[2]).join(",") };
};

export function PatternPicker({ node }: { node: DesignNode }) {
  const setStyle = useEditor((s) => s.setStyle);
  const p = node.style.pattern;
  const set = (pattern: Pattern | undefined) => setStyle(node.id, { pattern });
  return (
    <div className="bs-field">
      <span className="bs-field-label">Pattern</span>
      <div className="bs-patterns" role="radiogroup" aria-label="Background pattern">
        <button type="button" role="radio" aria-checked={!p} className={!p ? "is-on" : undefined} onClick={() => set(undefined)}>
          <span className="bs-pattern-none" aria-hidden>∅</span><small>None</small>
        </button>
        {PATTERNS.map((k) => (
          <button key={k} type="button" role="radio" aria-checked={p?.kind === k} className={p?.kind === k ? "is-on" : undefined}
            onClick={() => set({ kind: k, strength: p?.strength ?? "light", ...(p?.size ? { size: p.size } : {}) })}>
            <span className="bs-pattern-sw" style={swatch(k)} aria-hidden /><small>{NAMES[k]}</small>
          </button>
        ))}
      </div>
      {p && (
        <div className="bs-row">
          <SelectField label="Strength" value={p.strength} onChange={(strength) => set({ ...p, strength })}
            options={[{ value: "light", label: "Light" }, { value: "medium", label: "Medium" }, { value: "strong", label: "Strong" }]} />
          <SelectField label="Size" value={p.size ?? "medium"} onChange={(size) => set({ ...p, size: size === "medium" ? undefined : size })}
            options={[{ value: "small", label: "Small" }, { value: "medium", label: "Medium" }, { value: "large", label: "Large" }]} />
        </div>
      )}
      {p && <p className="bs-hint" style={{ marginTop: 0 }}>It's drawn in the section's text color, so it works on light and dark backgrounds.</p>}
    </div>
  );
}
