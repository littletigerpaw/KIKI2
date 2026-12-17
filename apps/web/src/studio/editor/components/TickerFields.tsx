/**
 * Scrolling text's settings: the words (one per line), what goes between them, speed, direction and capitals.
 * Colors, size and the band's height are under Style.
 */
import { TICKER_SEPARATORS, type DesignNode } from "@kiki-studio/schema";
import { useEditor } from "../context";
import { cleanPasted } from "./ListFields";
import { CheckField, Field, SelectField } from "./fields";

type TickerNode = Extract<DesignNode, { type: "ticker" }>;
type Separator = (typeof TICKER_SEPARATORS)[number];

const SEPARATOR_LOOK: Record<Separator, [mark: string, name: string]> = {
  star: ["✦", "Stars"], dot: ["•", "Dots"], diamond: ["◆", "Diamonds"], slash: ["/", "Slashes"], dash: ["—", "Dashes"], heart: ["♥", "Hearts"], none: ["␣", "Space"],
};

export function TickerFields({ node }: { node: TickerNode }) {
  const setProps = useEditor((s) => s.setProps);
  const p = node.props;
  const set = (patch: Partial<TickerNode["props"]>) => setProps(node.id, patch);
  const setLines = (text: string) => set({ items: text.split("\n").slice(0, 20).map((l) => l.slice(0, 120)) });
  return (
    <>
      <Field label="The words (one per line)">
        <textarea className="bs-input bs-list-lines" rows={Math.min(8, Math.max(3, p.items.length + 1))} value={p.items.join("\n")}
          onChange={(e) => setLines(e.target.value)}
          onPaste={(e) => {
            const pasted = e.clipboardData.getData("text/plain");
            if (!pasted.includes("\n")) return;
            e.preventDefault();
            const el = e.currentTarget;
            setLines(el.value.slice(0, el.selectionStart) + cleanPasted(pasted) + el.value.slice(el.selectionEnd));
          }} />
      </Field>
      <p className="bs-hint" style={{ marginTop: 0 }}>It moves on your site and in Preview; here it stays still so you can click it. Colors, size and height are under Style.</p>
      <Field label="Between the words">
        <div className="bs-list-marks" role="group" aria-label="Between the words">
          {TICKER_SEPARATORS.map((s) => (
            <button key={s} type="button" className={p.separator === s ? "is-on" : undefined} aria-pressed={p.separator === s} title={SEPARATOR_LOOK[s][1]}
              onClick={() => set({ separator: s })}>
              <b aria-hidden>{SEPARATOR_LOOK[s][0]}</b><small>{SEPARATOR_LOOK[s][1]}</small>
            </button>
          ))}
        </div>
      </Field>
      <div className="bs-row">
        <SelectField label="Speed" value={p.speed} onChange={(speed) => set({ speed })}
          options={[{ value: "slow", label: "Slow" }, { value: "normal", label: "Normal" }, { value: "fast", label: "Fast" }]} />
        <SelectField label="Moves" value={p.direction} onChange={(direction) => set({ direction })}
          options={[{ value: "left", label: "← Left" }, { value: "right", label: "Right →" }]} />
      </div>
      <CheckField label="ALL CAPITALS" checked={!!p.uppercase} onChange={(uppercase) => set({ uppercase })} />
      <p className="bs-hint">It pauses when visitors point at it or tab to it. People who turn off motion see the words standing still.</p>
    </>
  );
}
