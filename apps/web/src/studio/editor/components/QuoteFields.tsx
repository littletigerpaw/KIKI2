/**
 * The Testimonial block's settings: what they said, their stars, name, what they are, their photo and the look.
 */
import type { DesignNode } from "@kiki-studio/schema";
import { useEditor } from "../context";
import { ImageUpload } from "./ImageFields";
import { Field, SelectField, TextField } from "./fields";

type QuoteNode = Extract<DesignNode, { type: "quote" }>;

export function QuoteFields({ node }: { node: QuoteNode }) {
  const setProps = useEditor((s) => s.setProps);
  const p = node.props;
  const set = (patch: Partial<QuoteNode["props"]>) => setProps(node.id, patch);
  return (
    <>
      <TextField label="What they said" multiline value={p.quote} onChange={(quote) => set({ quote: quote.slice(0, 1000) })} />
      <p className="bs-hint" style={{ marginTop: 0 }}>No need to type quote marks: they're added in the page's language.</p>
      <Field label="Stars">
        <div className="bs-stars" role="radiogroup" aria-label="Stars">
          {[0, 1, 2, 3, 4, 5].map((n) => (
            <button key={n} type="button" role="radio" aria-checked={p.stars === n} className={p.stars === n ? "is-on" : undefined}
              title={n ? `${n} star${n === 1 ? "" : "s"}` : "No stars"} onClick={() => set({ stars: n })}>
              {n ? <><span aria-hidden>{"★".repeat(n)}</span><span className="bs-sr">{n} stars</span></> : "None"}
            </button>
          ))}
        </div>
      </Field>
      <div className="bs-row">
        <TextField label="Their name" value={p.name} onChange={(name) => set({ name: name.slice(0, 80) })} />
        <TextField label="Who they are" value={p.role ?? ""} onChange={(role) => set({ role: role.slice(0, 80) || undefined })} />
      </div>
      <h4 className="bs-subhead">Their photo (optional)</h4>
      <ImageUpload src={p.photo ?? ""} onChange={(photo) => set({ photo: photo || undefined })} />
      {p.photo && <button type="button" className="bs-btn" onClick={() => set({ photo: undefined })}>Remove the photo</button>}
      <p className="bs-hint">Ask before using someone's photo. It shows small and round next to their name.</p>
      <SelectField label="Look" value={p.look} onChange={(look) => set({ look })}
        options={[{ value: "card", label: "In a card" }, { value: "plain", label: "Plain" }, { value: "big", label: "Big and centered (a section of its own)" }]} />
    </>
  );
}
