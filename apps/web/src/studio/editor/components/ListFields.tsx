/**
 * The List block's settings: the lines (one per line in a box, so typing, pasting and reordering are just text),
 * the mark before each line, a circle behind it, its color, columns and spacing.
 */
import { LIST_MARKERS, iconLabel, type DesignNode } from "@kiki-studio/schema";
import { IconSvg } from "@kiki-studio/renderer";
import { IconPicker } from "./IconPicker";
import { useEditor } from "../context";
import { CheckField, Field, SelectField, TextField } from "./fields";

type ListNode = Extract<DesignNode, { type: "list" }>;
type Marker = (typeof LIST_MARKERS)[number];

const MARKER_LOOK: Record<Marker, [mark: string, name: string]> = {
  check: ["✓", "Ticks"], dot: ["•", "Dots"], number: ["1", "Numbers"], arrow: ["→", "Arrows"],
  star: ["★", "Stars"], heart: ["♥", "Hearts"], cross: ["✕", "Crosses"], icon: ["◇", "An icon"], custom: ["☺", "Your own"],
};

/** Pasted lists keep their words, not their old bullets ("- ", "• ", "1. ", "☐ "). */
export const cleanPasted = (text: string) =>
  text.replace(/\r\n?/g, "\n").split("\n").map((l) => l.replace(/^\s*(?:[-*•·●▪◦✓✔☐☑✗✕→]|\d{1,2}[.)])\s+/, "").trimEnd()).join("\n");

export function ListFields({ node }: { node: ListNode }) {
  const setProps = useEditor((s) => s.setProps);
  const p = node.props;
  const set = (patch: Partial<ListNode["props"]>) => setProps(node.id, patch);
  const setLines = (text: string) => set({ items: text.split("\n").slice(0, 40).map((l) => l.slice(0, 300)) });
  const count = p.items.filter((i) => i.trim()).length;
  return (
    <>
      <Field label="The list (one per line)">
        <textarea className="bs-input bs-list-lines" rows={Math.min(12, Math.max(4, p.items.length + 1))} value={p.items.join("\n")}
          onChange={(e) => setLines(e.target.value)}
          onPaste={(e) => {
            const pasted = e.clipboardData.getData("text/plain");
            if (!pasted.includes("\n")) return;
            e.preventDefault();
            const el = e.currentTarget;
            setLines(el.value.slice(0, el.selectionStart) + cleanPasted(pasted) + el.value.slice(el.selectionEnd));
          }} />
      </Field>
      <p className="bs-hint" style={{ marginTop: 0 }}>{count} line{count === 1 ? "" : "s"}{p.items.length >= 40 ? " (the most a list holds)" : ""}. Paste a list from anywhere: its old bullets are left out.</p>
      <Field label="Mark before each line">
        <div className="bs-list-marks" role="group" aria-label="Mark before each line">
          {LIST_MARKERS.map((m) => (
            <button key={m} type="button" className={p.marker === m ? "is-on" : undefined} aria-pressed={p.marker === m} title={MARKER_LOOK[m][1]}
              onClick={() => set(m === "icon" && !p.lineIcon ? { marker: m, lineIcon: "circle-check" } : { marker: m })}>
              <b aria-hidden>{m === "custom" && p.custom ? p.custom : m === "icon" && p.lineIcon ? <IconSvg name={p.lineIcon} size={16} /> : MARKER_LOOK[m][0]}</b><small>{MARKER_LOOK[m][1]}</small>
            </button>
          ))}
        </div>
      </Field>
      {p.marker === "icon" && (
        <div className="bs-field">
          <span className="bs-field-label">The icon: {p.lineIcon ? iconLabel(p.lineIcon) : "choose one"}</span>
          <IconPicker value={p.lineIcon} onChange={(lineIcon) => set({ lineIcon })} />
        </div>
      )}
      {p.marker === "custom" && (
        <TextField label="Your mark (an emoji or symbol)" value={p.custom ?? ""} onChange={(v) => set({ custom: [...v.trim()].slice(0, 2).join("").slice(0, 4) || undefined })} />
      )}
      <CheckField label="In a circle" checked={!!p.circle} onChange={(circle) => set({ circle })} />
      <CheckField label="Mark in the site's main color" checked={p.accent} onChange={(accent) => set({ accent })} />
      <div className="bs-row">
        <SelectField label="Columns" value={p.columns} onChange={(columns) => set({ columns })}
          options={[{ value: 1, label: "1" }, { value: 2, label: "2" }, { value: 3, label: "3" }]} />
        <SelectField label="Space between" value={p.spacing} onChange={(spacing) => set({ spacing })}
          options={[{ value: "tight", label: "Tight" }, { value: "normal", label: "Normal" }, { value: "roomy", label: "Roomy" }]} />
      </div>
      {p.columns > 1 && <p className="bs-hint">On phones it's always one column.</p>}
    </>
  );
}
