/**
 * The Numbers block's settings: the figure typed as one piece ("2,500+", "$1.2M", "4.9★"), the words under it,
 * counting up, the look, the size, and the number in the site's color.
 */
import { useEffect, useState } from "react";
import { canCount, parseStat, statText, type DesignNode } from "@kiki-studio/schema";
import { useEditor } from "../context";
import { CheckField, Field, SelectField, TextField } from "./fields";

type StatNode = Extract<DesignNode, { type: "stat" }>;

export function StatFields({ node }: { node: StatNode }) {
  const setProps = useEditor((s) => s.setProps);
  const p = node.props;
  const set = (patch: Partial<StatNode["props"]>) => setProps(node.id, patch);
  const shown = statText(p, "en");
  // What's typed stays as typed ("4." on the way to "4.9"); the block takes it whenever it holds a number
  const [text, setText] = useState(shown);
  useEffect(() => setText((t) => (parseStat(t) && statText(parseStat(t)!, "en") === shown ? t : shown)), [node.id, shown]);
  const parsed = parseStat(text);
  const type = (v: string) => {
    setText(v);
    const next = parseStat(v);
    if (next) set({ value: next.value, decimals: next.decimals, prefix: next.prefix, suffix: next.suffix });
  };
  return (
    <>
      <Field label="The number">
        <input className="bs-input bs-stat-input" value={text} onChange={(e) => type(e.target.value)} placeholder="2,500+" aria-invalid={!parsed || undefined}
          onBlur={() => setText(shown)} />
      </Field>
      {!parsed
        ? <p className="bs-hint bs-warn">Put a number in it, like 500+, $1.2M, 98% or 4.9★.</p>
        : <p className="bs-hint" style={{ marginTop: 0 }}>Anything before or after the number (+, %, $, ★, “years”) stays as you typed it. Visitors see it written their language's way.</p>}
      <TextField label="Words under it" value={p.label} onChange={(label) => set({ label: label.slice(0, 120) })} />
      <CheckField label="Count up when it scrolls into view" checked={p.countUp} onChange={(countUp) => set({ countUp })} />
      {p.countUp && !canCount(p) && <p className="bs-hint">This one won't count: there are other numbers around it (like 24/7), so it just shows.</p>}
      <div className="bs-row">
        <SelectField label="Look" value={p.look} onChange={(look) => set({ look })}
          options={[{ value: "plain", label: "Plain" }, { value: "card", label: "In a box" }, { value: "line", label: "With a line" }]} />
        <SelectField label="Size" value={p.size} onChange={(size) => set({ size })}
          options={[{ value: "s", label: "Small" }, { value: "m", label: "Medium" }, { value: "l", label: "Large" }]} />
      </div>
      <CheckField label="Number in the site's main color" checked={p.accent} onChange={(accent) => set({ accent })} />
    </>
  );
}
