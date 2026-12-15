import { useState } from "react";
import { addSwatch, deleteSwatch, linkSwatches, setSwatch, siteSwatches, swatchUses } from "@kiki-studio/schema";
import { useEditor } from "../context";

/** Your colors (in Site style): the site's swatches, used by any block's color; change one and every block follows. */
export function SwatchesSection() {
  const doc = useEditor((s) => s.doc);
  const commit = useEditor((s) => s.commit);
  const showDialog = useEditor((s) => s.showDialog);
  const [adding, setAdding] = useState(false);
  const swatches = siteSwatches(doc);
  const uses = swatchUses(doc);
  const link = () => {
    let n = 0;
    commit((d) => { const r = linkSwatches(d); n = r.linked; return r.doc; });
    showDialog({ message: n ? `Linked ${n} color${n === 1 ? "" : "s"} to your site colors: change a site color and they follow. Undo with ⌘Z.` : "No block colors match your site colors exactly. Pick a site color in any block's color to link it." });
  };
  return (
    <div className="bs-pairs">
      {swatches.map((s) => (
        <div key={s.id} className="bs-swatch-row">
          <input type="color" className="bs-color-input" aria-label={`${s.name} color`} value={/^#[0-9a-f]{6}$/i.test(s.value) ? s.value : "#000000"}
            onChange={(e) => commit((d) => setSwatch(d, s.id, { value: e.target.value }), `swatch:${s.id}`)} />
          {s.id === "brand" ? <strong className="bs-swatch-name">Brand</strong> : (
            <input className="bs-input bs-swatch-name" aria-label="Name" value={s.name} maxLength={40} onChange={(e) => commit((d) => setSwatch(d, s.id, { name: e.target.value }), `swatchname:${s.id}`)} />
          )}
          <em className="bs-swatch-uses">{uses[s.id] ? `${uses[s.id]} use${uses[s.id] === 1 ? "" : "s"}` : ""}</em>
          {s.id !== "brand" && (
            <button type="button" className="bs-icon-btn" title={`Remove ${s.name} (blocks keep the color)`}
              onClick={() => commit((d) => deleteSwatch(d, s.id))}>✕</button>
          )}
        </div>
      ))}
      {adding ? (
        <form className="bs-row" style={{ gap: 6 }} onSubmit={(e) => {
          e.preventDefault();
          const f = new FormData(e.currentTarget);
          commit((d) => addSwatch(d, String(f.get("name") || "Color"), String(f.get("value") || "#e11d48")).doc);
          setAdding(false);
        }}>
          <input type="color" name="value" className="bs-color-input" defaultValue="#e11d48" aria-label="New color" />
          <input name="name" className="bs-input" placeholder="Name (e.g. Sale red)" maxLength={40} autoFocus aria-label="New color's name" />
          <button type="submit" className="bs-btn is-primary">Add</button>
        </form>
      ) : (
        swatches.length < 25 && <button type="button" className="bs-btn" onClick={() => setAdding(true)}>＋ Add a color</button>
      )}
      <button type="button" className="bs-btn" onClick={link}>✨ Link colors to site colors</button>
      <p className="bs-hint" style={{ margin: 0 }}>Every color picker shows these. Blocks using a site color change when it does, on every page.</p>
    </div>
  );
}
