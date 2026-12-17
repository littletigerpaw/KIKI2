/**
 * The Steps block's settings: each step (a label such as a date, a title, a few words), in order, then side by
 * side or a timeline, numbers or dots, and the site's color.
 */
import type { DesignNode } from "@kiki-studio/schema";
import { useEditor } from "../context";
import { CheckField, SelectField } from "./fields";

type StepsNode = Extract<DesignNode, { type: "steps" }>;
type Step = StepsNode["props"]["items"][number];
const MAX = 12;

export function StepsFields({ node }: { node: StepsNode }) {
  const setProps = useEditor((s) => s.setProps);
  const p = node.props;
  const set = (patch: Partial<StepsNode["props"]>) => setProps(node.id, patch);
  const setItems = (items: Step[]) => set({ items: items.slice(0, MAX) });
  const change = (i: number, patch: Partial<Step>) => setItems(p.items.map((it, j) => (j === i ? { ...it, ...patch } : it)));
  const move = (i: number, by: number) => {
    const list = [...p.items];
    const j = i + by;
    if (j < 0 || j >= list.length) return;
    [list[i], list[j]] = [list[j]!, list[i]!];
    setItems(list);
  };
  const timeline = p.look === "timeline";
  return (
    <>
      <ol className="bs-steps-list">
        {p.items.map((it, i) => (
          <li key={i}>
            <div className="bs-steps-head">
              <span className="bs-steps-n" aria-hidden>{p.marker === "number" ? i + 1 : "•"}</span>
              <input className="bs-input" value={it.title} placeholder="Title" aria-label={`Step ${i + 1}: title`}
                onChange={(e) => change(i, { title: e.target.value.slice(0, 120) })} />
              <button type="button" className="bs-icon-btn" disabled={i === 0} onClick={() => move(i, -1)} aria-label={`Move step ${i + 1} earlier`} title="Earlier">↑</button>
              <button type="button" className="bs-icon-btn" disabled={i === p.items.length - 1} onClick={() => move(i, 1)} aria-label={`Move step ${i + 1} later`} title="Later">↓</button>
              <button type="button" className="bs-icon-btn" onClick={() => setItems(p.items.filter((_, j) => j !== i))} aria-label={`Remove step ${i + 1}`} title="Remove">✕</button>
            </div>
            <input className="bs-input" value={it.label ?? ""} placeholder={timeline ? "Date or label (like 2015 or Spring 2020)" : "Small label above (optional)"}
              aria-label={`Step ${i + 1}: label`} onChange={(e) => change(i, { label: e.target.value.slice(0, 40) || undefined })} />
            <textarea className="bs-input" rows={2} value={it.text} placeholder="A few words" aria-label={`Step ${i + 1}: words`}
              onChange={(e) => change(i, { text: e.target.value.slice(0, 600) })} />
          </li>
        ))}
      </ol>
      {p.items.length < MAX && (
        <button type="button" className="bs-btn" onClick={() => setItems([...p.items, { title: "", text: "" }])}>＋ Add a step</button>
      )}
      <div className="bs-row" style={{ marginTop: 10 }}>
        <SelectField label="Show them" value={p.look} onChange={(look) => set({ look })}
          options={[{ value: "row", label: "Side by side" }, { value: "timeline", label: "Timeline (down the page)" }]} />
        <SelectField label="Mark" value={p.marker} onChange={(marker) => set({ marker })}
          options={[{ value: "number", label: "Numbers" }, { value: "dot", label: "Dots" }]} />
      </div>
      <CheckField label="Marks and line in the site's main color" checked={p.accent} onChange={(accent) => set({ accent })} />
      {!timeline && <p className="bs-hint">Up to 4 across, then a new row. On phones they go down the page like a timeline.</p>}
    </>
  );
}
